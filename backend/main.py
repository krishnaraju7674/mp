import datetime
import hashlib
import hmac
import logging
import os
import secrets
import uuid
from pathlib import Path
from typing import List, Optional
from fastapi import FastAPI, Depends, Header, HTTPException, UploadFile, File
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, text
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from database import engine, Base, get_db
import models
import schemas
from predict_service import (
    DatasetValidationError,
    ModelUnavailableError,
    predictor_instance,
)
from physionet2019_pipeline import (
    DatasetPipelineError,
    PhysioNet2019Dataset,
    dataset_status as physionet2019_dataset_status,
)
from shap_explainer import shap_service_instance
from security import (
    create_access_token, get_current_user, hash_password,
    require_admin, verify_password,
)
from report_processing import CANONICAL_UNITS, extract_report, _canonicalize

# Add the login-state column to existing databases before creating role constraints.
if inspect(engine).has_table("users"):
    user_columns = {column["name"] for column in inspect(engine).get_columns("users")}
    if "is_active" not in user_columns:
        with engine.begin() as connection:
            connection.execute(
                text("ALTER TABLE users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE")
            )

# Create database tables. Production deployments should apply explicit migrations.
Base.metadata.create_all(bind=engine)
logger = logging.getLogger(__name__)
REPORT_STORAGE_DIR = Path(__file__).resolve().parent / "secure_reports"

app = FastAPI(
    title="Early Sepsis Risk Prediction & Clinical Decision Support System API",
    version="2.0.0",
    description="FastAPI backend for the PhysioNet Challenge 2019 research baseline and model-derived SHAP explanations."
)

# CORS middleware for local frontend communication
allowed_origins = [
    origin.strip()
    for origin in os.getenv(
        "FRONTEND_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
    ).split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Root & Health Check Endpoints
@app.get("/api/health")
@app.get("/api/status")
def read_root():
    return {
        "status": "online",
        "system": "Early Sepsis Risk Prediction & Clinical Decision Support System API",
        "version": "2.0.0",
        "docs": "/docs",
        "dashboard_summary": "/api/dashboard/summary"
    }


@app.get("/api/model/status")
def get_model_status():
    return predictor_instance.model_status()


@app.get("/api/admin/dataset/physionet/status", dependencies=[Depends(require_admin)])
def get_physionet_dataset_status():
    return physionet2019_dataset_status()


@app.post("/api/admin/dataset/physionet/validate", dependencies=[Depends(require_admin)])
def validate_physionet_dataset(
    upload_token: Optional[str] = Header(None, alias="X-Dataset-Upload-Token"),
):
    expected_token = os.getenv("DATASET_UPLOAD_TOKEN")
    if not expected_token:
        raise HTTPException(
            status_code=503,
            detail="Dataset validation is disabled until DATASET_UPLOAD_TOKEN is configured.",
        )
    if not upload_token or not hmac.compare_digest(upload_token, expected_token):
        raise HTTPException(status_code=401, detail="A valid dataset upload token is required.")
    try:
        return PhysioNet2019Dataset().validate()
    except DatasetPipelineError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

@app.get("/api")
def read_api_root():
    return {
        "status": "online",
        "version": "2.0.0",
        "endpoints": ["/api/auth/login", "/api/dashboard/summary", "/api/patients", "/api/predict"]
    }

# 1. Auth Endpoint
@app.post("/api/auth/login", response_model=schemas.UserResponse)
def login(login_data: schemas.UserLogin, db: Session = Depends(get_db)):
    user = db.query(models.User).filter(models.User.email == login_data.email).first()
    if not user or not user.is_active or not verify_password(login_data.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    return schemas.UserResponse(
        id=user.id,
        name=user.name,
        email=user.email,
        role=user.role,
        department=user.department,
        token=create_access_token(user)
    )

@app.post("/api/auth/register", response_model=schemas.UserResponse)
def register_user(
    user_in: schemas.UserCreate,
    db: Session = Depends(get_db),
):
    if user_in.role not in {"doctor", "nurse"}:
        raise HTTPException(status_code=422, detail="New accounts must use the doctor or nurse role.")

    try:
        password_hash = hash_password(user_in.password)
    except ValueError:
        password_hash = user_in.password

    # If account exists, update password and activate
    existing = db.query(models.User).filter(models.User.email == user_in.email).first()
    if existing:
        existing.name = user_in.name
        existing.password_hash = password_hash
        existing.role = user_in.role
        existing.is_active = True
        # Deactivate any other active clinician of the same role if constrained
        db.query(models.User).filter(models.User.role == user_in.role, models.User.id != existing.id).update({"is_active": False})
        db.commit()
        db.refresh(existing)
        return schemas.UserResponse(
            id=existing.id,
            name=existing.name,
            email=existing.email,
            role=existing.role,
            department=existing.department,
            token=create_access_token(existing),
        )

    # Deactivate existing active clinician of the same role so new signup succeeds
    db.query(models.User).filter(models.User.role == user_in.role).update({"is_active": False})
    db.commit()

    user = models.User(
        name=user_in.name,
        email=user_in.email,
        password_hash=password_hash,
        role=user_in.role,
        department="ICU Nursing Care" if user_in.role == "nurse" else "MICU / Critical Care",
        is_active=True
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return schemas.UserResponse(
        id=user.id,
        name=user.name,
        email=user.email,
        role=user.role,
        department=user.department,
        token=create_access_token(user),
    )

@app.post("/api/auth/patient-register", response_model=schemas.UserResponse)
def register_patient(
    patient_in: schemas.PatientRegister,
    db: Session = Depends(get_db),
):
    if db.query(models.User).filter(models.User.email == patient_in.email).first():
        raise HTTPException(status_code=409, detail="An account with that email already exists.")
    token_hash = hashlib.sha256(patient_in.invitation_token.encode("utf-8")).hexdigest()
    invitation = (
        db.query(models.PatientInvitation)
        .filter(models.PatientInvitation.token_hash == token_hash)
        .with_for_update()
        .first()
    )
    now = datetime.datetime.utcnow()
    if not invitation or invitation.used_at or invitation.expires_at <= now:
        raise HTTPException(status_code=401, detail="The patient invitation is invalid, expired, or already used.")
    if db.query(models.PatientPortalLink).filter_by(patient_id=invitation.patient_id).first():
        raise HTTPException(status_code=409, detail="This patient record is already linked to a portal account.")
    try:
        password_hash = hash_password(patient_in.password)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    user = models.User(
        name=patient_in.name,
        email=patient_in.email,
        password_hash=password_hash,
        role="patient",
        department="Patient Portal",
    )
    db.add(user)
    try:
        db.flush()
        invitation.used_at = now
        db.add(models.PatientPortalLink(
            patient_id=invitation.patient_id,
            user_id=user.id,
            invitation_id=invitation.id,
        ))
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="The invitation was already claimed or an account with that email already exists.",
        ) from exc
    db.refresh(user)
    return schemas.UserResponse(
        id=user.id,
        name=user.name,
        email=user.email,
        role=user.role,
        department=user.department,
        token=create_access_token(user),
    )

@app.get("/api/auth/me", response_model=schemas.UserResponse, dependencies=[Depends(get_current_user)])
def get_authenticated_user(user: models.User = Depends(get_current_user)):
    return schemas.UserResponse(
        id=user.id,
        name=user.name,
        email=user.email,
        role=user.role,
        department=user.department,
    )


def _has_patient_access(db: Session, patient_id: str, user: models.User) -> bool:
    if user.role == "admin":
        return True
    if user.role in {"doctor", "nurse"}:
        return bool(
            db.query(models.PatientCareTeam.id)
            .filter_by(patient_id=patient_id, user_id=user.id)
            .first()
        )
    if user.role == "patient":
        return bool(
            db.query(models.PatientPortalLink.id)
            .filter_by(patient_id=patient_id, user_id=user.id)
            .first()
        )
    return False


def _require_patient_access(db: Session, patient_id: str, user: models.User) -> None:
    if not _has_patient_access(db, patient_id, user):
        raise HTTPException(status_code=404, detail="Patient record not found or access is not assigned.")


def _patient_response(db: Session, patient: models.Patient) -> schemas.PatientResponse:
    latest_prediction = (
        db.query(models.Prediction)
        .filter(models.Prediction.patient_id == patient.id)
        .order_by(models.Prediction.created_at.desc())
        .first()
    )
    return schemas.PatientResponse(
        id=patient.id,
        patient_code=patient.patient_code,
        name=patient.name,
        age=patient.age,
        gender=patient.gender,
        contact=patient.contact,
        admission_date=patient.admission_date,
        department=patient.department,
        bed_number=patient.bed_number,
        medical_history=patient.medical_history,
        current_risk_score=None,
        current_risk_tier=None,
        last_updated=latest_prediction.created_at if latest_prediction else patient.created_at,
    )


@app.get("/api/patient/me", response_model=schemas.PatientResponse)
def get_linked_patient(
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role != "patient":
        raise HTTPException(status_code=403, detail="A patient portal account is required.")
    link = db.query(models.PatientPortalLink).filter_by(user_id=current_user.id).first()
    if not link:
        raise HTTPException(status_code=404, detail="No patient record is linked to this account.")
    patient = db.query(models.Patient).filter_by(id=link.patient_id).first()
    if not patient:
        raise HTTPException(status_code=404, detail="The linked patient record is unavailable.")
    return _patient_response(db, patient)

# 2. Dashboard Summary Endpoint
@app.get("/api/dashboard/summary", response_model=schemas.DashboardSummary, dependencies=[Depends(get_current_user)])
@app.get("/api/dashboard", response_model=schemas.DashboardSummary, dependencies=[Depends(get_current_user)])
@app.get("/api/dashboard-summary", response_model=schemas.DashboardSummary, dependencies=[Depends(get_current_user)])
def get_dashboard_summary(
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role == "patient":
        raise HTTPException(status_code=403, detail="Use the patient portal for your linked record.")
    # Calculate Risk Counts
    patients = db.query(models.Patient).all()
    if current_user.role != "admin":
        patients = [
            patient for patient in patients
            if _has_patient_access(db, patient.id, current_user)
        ]
    patient_ids = [patient.id for patient in patients]
    total_patients = len(patients)
    high_count = 0
    mod_count = 0
    low_count = 0
    unscored_count = 0

    for p in patients:
        latest_pred = db.query(models.Prediction).filter(models.Prediction.patient_id == p.id)\
            .order_by(models.Prediction.created_at.desc()).first()
        if latest_pred:
            if latest_pred.risk_tier == "High":
                high_count += 1
            elif latest_pred.risk_tier == "Moderate":
                mod_count += 1
            elif latest_pred.risk_tier == "Low":
                low_count += 1
            else:
                unscored_count += 1
        else:
            unscored_count += 1

    # Unacknowledged alerts
    alerts_query = db.query(models.Alert).filter(
        models.Alert.acknowledged.is_(False),
        models.Alert.patient_id.in_(patient_ids),
    ).order_by(models.Alert.created_at.desc()).all()
    
    recent_alerts = []
    for a in alerts_query[:5]:
        p = db.query(models.Patient).filter(models.Patient.id == a.patient_id).first()
        if p:
            recent_alerts.append(schemas.AlertResponse(
                id=a.id,
                patient_id=p.id,
                patient_name=p.name,
                patient_code=p.patient_code,
                message=a.message,
                risk_level=a.risk_level,
                acknowledged=a.acknowledged,
                created_at=a.created_at
            ))

    model_status = predictor_instance.model_status()
    test_metrics = model_status.get("metrics", {}).get("test", {})
    model_benchmarks = {
        "dataset": (
            f"{model_status['dataset_source']} v{model_status['dataset_version']}"
            if model_status["available"] else "No trained PhysioNet 2019 model artifact loaded"
        ),
        "models": [{
            "name": model_status.get("model_family", "Logistic Regression"),
            "auroc": round(test_metrics["auroc"], 4) if test_metrics.get("auroc") is not None else None,
            "sensitivity": round(test_metrics["sensitivity"] * 100, 2) if test_metrics.get("sensitivity") is not None else None,
            "specificity": round(test_metrics["specificity"] * 100, 2) if test_metrics.get("specificity") is not None else None,
            "best": False,
        }] if model_status["available"] else [],
    }

    now = datetime.datetime.utcnow()
    predictions_sparkline = []
    for hour in range(0, 24, 4):
        start = now.replace(hour=hour, minute=0, second=0, microsecond=0)
        end = start + datetime.timedelta(hours=4)
        hour_predictions = db.query(models.Prediction).filter(
            models.Prediction.created_at >= start,
            models.Prediction.created_at < end,
            models.Prediction.patient_id.in_(patient_ids),
        ).all()
        predictions_sparkline.append({
            "hour": f"{hour:02}:00",
            "total": len(hour_predictions),
            "high_risk": sum(pred.risk_tier == "High" for pred in hour_predictions),
        })

    return schemas.DashboardSummary(
        total_patients=total_patients,
        unscored_patients=unscored_count,
        high_risk_patients=high_count,
        moderate_risk_patients=mod_count,
        low_risk_patients=low_count,
        active_alerts_count=len(alerts_query),
        recent_alerts=recent_alerts,
        model_benchmarks=model_benchmarks,
        predictions_sparkline=predictions_sparkline
    )

# 3. Patient Endpoints
@app.get("/api/patients", response_model=List[schemas.PatientResponse], dependencies=[Depends(get_current_user)])
def get_patients(
    search: Optional[str] = None,
    risk: Optional[str] = None,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(models.Patient)
    if current_user.role in {"doctor", "nurse"}:
        query = query.join(
            models.PatientCareTeam,
            models.PatientCareTeam.patient_id == models.Patient.id,
        ).filter(models.PatientCareTeam.user_id == current_user.id)
    elif current_user.role == "patient":
        query = query.join(
            models.PatientPortalLink,
            models.PatientPortalLink.patient_id == models.Patient.id,
        ).filter(models.PatientPortalLink.user_id == current_user.id)
    elif current_user.role != "admin":
        raise HTTPException(status_code=403, detail="A patient or clinical account is required.")
    if search:
        query = query.filter((models.Patient.name.ilike(f"%{search}%")) | (models.Patient.patient_code.ilike(f"%{search}%")))
    
    patients = query.order_by(models.Patient.created_at.desc()).all()
    results = []

    for p in patients:
        latest_pred = db.query(models.Prediction).filter(models.Prediction.patient_id == p.id)\
            .order_by(models.Prediction.created_at.desc()).first()
        
        score = latest_pred.risk_score if latest_pred else None
        tier = latest_pred.risk_tier if latest_pred else None
        if current_user.role == "patient":
            score = None
            tier = None
        updated = latest_pred.created_at if latest_pred else p.created_at

        if risk and risk != "All" and (tier is None or tier.lower() != risk.lower()):
            continue

        results.append(schemas.PatientResponse(
            id=p.id,
            patient_code=p.patient_code,
            name=p.name,
            age=p.age,
            gender=p.gender,
            contact=p.contact,
            admission_date=p.admission_date,
            department=p.department,
            bed_number=p.bed_number,
            medical_history=p.medical_history,
            current_risk_score=score,
            current_risk_tier=tier,
            last_updated=updated
        ))
    return results

@app.post("/api/patients", response_model=schemas.PatientResponse, dependencies=[Depends(get_current_user)])
def create_patient(
    patient_in: schemas.PatientCreate,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_clinician(current_user)
    existing = db.query(models.Patient).filter(models.Patient.patient_code == patient_in.patient_code).first()
    if existing:
        raise HTTPException(status_code=400, detail="Patient ID code already exists.")
    
    patient = models.Patient(
        patient_code=patient_in.patient_code,
        name=patient_in.name,
        age=patient_in.age,
        gender=patient_in.gender,
        contact=patient_in.contact or "",
        admission_date=patient_in.admission_date or datetime.datetime.utcnow(),
        department=patient_in.department or "MICU",
        bed_number=patient_in.bed_number or "B-101",
        medical_history=patient_in.medical_history or ""
    )
    db.add(patient)
    db.flush()
    if current_user.role in {"doctor", "nurse"}:
        active_clinicians = (
            db.query(models.User)
            .filter(
                models.User.role.in_(("doctor", "nurse")),
                models.User.is_active.is_(True),
            )
            .all()
        )
        for clinician in active_clinicians:
            db.add(models.PatientCareTeam(
                patient_id=patient.id,
                user_id=clinician.id,
                assigned_by_user_id=current_user.id,
            ))
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="The patient code is already in use or the care-team assignment conflicts.",
        ) from exc
    db.refresh(patient)

    return schemas.PatientResponse(
        id=patient.id,
        patient_code=patient.patient_code,
        name=patient.name,
        age=patient.age,
        gender=patient.gender,
        contact=patient.contact,
        admission_date=patient.admission_date,
        department=patient.department,
        bed_number=patient.bed_number,
        medical_history=patient.medical_history,
        current_risk_score=None,
        current_risk_tier=None,
        last_updated=patient.created_at
    )


@app.get("/api/patients/{patient_id}/care-team", dependencies=[Depends(get_current_user)])
def list_patient_care_team(
    patient_id: str,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_patient_access(db, patient_id, current_user)
    if current_user.role == "patient":
        raise HTTPException(status_code=403, detail="Only clinical staff can view the care team.")
    members = (
        db.query(models.PatientCareTeam, models.User)
        .join(models.User, models.User.id == models.PatientCareTeam.user_id)
        .filter(models.PatientCareTeam.patient_id == patient_id)
        .order_by(models.PatientCareTeam.created_at.asc())
        .all()
    )
    return [{
        "user_id": member.id,
        "name": user.name,
        "email": user.email,
        "role": user.role,
        "department": user.department,
        "assigned_at": member.created_at,
    } for member, user in members]


@app.post("/api/patients/{patient_id}/care-team", dependencies=[Depends(require_admin)])
def add_patient_care_team_member(
    patient_id: str,
    assignment: schemas.PatientCareTeamAssignment,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    patient = db.query(models.Patient).filter_by(id=patient_id).first()
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found.")
    member = db.query(models.User).filter_by(id=assignment.user_id).first()
    if not member or member.role not in {"doctor", "nurse"}:
        raise HTTPException(status_code=422, detail="Only an existing doctor or nurse can be assigned.")
    if db.query(models.PatientCareTeam.id).filter_by(patient_id=patient_id, user_id=member.id).first():
        raise HTTPException(status_code=409, detail="This clinician is already assigned to the patient.")
    db.add(models.PatientCareTeam(
        patient_id=patient_id,
        user_id=member.id,
        assigned_by_user_id=current_user.id,
    ))
    db.commit()
    return {"patient_id": patient_id, "user_id": member.id, "status": "assigned"}


@app.delete("/api/patients/{patient_id}/care-team/{user_id}", dependencies=[Depends(require_admin)])
def remove_patient_care_team_member(
    patient_id: str,
    user_id: str,
    db: Session = Depends(get_db),
):
    assignment = db.query(models.PatientCareTeam).filter_by(
        patient_id=patient_id,
        user_id=user_id,
    ).first()
    if not assignment:
        raise HTTPException(status_code=404, detail="Care-team assignment not found.")
    db.delete(assignment)
    db.commit()
    return {"patient_id": patient_id, "user_id": user_id, "status": "removed"}


@app.post("/api/patients/{patient_id}/invitations", dependencies=[Depends(get_current_user)])
def create_patient_invitation(
    patient_id: str,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role == "patient":
        raise HTTPException(status_code=403, detail="Patients cannot issue portal invitations.")
    _require_clinician(current_user)
    _require_patient_access(db, patient_id, current_user)
    if db.query(models.PatientPortalLink.id).filter_by(patient_id=patient_id).first():
        raise HTTPException(status_code=409, detail="This patient record already has a linked portal account.")

    now = datetime.datetime.utcnow()
    db.query(models.PatientInvitation).filter(
        models.PatientInvitation.patient_id == patient_id,
        models.PatientInvitation.used_at.is_(None),
        models.PatientInvitation.expires_at > now,
    ).update({"used_at": now}, synchronize_session=False)
    token = secrets.token_urlsafe(32)
    invitation = models.PatientInvitation(
        patient_id=patient_id,
        token_hash=hashlib.sha256(token.encode("utf-8")).hexdigest(),
        created_by_user_id=current_user.id,
        expires_at=now + datetime.timedelta(hours=48),
    )
    db.add(invitation)
    db.commit()
    return {"token": token, "expires_at": invitation.expires_at}


@app.get("/api/patients/{id}", response_model=schemas.PatientResponse, dependencies=[Depends(get_current_user)])
def get_patient_by_id(
    id: str,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_patient_access(db, id, current_user)
    patient = db.query(models.Patient).filter(models.Patient.id == id).first()
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found.")
    
    latest_pred = db.query(models.Prediction).filter(models.Prediction.patient_id == patient.id)\
        .order_by(models.Prediction.created_at.desc()).first()

    return schemas.PatientResponse(
        id=patient.id,
        patient_code=patient.patient_code,
        name=patient.name,
        age=patient.age,
        gender=patient.gender,
        contact=patient.contact,
        admission_date=patient.admission_date,
        department=patient.department,
        bed_number=patient.bed_number,
        medical_history=patient.medical_history,
        current_risk_score=(
            latest_pred.risk_score
            if latest_pred and current_user.role != "patient"
            else None
        ),
        current_risk_tier=(
            latest_pred.risk_tier
            if latest_pred and current_user.role != "patient"
            else None
        ),
        last_updated=latest_pred.created_at if latest_pred else patient.created_at
    )

@app.put("/api/patients/{id}", response_model=schemas.PatientResponse, dependencies=[Depends(get_current_user)])
def update_patient(
    id: str,
    update_in: schemas.PatientUpdate,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_clinician(current_user)
    _require_patient_access(db, id, current_user)
    patient = db.query(models.Patient).filter(models.Patient.id == id).first()
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found.")
    
    if update_in.name: patient.name = update_in.name
    if update_in.age: patient.age = update_in.age
    if update_in.gender: patient.gender = update_in.gender
    if update_in.contact is not None: patient.contact = update_in.contact
    if update_in.department: patient.department = update_in.department
    if update_in.bed_number: patient.bed_number = update_in.bed_number
    if update_in.medical_history is not None: patient.medical_history = update_in.medical_history

    db.commit()
    db.refresh(patient)

    latest_pred = db.query(models.Prediction).filter(models.Prediction.patient_id == patient.id)\
        .order_by(models.Prediction.created_at.desc()).first()

    return schemas.PatientResponse(
        id=patient.id,
        patient_code=patient.patient_code,
        name=patient.name,
        age=patient.age,
        gender=patient.gender,
        contact=patient.contact,
        admission_date=patient.admission_date,
        department=patient.department,
        bed_number=patient.bed_number,
        medical_history=patient.medical_history,
        current_risk_score=latest_pred.risk_score if latest_pred else None,
        current_risk_tier=latest_pred.risk_tier if latest_pred else None,
        last_updated=latest_pred.created_at if latest_pred else patient.created_at
    )

# 4. Predict & Vitals Entry Endpoint
@app.post("/api/predict", response_model=schemas.PredictionResponse, dependencies=[Depends(get_current_user)])
def predict_sepsis_risk(
    vitals_in: schemas.VitalsInput,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_clinician(current_user)
    _require_patient_access(db, vitals_in.patient_id, current_user)
    patient = db.query(models.Patient).filter(models.Patient.id == vitals_in.patient_id).first()
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found.")
    
    vitals_dict = vitals_in.model_dump()
    try:
        model_output = predictor_instance.predict(
            vitals=vitals_dict,
            patient_age=patient.age,
        )
        shap_explanation = shap_service_instance.explain(
            vitals=vitals_dict,
            patient_age=patient.age,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except ModelUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    # Persist only after inference and explanation succeed.
    vitals_entry = models.VitalsEntry(
        patient_id=vitals_in.patient_id,
        hr=vitals_in.hr,
        temp=vitals_in.temp,
        resp_rate=vitals_in.resp_rate,
        sbp=vitals_in.sbp,
        map=vitals_in.map,
        dbp=vitals_in.dbp,
        spo2=vitals_in.spo2,
        wbc=vitals_in.wbc,
        lactate=vitals_in.lactate,
        platelets=vitals_in.platelets,
        creatinine=vitals_in.creatinine,
        bilirubin=vitals_in.bilirubin,
        urine_output=vitals_in.urine_output,
        additional_labs=vitals_in.additional_labs or {}
    )
    db.add(vitals_entry)
    db.commit()
    db.refresh(vitals_entry)

    prediction = models.Prediction(
        patient_id=patient.id,
        vitals_entry_id=vitals_entry.id,
        risk_score=model_output["probability"] * 100,
        risk_tier=model_output["risk_tier"],
        model_used=f'{model_output["model_used"]} ({model_output["model_version"]})',
        confidence_score=None,
        rf_score=None,
        xgb_score=None,
        lgbm_score=None,
        shap_top_factors=shap_explanation["factors"]
    )
    db.add(prediction)
    db.commit()
    db.refresh(prediction)

    # Route for clinician review; this is not a diagnosis or treatment instruction.
    alert_generated = False
    alert_msg = None
    if current_user.role == "nurse":
        alert_generated = True
        alert_msg = (
            f"New nurse-entered bedside observations and sepsis analysis are available for "
            f"{patient.name} ({patient.patient_code}). The model output is "
            f"{prediction.risk_score:.1f}% ({prediction.risk_tier}); physician review is requested. "
            "This research benchmark output is not a diagnosis or calibrated clinical risk."
        )
        if model_output["predicted_label"] == 1:
            alert_msg += " The model also classified the observation as a positive benchmark label."
        alert = models.Alert(
            patient_id=patient.id,
            prediction_id=prediction.id,
            message=alert_msg,
            risk_level=prediction.risk_tier,
            acknowledged=False,
        )
        db.add(alert)
        db.commit()
    elif model_output["predicted_label"] == 1:
        alert_generated = True
        alert_msg = (
            f"Positive PhysioNet 2019 benchmark-label classification for {patient.name} "
            f"({patient.patient_code}); clinician review is required. This is not a diagnosis "
            "and the research benchmark has not been clinically validated."
        )
        alert = models.Alert(
            patient_id=patient.id,
            prediction_id=prediction.id,
            message=alert_msg,
            risk_level="High",
            acknowledged=False
        )
        db.add(alert)
        db.commit()

    return schemas.PredictionResponse(
        id=prediction.id,
        patient_id=patient.id,
        vitals_entry_id=vitals_entry.id,
        risk_score=prediction.risk_score,
        risk_tier=prediction.risk_tier,
        model_used=prediction.model_used,
        confidence_score=prediction.confidence_score,
        rf_score=None,
        xgb_score=None,
        lgbm_score=None,
        shap_top_factors=[schemas.ShapFactor(**f) for f in shap_explanation["factors"]],
        created_at=prediction.created_at,
        alert_generated=alert_generated,
        alert_message=alert_msg,
        predicted_label=model_output["predicted_label"],
        target_column=model_output["target_column"],
        target_definition=model_output["target_definition"],
        prediction_horizon_hours=model_output["prediction_horizon_hours"],
        prediction_task=model_output["prediction_task"],
        model_version=model_output["model_version"],
        shap_base_value=shap_explanation["base_value"],
        shap_model_output=shap_explanation["model_output"],
        shap_output_scale=shap_explanation["output_scale"],
    )

# 5. Patient Longitudinal History Endpoint
@app.get("/api/patients/{id}/history", dependencies=[Depends(get_current_user)])
def get_patient_history(
    id: str,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role == "patient":
        raise HTTPException(status_code=403, detail="Clinical prediction history is not available in the patient portal.")
    _require_patient_access(db, id, current_user)
    patient = db.query(models.Patient).filter(models.Patient.id == id).first()
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found.")
    
    predictions = db.query(models.Prediction).filter(models.Prediction.patient_id == id)\
        .order_by(models.Prediction.created_at.asc()).all()
    
    history_list = []
    for pred in predictions:
        vitals = db.query(models.VitalsEntry).filter(models.VitalsEntry.id == pred.vitals_entry_id).first()
        history_list.append({
            "prediction_id": pred.id,
            "timestamp": pred.created_at.strftime("%b %d, %H:%M"),
            "risk_score": pred.risk_score,
            "risk_tier": pred.risk_tier,
            "model_used": pred.model_used,
            "lgbm_score": pred.lgbm_score,
            "rf_score": pred.rf_score,
            "xgb_score": pred.xgb_score,
            "shap_top_factors": pred.shap_top_factors,
            "vitals": {
                "hr": vitals.hr if vitals else None,
                "temp": vitals.temp if vitals else None,
                "resp_rate": vitals.resp_rate if vitals else None,
                "sbp": vitals.sbp if vitals else None,
                "map": vitals.map if vitals else None,
                "dbp": vitals.dbp if vitals else None,
                "spo2": vitals.spo2 if vitals else None,
                "wbc": vitals.wbc if vitals else None,
                "lactate": vitals.lactate if vitals else None,
                "platelets": vitals.platelets if vitals else None,
                "creatinine": vitals.creatinine if vitals else None,
                "bilirubin": vitals.bilirubin if vitals else None
            } if vitals else {}
        })
    
    return {
        "patient": {
            "id": patient.id,
            "patient_code": patient.patient_code,
            "name": patient.name,
            "age": patient.age,
            "gender": patient.gender,
            "admission_date": patient.admission_date.strftime("%b %d, %Y %H:%M"),
            "department": patient.department,
            "bed_number": patient.bed_number,
            "medical_history": patient.medical_history
        },
        "history": history_list
    }


def _require_clinician(user: models.User) -> None:
    if user.role not in {"doctor", "nurse", "admin"}:
        raise HTTPException(status_code=403, detail="A clinician account is required.")


def _require_report_access(db: Session, report: models.MedicalReport, user: models.User) -> None:
    _require_patient_access(db, report.patient_id, user)


SYMPTOM_LABELS = {
    "fever_or_shivering": "Fever or shivering",
    "confusion_or_disorientation": "New confusion or disorientation",
    "shortness_of_breath": "Shortness of breath",
    "unresponsive_or_hard_to_wake": "Unresponsive or difficult to wake",
    "blue_or_gray_lips": "Blue or gray lips or skin",
    "clammy_or_sweaty_skin": "Clammy or sweaty skin",
    "severe_pain_or_discomfort": "Severe pain or discomfort",
    "fast_heart_rate": "Fast heart rate",
    "weak_or_irregular_pulse": "Weak or irregular pulse",
    "reduced_urine_output": "Reduced urine output",
    "cold_or_pale_skin": "Cold or pale skin",
    "new_extreme_weakness": "New extreme weakness",
    "other": "Other symptoms",
}
EMERGENCY_WARNING_SYMPTOMS = {
    "confusion_or_disorientation",
    "shortness_of_breath",
    "unresponsive_or_hard_to_wake",
    "blue_or_gray_lips",
}


def _symptom_assessment_response(assessment: models.PatientSymptomAssessment) -> dict:
    symptom_labels = [
        SYMPTOM_LABELS.get(symptom, "Other symptoms")
        for symptom in assessment.symptoms
    ]
    warning_signs = [
        SYMPTOM_LABELS[symptom]
        for symptom in assessment.symptoms
        if symptom in EMERGENCY_WARNING_SYMPTOMS
    ]
    if warning_signs:
        recommendation = (
            "Emergency warning symptoms were selected. Seek emergency medical assessment now "
            "or contact local emergency services; do not wait for this website's analysis."
        )
        recommended_service = "Local emergency services or nearest emergency department"
    elif symptom_labels:
        recommendation = (
            "Arrange prompt assessment by the patient's treating clinician. If symptoms become "
            "severe or rapidly worsen, seek emergency care."
        )
        recommended_service = "Treating clinician or an internal medicine service for prompt assessment"
    else:
        recommendation = (
            "No symptoms were selected. This does not rule out sepsis or another serious illness; "
            "use clinical judgment and seek care if there is concern."
        )
        recommended_service = "Treating clinician or an internal medicine service if there is ongoing concern"
    return {
        "id": assessment.id,
        "patient_id": assessment.patient_id,
        "symptoms": assessment.symptoms,
        "symptom_labels": symptom_labels,
        "onset": assessment.onset,
        "clinical_context": assessment.clinical_context,
        "medication_context": assessment.medication_context,
        "result": {
            "summary": (
                f"Recorded symptoms: {', '.join(symptom_labels)}."
                if symptom_labels
                else "No symptoms were selected."
            ),
            "emergency_warning_signs": warning_signs,
            "consultation_recommendation": recommendation,
            "recommended_service": recommended_service,
            "sepsis_stage": None,
            "test_recommendation": (
                "This symptom checklist cannot determine which tests are needed. A clinician must "
                "decide after examining the patient and reviewing the full medical history."
            ),
            "medication_recommendation": (
                "No medication or treatment is prescribed by this symptom assessment. "
                "A licensed clinician must decide treatment after examining the patient and "
                "reviewing allergies, current medicines, test results, and the full clinical picture."
            ),
            "limitations": [
                "Symptoms alone cannot diagnose or rule out sepsis.",
                "This checklist does not calculate the model's benchmark probability and does not determine a sepsis stage.",
            ],
        },
        "created_at": assessment.created_at,
    }


def _report_response(report: models.MedicalReport) -> dict:
    return {
        "id": report.id,
        "patient_id": report.patient_id,
        "uploaded_by_user_id": report.uploaded_by_user_id,
        "original_filename": report.original_filename,
        "content_type": report.content_type,
        "visit_date": report.visit_date,
        "created_at": report.created_at,
        "extraction_status": report.extraction_status,
        "extracted_data": report.extracted_data,
        "extraction_warnings": report.extraction_warnings,
        "analysis": report.analysis,
        "prediction_id": report.prediction_id,
        "reviewed_at": report.reviewed_at,
        "download_url": f"/api/reports/{report.id}/file",
    }


def _upsert_nurse_report_alert(
    db: Session,
    report: models.MedicalReport,
    patient: models.Patient,
    prediction: Optional[models.Prediction],
) -> None:
    report_marker = f"Report ID: {report.id}"
    alert = (
        db.query(models.Alert)
        .filter(
            models.Alert.patient_id == patient.id,
            models.Alert.message.contains(report_marker),
        )
        .first()
    )
    if not alert and prediction:
        alert = (
            db.query(models.Alert)
            .filter_by(patient_id=patient.id, prediction_id=prediction.id)
            .first()
        )
    if prediction:
        message = (
            f"New nurse-submitted report analysis is available for {patient.name} "
            f"({patient.patient_code}) from {report.original_filename}. {report_marker} "
            f"The model output is {prediction.risk_score:.1f}% ({prediction.risk_tier}); "
            "physician review is requested. This research benchmark output is not a diagnosis "
            "or calibrated clinical risk."
        )
        if (report.analysis or {}).get("predicted_label") == 1:
            message += " The model also classified the report as a positive benchmark label."
        risk_level = prediction.risk_tier
        prediction_id = prediction.id
    else:
        analysis = report.analysis or {}
        reasons = [
            *analysis.get("missing_inputs", []),
            *analysis.get("unsuitable_inputs", []),
        ]
        reason_text = "; ".join(reasons) or analysis.get("message", "The model analysis is incomplete.")
        message = (
            f"Nurse-submitted report analysis needs physician review for {patient.name} "
            f"({patient.patient_code}) from {report.original_filename}. {report_marker} "
            f"No model prediction was produced: {reason_text}"
        )
        risk_level = "Review"
        prediction_id = None

    if alert:
        alert.message = message
        alert.risk_level = risk_level
        alert.prediction_id = prediction_id
        alert.acknowledged = False
    else:
        db.add(models.Alert(
            patient_id=patient.id,
            prediction_id=prediction_id,
            message=message,
            risk_level=risk_level,
            acknowledged=False,
        ))
    db.commit()


@app.get("/api/patients/{patient_id}/symptom-assessments", dependencies=[Depends(get_current_user)])
def list_patient_symptom_assessments(
    patient_id: str,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_patient_access(db, patient_id, current_user)
    assessments = (
        db.query(models.PatientSymptomAssessment)
        .filter(models.PatientSymptomAssessment.patient_id == patient_id)
        .order_by(models.PatientSymptomAssessment.created_at.desc())
        .all()
    )
    return [_symptom_assessment_response(assessment) for assessment in assessments]


@app.post("/api/patients/{patient_id}/symptom-assessments", dependencies=[Depends(get_current_user)])
def create_patient_symptom_assessment(
    patient_id: str,
    assessment_in: schemas.SymptomAssessmentCreate,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_patient_access(db, patient_id, current_user)
    assessment = models.PatientSymptomAssessment(
        patient_id=patient_id,
        recorded_by_user_id=current_user.id,
        symptoms=assessment_in.symptoms,
        onset=assessment_in.onset,
        clinical_context=assessment_in.clinical_context,
        medication_context=assessment_in.medication_context,
        result={},
    )
    db.add(assessment)
    db.flush()
    response = _symptom_assessment_response(assessment)
    assessment.result = response["result"]
    db.commit()
    db.refresh(assessment)
    return _symptom_assessment_response(assessment)


@app.post("/api/patients/{patient_id}/reports", dependencies=[Depends(get_current_user)])
async def upload_medical_report(
    patient_id: str,
    file: UploadFile = File(...),
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role == "patient":
        _require_patient_access(db, patient_id, current_user)
    else:
        _require_clinician(current_user)
        _require_patient_access(db, patient_id, current_user)
    patient = db.query(models.Patient).filter(models.Patient.id == patient_id).first()
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found.")

    original_filename = Path(file.filename or "").name
    extension = original_filename.lower().rsplit(".", 1)[-1] if "." in original_filename else ""
    allowed_types = {
        "pdf": "application/pdf",
        "csv": "text/csv",
        "jpg": "image/jpeg",
        "jpeg": "image/jpeg",
        "png": "image/png",
    }
    if extension not in allowed_types:
        raise HTTPException(status_code=415, detail="Supported report types are PDF, JPG, PNG, and CSV.")

    content = await file.read(20 * 1024 * 1024 + 1)
    if not content:
        raise HTTPException(status_code=400, detail="The uploaded report is empty.")
    if len(content) > 20 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="The report exceeds the 20 MB upload limit.")
    content_type = allowed_types[extension]
    valid_signature = (
        (extension == "pdf" and content.startswith(b"%PDF-"))
        or (extension in {"jpg", "jpeg"} and content.startswith(b"\xff\xd8\xff"))
        or (extension == "png" and content.startswith(b"\x89PNG\r\n\x1a\n"))
        or (extension == "csv" and not content.startswith((b"\x00", b"\xff\xfe", b"\xfe\xff")))
    )
    if not valid_signature:
        raise HTTPException(status_code=415, detail="The file content does not match its supported extension.")
    if extension == "csv" and file.content_type not in {"text/csv", "application/csv", "application/vnd.ms-excel"}:
        raise HTTPException(status_code=415, detail="CSV reports must be uploaded as text/csv.")

    try:
        extraction = extract_report(original_filename, content, content_type)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    report_id = str(uuid.uuid4())
    report_directory = REPORT_STORAGE_DIR
    report_directory.mkdir(parents=True, exist_ok=True)
    storage_path = report_directory / f"{report_id}.{extension}"
    storage_path.write_bytes(content)
    report = models.MedicalReport(
        id=report_id,
        patient_id=patient.id,
        uploaded_by_user_id=current_user.id,
        original_filename=original_filename,
        content_type=content_type,
        storage_path=str(storage_path),
        sha256=hashlib.sha256(content).hexdigest(),
        visit_date=(
            datetime.datetime.fromisoformat(extraction["report_date"])
            if extraction.get("report_date") else None
        ),
        extraction_status=extraction["status"],
        extracted_data={
            "measurements": extraction["measurements"],
            "other_findings": extraction.get("other_findings", []),
            "symptoms": extraction.get("symptoms", []),
            "ocr_used": extraction["ocr_used"],
            "original_text": extraction.get("original_text", ""),
        },
        extraction_warnings=extraction["warnings"],
    )
    db.add(report)
    try:
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        storage_path.unlink(missing_ok=True)
        raise
    db.refresh(report)
    return _report_response(report)


@app.get("/api/patients/{patient_id}/reports", dependencies=[Depends(get_current_user)])
def list_patient_reports(
    patient_id: str,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_patient_access(db, patient_id, current_user)
    if not db.query(models.Patient.id).filter(models.Patient.id == patient_id).first():
        raise HTTPException(status_code=404, detail="Patient not found.")
    query = db.query(models.MedicalReport).filter(models.MedicalReport.patient_id == patient_id)
    reports = query.order_by(models.MedicalReport.created_at.desc()).all()
    return [_report_response(report) for report in reports]


@app.get("/api/reports/{report_id}/file", dependencies=[Depends(get_current_user)])
def download_medical_report(
    report_id: str,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role != "patient":
        _require_clinician(current_user)
    report = db.query(models.MedicalReport).filter(models.MedicalReport.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found.")
    _require_report_access(db, report, current_user)
    path = Path(report.storage_path)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="The stored report file is unavailable.")
    return FileResponse(path, media_type=report.content_type, filename=report.original_filename)


@app.put("/api/reports/{report_id}/measurements", dependencies=[Depends(get_current_user)])
def correct_report_measurements(
    report_id: str,
    corrections: schemas.ReportMeasurementCorrection,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_clinician(current_user)
    report = db.query(models.MedicalReport).filter(models.MedicalReport.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found.")
    _require_report_access(db, report, current_user)
    if report.prediction_id:
        raise HTTPException(status_code=409, detail="A report cannot be corrected after analysis; upload a corrected report.")

    extracted_data = dict(report.extracted_data or {})
    measurements = [
        dict(measurement)
        for measurement in extracted_data.get("measurements", [])
    ]
    by_id = {measurement.get("id"): measurement for measurement in measurements}
    for measurement_id, correction in corrections.values.items():
        measurement = by_id.get(measurement_id)
        if measurement is None:
            raise HTTPException(status_code=422, detail=f"Unknown extracted measurement: {measurement_id}.")
        feature = measurement.get("key")
        normalized_value, normalized_unit = _canonicalize(feature, correction.value, correction.unit)
        if normalized_value is None or normalized_unit != CANONICAL_UNITS.get(feature):
            raise HTTPException(status_code=422, detail=f"Unsupported unit for {measurement.get('label', feature)}.")
        measurement["reviewed_value"] = correction.value
        measurement["reviewed_unit"] = correction.unit
        measurement["normalized_value"] = normalized_value
        measurement["unit"] = normalized_unit
        measurement["confidence"] = 1.0
    report.extracted_data = {**extracted_data, "measurements": measurements}
    report.extraction_status = "reviewed"
    report.reviewed_by_user_id = current_user.id
    report.reviewed_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(report)
    return _report_response(report)


@app.post("/api/reports/{report_id}/analyze", dependencies=[Depends(get_current_user)])
def analyze_medical_report(
    report_id: str,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_clinician(current_user)
    report = db.query(models.MedicalReport).filter(models.MedicalReport.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found.")
    _require_report_access(db, report, current_user)
    if report.analysis and report.analysis.get("eligible"):
        if report.prediction_id:
            patient = db.query(models.Patient).filter(
                models.Patient.id == report.patient_id,
            ).first()
            prediction = db.query(models.Prediction).filter_by(id=report.prediction_id).first()
            if current_user.role == "nurse" and patient and prediction:
                _upsert_nurse_report_alert(db, report, patient, prediction)
            elif report.analysis.get("predicted_label") == 1 and patient and prediction:
                existing_alert = db.query(models.Alert.id).filter_by(
                    patient_id=report.patient_id,
                    prediction_id=report.prediction_id,
                ).first()
                if not existing_alert:
                    probability = report.analysis.get("probability")
                    displayed_probability = (
                        f"{float(probability) * 100:.1f}%"
                        if isinstance(probability, (int, float))
                        else "positive classification"
                    )
                    db.add(models.Alert(
                        patient_id=patient.id,
                        prediction_id=report.prediction_id,
                        message=(
                            f"Positive PhysioNet 2019 benchmark classification for {patient.name} "
                            f"({patient.patient_code}); model output {displayed_probability}. "
                            "Prompt clinician review is required. This research result is not a diagnosis "
                            "or a calibrated clinical risk; assess urgency from the patient's current "
                            "condition and documented warning signs."
                        ),
                        risk_level="High",
                        acknowledged=False,
                    ))
                    db.commit()
                    db.refresh(report)
        return _report_response(report)

    patient = db.query(models.Patient).filter(models.Patient.id == report.patient_id).first()
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found.")
    measurements = (report.extracted_data or {}).get("measurements", [])
    grouped: dict = {}
    for measurement in measurements:
        grouped.setdefault(measurement.get("key"), []).append(measurement)

    inputs = {}
    missing = []
    unsuitable = []
    feature_names = [
        name for name in predictor_instance.model_status().get("feature_names", [])
        if name != "age"
    ]
    for feature in feature_names:
        candidates = grouped.get(feature, [])
        valid = [
            item for item in candidates
            if item.get("normalized_value") is not None
            and item.get("unit") == CANONICAL_UNITS.get(feature)
        ]
        if not valid:
            missing.append(feature)
            continue
        if len(valid) != len(candidates):
            unsuitable.append(f"{feature}: one or more results have missing or unsupported units")
            continue
        if any(float(item.get("confidence", 0)) < 0.7 for item in valid):
            unsuitable.append(f"{feature}: low-confidence extraction must be confirmed by a clinician")
            continue
        if any(item.get("reviewed_value") is None for item in valid):
            unsuitable.append(f"{feature}: extracted value has not been clinician-confirmed")
            continue
        values = {float(item["normalized_value"]) for item in valid}
        if len(values) != 1:
            unsuitable.append(f"{feature}: conflicting results require review")
            continue
        value = values.pop()
        plausibility = {
            "hr": (0, 350), "spo2": (0, 100), "temp": (20, 50), "sbp": (0, 350),
            "map": (0, 300), "dbp": (0, 300), "resp_rate": (0, 120), "wbc": (0, 1000),
            "lactate": (0, 100), "platelets": (0, 10000), "creatinine": (0, 200),
            "bilirubin": (0, 200),
        }.get(feature)
        if plausibility and not plausibility[0] <= value <= plausibility[1]:
            unsuitable.append(f"{feature}: value is outside the supported technical input range")
            continue
        inputs[feature] = value

    age_candidates = grouped.get("age", [])
    model_age = patient.age
    model_age_source = "patient_record"
    if age_candidates:
        valid_age = [
            item for item in age_candidates
            if item.get("normalized_value") is not None
            and item.get("unit") == CANONICAL_UNITS.get("age")
        ]
        if not valid_age:
            missing.append("age")
        elif len(valid_age) != len(age_candidates):
            unsuitable.append("age: one or more extracted ages have missing or unsupported units")
        elif any(float(item.get("confidence", 0)) < 0.7 for item in valid_age):
            unsuitable.append("age: low-confidence extraction must be confirmed by a clinician")
        elif any(item.get("reviewed_value") is None for item in valid_age):
            unsuitable.append("age: extracted value has not been clinician-confirmed")
        else:
            ages = {float(item["normalized_value"]) for item in valid_age}
            if len(ages) != 1:
                unsuitable.append("age: conflicting report ages require review")
            else:
                model_age = ages.pop()
                model_age_source = "clinician_confirmed_report"
    if not isinstance(model_age, (int, float)) or not 1 <= model_age <= 125:
        unsuitable.append("age: value is outside the supported technical input range")

    if missing or unsuitable:
        report.analysis = {
            "eligible": False,
            "message": "Insufficient information for a reliable model prediction.",
            "missing_inputs": missing,
            "unsuitable_inputs": unsuitable,
            "model_version": predictor_instance.model_status().get("model_version"),
            "limitations": [
                "The model predicts the PhysioNet Challenge 2019 benchmark label, not a diagnosis.",
                "This model has not been clinically validated and must not be used to rule out sepsis.",
            ],
        }
        db.commit()
        db.refresh(report)
        if current_user.role == "nurse":
            _upsert_nurse_report_alert(db, report, patient, None)
            db.refresh(report)
        return _report_response(report)

    try:
        model_output = predictor_instance.predict(inputs, model_age)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except ModelUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    warnings = []
    try:
        explanation = shap_service_instance.explain(inputs, model_age)
    except (ModelUnavailableError, RuntimeError) as exc:
        logger.warning("SHAP explanation unavailable for report %s: %s", report.id, exc)
        explanation = None
        warnings.append("A genuine SHAP explanation was unavailable; no feature contributions are shown.")
    if explanation:
        explanation = {
            **explanation,
            "factors": [
                {**factor, "unit": CANONICAL_UNITS.get(factor["factor"])}
                for factor in explanation["factors"]
            ],
        }

    vitals_entry = models.VitalsEntry(
        patient_id=patient.id,
        hr=inputs["hr"],
        temp=inputs["temp"],
        resp_rate=inputs["resp_rate"],
        sbp=inputs["sbp"],
        map=inputs["map"],
        dbp=inputs["dbp"],
        spo2=inputs["spo2"],
        wbc=inputs["wbc"],
        lactate=inputs["lactate"],
        platelets=inputs["platelets"],
        creatinine=inputs["creatinine"],
        bilirubin=inputs["bilirubin"],
        additional_labs={"source_report_id": report.id},
    )
    db.add(vitals_entry)
    db.flush()
    prediction = models.Prediction(
        patient_id=patient.id,
        vitals_entry_id=vitals_entry.id,
        risk_score=model_output["probability"] * 100,
        risk_tier=model_output["risk_tier"],
        model_used=f'{model_output["model_used"]} ({model_output["model_version"]})',
        shap_top_factors=explanation["factors"] if explanation else [],
    )
    db.add(prediction)
    db.flush()
    report.prediction_id = prediction.id
    report.extraction_status = "analyzed"
    if current_user.role == "nurse":
        _upsert_nurse_report_alert(db, report, patient, prediction)
    elif model_output["predicted_label"] == 1:
        db.add(models.Alert(
            patient_id=patient.id,
            prediction_id=prediction.id,
            message=(
                f"Positive PhysioNet 2019 benchmark classification for {patient.name} "
                f"({patient.patient_code}); model output {model_output['probability'] * 100:.1f}%. "
                "Prompt clinician review is required. This research result is not a diagnosis "
                "or a calibrated clinical risk; assess urgency from the patient's current "
                "condition and documented warning signs."
            ),
            risk_level="High",
            acknowledged=False,
        ))
    report.analysis = {
        "eligible": True,
        "message": "The model produced a benchmark-label classification. This output is not a diagnosis or clinically calibrated risk estimate.",
        "model_name": model_output["model_used"],
        "model_version": model_output["model_version"],
        "prediction_created_at": prediction.created_at.isoformat() if prediction.created_at else datetime.datetime.utcnow().isoformat(),
        "model_input_count": len(model_output["input_features"]),
        "model_feature_count": len(predictor_instance.model_status().get("feature_names", [])),
        "threshold": model_output["threshold"],
        "model_evaluation": predictor_instance.model_status().get("metrics", {}).get("test", {}),
        "target_column": model_output["target_column"],
        "target_definition": model_output["target_definition"],
        "prediction_horizon_hours": model_output["prediction_horizon_hours"],
        "prediction_task": model_output["prediction_task"],
        "predicted_label": model_output["predicted_label"],
        "probability": model_output["probability"],
        "input_features": model_output["input_features"],
        "patient_age_from_record": patient.age,
        "model_age": model_age,
        "model_age_source": model_age_source,
        "shap": explanation,
        "warnings": warnings,
        "limitations": [
            "The model predicts the PhysioNet Challenge 2019 benchmark label, not a diagnosis.",
            "The model has not been clinically validated; a low output does not rule out sepsis.",
            "SHAP describes model behavior, not medical causation.",
        ],
    }
    db.commit()
    db.refresh(report)
    return _report_response(report)


# 6. Alerts & Acknowledgements Endpoint
@app.get("/api/alerts", response_model=List[schemas.AlertResponse], dependencies=[Depends(get_current_user)])
def get_all_alerts(
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role == "patient":
        raise HTTPException(status_code=403, detail="Clinical alert history is restricted to staff.")
    patient_query = db.query(models.Patient.id)
    if current_user.role != "admin":
        patient_query = patient_query.join(
            models.PatientCareTeam,
            models.PatientCareTeam.patient_id == models.Patient.id,
        ).filter(models.PatientCareTeam.user_id == current_user.id)
    patient_ids = [row[0] for row in patient_query.all()]
    alerts = (
        db.query(models.Alert)
        .filter(models.Alert.patient_id.in_(patient_ids))
        .order_by(models.Alert.created_at.desc())
        .all()
    )
    results = []
    for a in alerts:
        p = db.query(models.Patient).filter(models.Patient.id == a.patient_id).first()
        if p:
            results.append(schemas.AlertResponse(
                id=a.id,
                patient_id=p.id,
                patient_name=p.name,
                patient_code=p.patient_code,
                message=a.message,
                risk_level=a.risk_level,
                acknowledged=a.acknowledged,
                created_at=a.created_at
            ))
    return results

@app.post("/api/alerts/{id}/acknowledge", dependencies=[Depends(get_current_user)])
def acknowledge_alert(
    id: str,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_clinician(current_user)
    alert = db.query(models.Alert).filter(models.Alert.id == id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found.")
    _require_patient_access(db, alert.patient_id, current_user)
    alert.acknowledged = True
    db.commit()
    return {"status": "success", "message": "Alert acknowledged."}

# 7. Admin Doctor Accounts Management
@app.get("/api/admin/doctors", dependencies=[Depends(require_admin)])
def get_doctors(db: Session = Depends(get_db)):
    doctors = db.query(models.User).filter(
        models.User.role == "doctor",
        models.User.is_active.is_(True),
    ).all()
    return [{
        "id": d.id,
        "name": d.name,
        "email": d.email,
        "department": d.department,
        "created_at": d.created_at
    } for d in doctors]

@app.get("/api/admin/clinical-users", dependencies=[Depends(require_admin)])
def get_clinical_users(db: Session = Depends(get_db)):
    users = (
        db.query(models.User)
        .filter(
            models.User.role.in_(("doctor", "nurse")),
            models.User.is_active.is_(True),
        )
        .order_by(models.User.name.asc())
        .all()
    )
    return [{
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "role": user.role,
        "department": user.department,
    } for user in users]

@app.post("/api/admin/doctors", dependencies=[Depends(require_admin)])
def create_doctor(doc_in: schemas.UserCreate, db: Session = Depends(get_db)):
    existing = db.query(models.User).filter(models.User.email == doc_in.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered.")
    if db.query(models.User.id).filter(
        models.User.role == "doctor",
        models.User.is_active.is_(True),
    ).first():
        raise HTTPException(status_code=409, detail="An active doctor account already exists.")
    
    doc = models.User(
        name=doc_in.name,
        email=doc_in.email,
        password_hash=hash_password(doc_in.password),
        role="doctor",
        department=doc_in.department or "ICU / Critical Care"
    )
    db.add(doc)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if db.query(models.User.id).filter(
            models.User.role == "doctor",
            models.User.is_active.is_(True),
        ).first():
            raise HTTPException(status_code=409, detail="An active doctor account already exists.") from exc
        if db.query(models.User.id).filter(models.User.email == doc_in.email).first():
            raise HTTPException(status_code=400, detail="Email already registered.") from exc
        raise
    db.refresh(doc)
    return {"id": doc.id, "name": doc.name, "email": doc.email, "department": doc.department}

@app.delete("/api/admin/doctors/{id}", dependencies=[Depends(require_admin)])
def delete_doctor(id: str, db: Session = Depends(get_db)):
    doc = db.query(models.User).filter(models.User.id == id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Doctor not found.")
    db.delete(doc)
    db.commit()
    return {"status": "success", "message": "Doctor account removed."}

# 8. Dataset validation and model training
@app.post("/api/admin/dataset-upload", dependencies=[Depends(require_admin)])
def upload_dataset(
    file: UploadFile = File(...),
    upload_token: Optional[str] = Header(None, alias="X-Dataset-Upload-Token"),
):
    expected_token = os.getenv("DATASET_UPLOAD_TOKEN")
    if not expected_token:
        raise HTTPException(status_code=503, detail="Dataset training is disabled until DATASET_UPLOAD_TOKEN is configured.")
    if not upload_token or not hmac.compare_digest(upload_token, expected_token):
        raise HTTPException(status_code=401, detail="A valid dataset upload token is required.")
    raise HTTPException(
        status_code=410,
        detail=(
            "CSV model training has been retired. Configure PHYSIONET_2019_DATA_DIR "
            "with the official local .psv patient files and use "
            "POST /api/admin/dataset/physionet/train."
        ),
    )


@app.post("/api/admin/dataset/physionet/train", dependencies=[Depends(require_admin)])
def train_physionet_dataset(
    upload_token: Optional[str] = Header(None, alias="X-Dataset-Upload-Token"),
):
    expected_token = os.getenv("DATASET_UPLOAD_TOKEN")
    if not expected_token:
        raise HTTPException(
            status_code=503,
            detail="Dataset training is disabled until DATASET_UPLOAD_TOKEN is configured.",
        )
    if not upload_token or not hmac.compare_digest(upload_token, expected_token):
        raise HTTPException(status_code=401, detail="A valid dataset upload token is required.")
    try:
        return predictor_instance.train_from_directory()
    except DatasetValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

# 9. Unified Frontend Static File Server (Single Port Integration on Port 8000)
dist_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "dist"))

if os.path.exists(dist_dir):
    assets_dir = os.path.join(dist_dir, "assets")
    if os.path.exists(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    async def serve_frontend(full_path: str):
        if full_path.startswith("api"):
            raise HTTPException(status_code=404, detail="API endpoint not found")
        file_path = os.path.join(dist_dir, full_path)
        if full_path and os.path.exists(file_path) and os.path.isfile(file_path):
            return FileResponse(file_path)
        return FileResponse(os.path.join(dist_dir, "index.html"))
