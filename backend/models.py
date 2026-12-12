import datetime
import uuid
from sqlalchemy import Column, String, Integer, Float, Boolean, DateTime, ForeignKey, Text, JSON, UniqueConstraint, Index, text
from sqlalchemy.orm import relationship
from database import Base

class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        Index(
            "uq_one_active_clinician_per_role",
            "role",
            unique=True,
            sqlite_where=text("role IN ('doctor', 'nurse') AND is_active = 1 AND password_hash != 'supabase'"),
        ).ddl_if(dialect="sqlite"),
    )

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    name = Column(String, nullable=False)
    email = Column(String, unique=True, index=True, nullable=False)
    password_hash = Column(String, nullable=False)
    role = Column(String, nullable=False, default="doctor") # 'doctor' or 'admin'
    department = Column(String, nullable=True, default="ICU / Critical Care")
    is_active = Column(Boolean, nullable=False, default=True, server_default=text("true"))
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

class Patient(Base):
    __tablename__ = "patients"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_code = Column(String, unique=True, index=True, nullable=False)
    name = Column(String, nullable=False)
    age = Column(Integer, nullable=False)
    gender = Column(String, nullable=False)
    contact = Column(String, nullable=True)
    admission_date = Column(DateTime, default=datetime.datetime.utcnow)
    department = Column(String, default="MICU")
    bed_number = Column(String, default="B-101")
    medical_history = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    vitals = relationship("VitalsEntry", back_populates="patient", cascade="all, delete-orphan")
    predictions = relationship("Prediction", back_populates="patient", cascade="all, delete-orphan")
    alerts = relationship("Alert", back_populates="patient", cascade="all, delete-orphan")

class VitalsEntry(Base):
    __tablename__ = "vitals_entries"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(String, ForeignKey("patients.id"), nullable=False)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow)
    
    # Clinical Vitals & Labs
    hr = Column(Float, nullable=False)           # Heart rate (bpm)
    temp = Column(Float, nullable=False)         # Temp (°C)
    resp_rate = Column(Float, nullable=False)    # Respiration Rate (breaths/min)
    sbp = Column(Float, nullable=False)          # Systolic BP (mmHg)
    map = Column(Float, nullable=True)           # Mean Arterial Pressure (mmHg)
    dbp = Column(Float, nullable=True)           # Diastolic BP (mmHg)
    spo2 = Column(Float, nullable=False)         # Oxygen Saturation (%)
    wbc = Column(Float, nullable=False)          # White Blood Cell count (x10^3/µL)
    lactate = Column(Float, nullable=False)      # Lactic Acid (mmol/L)
    platelets = Column(Float, nullable=False)    # Platelet Count (x10^3/µL)
    creatinine = Column(Float, nullable=False)   # Creatinine (mg/dL)
    bilirubin = Column(Float, nullable=False)    # Total Bilirubin (mg/dL)
    urine_output = Column(Float, nullable=True) # Urine Output (mL/hr)
    
    # Flexible Additional Labs
    additional_labs = Column(JSON, nullable=True) # e.g. {"pH": 7.31, "FiO2": 0.4, "BUN": 22.0}
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    patient = relationship("Patient", back_populates="vitals")
    prediction = relationship("Prediction", back_populates="vitals_entry", uselist=False)

class Prediction(Base):
    __tablename__ = "predictions"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(String, ForeignKey("patients.id"), nullable=False)
    vitals_entry_id = Column(String, ForeignKey("vitals_entries.id"), nullable=False)
    
    risk_score = Column(Float, nullable=False) # e.g. 91.5 %
    risk_tier = Column(String, nullable=False) # 'Low', 'Moderate', 'High'
    model_used = Column(String, default="Not specified")
    confidence_score = Column(Float, nullable=True)
    rf_score = Column(Float, nullable=True) # Random Forest comparison score
    xgb_score = Column(Float, nullable=True) # XGBoost comparison score
    lgbm_score = Column(Float, nullable=True)
    shap_top_factors = Column(JSON, nullable=False) # Model-derived SHAP feature contributions
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    patient = relationship("Patient", back_populates="predictions")
    vitals_entry = relationship("VitalsEntry", back_populates="prediction")
    alerts = relationship("Alert", back_populates="prediction")

class Alert(Base):
    __tablename__ = "alerts"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(String, ForeignKey("patients.id"), nullable=False)
    prediction_id = Column(String, ForeignKey("predictions.id"), nullable=True)
    message = Column(String, nullable=False)
    risk_level = Column(String, nullable=False) # 'High', 'Moderate'
    acknowledged = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    patient = relationship("Patient", back_populates="alerts")
    prediction = relationship("Prediction", back_populates="alerts")


class MedicalReport(Base):
    __tablename__ = "medical_reports"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(String, ForeignKey("patients.id"), nullable=False, index=True)
    uploaded_by_user_id = Column(String, ForeignKey("users.id"), nullable=False)
    prediction_id = Column(String, ForeignKey("predictions.id"), nullable=True)
    original_filename = Column(String, nullable=False)
    content_type = Column(String, nullable=False)
    storage_path = Column(String, nullable=False)
    sha256 = Column(String, nullable=False)
    visit_date = Column(DateTime, nullable=True)
    extraction_status = Column(String, nullable=False, default="pending")
    extracted_data = Column(JSON, nullable=False, default=dict)
    extraction_warnings = Column(JSON, nullable=False, default=list)
    analysis = Column(JSON, nullable=True)
    reviewed_by_user_id = Column(String, ForeignKey("users.id"), nullable=True)
    reviewed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    patient = relationship("Patient")
    uploaded_by = relationship("User", foreign_keys=[uploaded_by_user_id])
    reviewed_by = relationship("User", foreign_keys=[reviewed_by_user_id])
    prediction = relationship("Prediction")


class PatientSymptomAssessment(Base):
    __tablename__ = "patient_symptom_assessments"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(String, ForeignKey("patients.id"), nullable=False, index=True)
    recorded_by_user_id = Column(String, ForeignKey("users.id"), nullable=False)
    symptoms = Column(JSON, nullable=False, default=list)
    onset = Column(String, nullable=True)
    clinical_context = Column(Text, nullable=True)
    medication_context = Column(Text, nullable=True)
    result = Column(JSON, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    patient = relationship("Patient")
    recorded_by = relationship("User")


class PatientCareTeam(Base):
    __tablename__ = "patient_care_team"
    __table_args__ = (UniqueConstraint("patient_id", "user_id", name="uq_patient_care_team_member"),)

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(String, ForeignKey("patients.id"), nullable=False, index=True)
    user_id = Column(String, ForeignKey("users.id"), nullable=False, index=True)
    assigned_by_user_id = Column(String, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    patient = relationship("Patient")
    user = relationship("User", foreign_keys=[user_id])
    assigned_by = relationship("User", foreign_keys=[assigned_by_user_id])


class PatientInvitation(Base):
    __tablename__ = "patient_invitations"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(String, ForeignKey("patients.id"), nullable=False, index=True)
    token_hash = Column(String, unique=True, nullable=False, index=True)
    created_by_user_id = Column(String, ForeignKey("users.id"), nullable=False)
    expires_at = Column(DateTime, nullable=False)
    used_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    patient = relationship("Patient")
    created_by = relationship("User")


class PatientPortalLink(Base):
    __tablename__ = "patient_portal_links"
    __table_args__ = (
        UniqueConstraint("patient_id", name="uq_patient_portal_link_patient"),
        UniqueConstraint("user_id", name="uq_patient_portal_link_user"),
    )

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(String, ForeignKey("patients.id"), nullable=False)
    user_id = Column(String, ForeignKey("users.id"), nullable=False)
    invitation_id = Column(String, ForeignKey("patient_invitations.id"), nullable=True, unique=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    patient = relationship("Patient")
    user = relationship("User")
    invitation = relationship("PatientInvitation")

class DoctorNote(Base):
    __tablename__ = "doctor_notes"
    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(String, ForeignKey("patients.id"), index=True, nullable=False)
    author_id = Column(String, ForeignKey("users.id"), nullable=False)
    note = Column(Text, nullable=False)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime)


class NurseTask(Base):
    __tablename__ = "nurse_tasks"
    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(String, ForeignKey("patients.id"), index=True, nullable=False)
    author_id = Column(String, ForeignKey("users.id"), nullable=False)
    task = Column(Text, nullable=False)
    due_time = Column(String, nullable=False)
    priority = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    completed_by = Column(String, ForeignKey("users.id"))
    completed_at = Column(DateTime)

class ShiftHandover(Base):
    __tablename__ = "shift_handovers"
    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    patient_id = Column(String, ForeignKey("patients.id"), nullable=False, index=True)
    author_id = Column(String, ForeignKey("users.id"), nullable=False)
    note = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)


class ActivityLog(Base):
    __tablename__ = "activity_logs"
    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    actor = Column(String, nullable=False)
    action = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)


class Notification(Base):
    __tablename__ = "notifications"
    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(String, ForeignKey("users.id"), nullable=False, index=True)
    message = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    read_at = Column(DateTime)


class UserProfile(Base):
    __tablename__ = "user_profiles"
    user_id = Column(String, ForeignKey("users.id"), primary_key=True)
    display_name = Column(String, nullable=False)

class PortalEmail(Base):
    __tablename__ = "portal_emails"
    email = Column(String, primary_key=True)
    patient_id = Column(String, ForeignKey("patients.id"), unique=True)
    verified_user_id = Column(String, ForeignKey("users.id"), unique=True)
