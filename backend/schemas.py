from pydantic import BaseModel, Field, field_validator
from typing import List, Optional, Dict, Any
from datetime import datetime

# User Schemas
class UserLogin(BaseModel):
    staff_key: str = ""
    email: str = Field(..., min_length=3, max_length=320, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: str

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.strip().lower()

class UserCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=160)
    email: str = Field(..., min_length=3, max_length=320, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: str = Field(..., min_length=6, max_length=256)
    role: str = "doctor"

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.strip().lower()

class PatientRegister(UserLogin):
    password: str = Field(min_length=6, max_length=256)
    name: str = Field(default="", max_length=160)


class PortalAddress(BaseModel):
    portal_id: Optional[str] = Field(default=None, pattern=r"^[a-fA-F0-9]{12}$")
    email: str = Field(max_length=320, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class EmailProof(BaseModel):
    code: str = Field(min_length=8, max_length=512)
    verifier: str = Field(min_length=43, max_length=128)


class PatientCareTeamAssignment(BaseModel):
    user_id: str = Field(..., min_length=1)

class UserResponse(BaseModel):
    id: str
    name: str
    email: str
    role: str
    department: Optional[str]
    token: Optional[str] = None

# Patient Schemas
class PatientCreate(BaseModel):
    portal_id: Optional[str] = Field(default=None, pattern=r"^[a-fA-F0-9]{12}$")
    portal_email: Optional[str] = Field(default=None, max_length=320, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    patient_code: str
    name: str
    age: int
    gender: str
    contact: Optional[str] = ""
    admission_date: Optional[datetime] = None
    department: Optional[str] = "MICU"
    bed_number: Optional[str] = "B-101"
    medical_history: Optional[str] = ""

class PatientUpdate(BaseModel):
    name: Optional[str] = None
    age: Optional[int] = None
    gender: Optional[str] = None
    contact: Optional[str] = None
    department: Optional[str] = None
    bed_number: Optional[str] = None
    medical_history: Optional[str] = None

class PatientResponse(BaseModel):
    id: str
    patient_code: str
    name: str
    age: int
    gender: str
    contact: Optional[str]
    admission_date: datetime
    department: str
    bed_number: str
    medical_history: Optional[str]
    current_risk_score: Optional[float] = None
    current_risk_tier: Optional[str] = None
    last_updated: Optional[datetime] = None

class PatientCareTeamMember(BaseModel):
    user_id: str
    name: str
    email: str
    role: str
    department: Optional[str]
    assigned_at: datetime

class PatientInvitationResponse(BaseModel):
    token: str
    expires_at: datetime

# Vitals Schemas
class VitalsInput(BaseModel):
    patient_id: str
    hr: float = Field(..., description="Heart rate in bpm")
    temp: float = Field(..., description="Temperature in deg C")
    resp_rate: float = Field(..., description="Respiratory rate in breaths/min")
    sbp: float = Field(..., description="Systolic BP in mmHg")
    map: Optional[float] = None
    dbp: Optional[float] = None
    spo2: float = Field(..., description="Pulse Oximetry SpO2 %")
    wbc: float = Field(..., description="White Blood Cell count (x10^3/uL)")
    lactate: float = Field(..., description="Lactic Acid (mmol/L)")
    platelets: float = Field(..., description="Platelet Count (x10^3/uL)")
    creatinine: float = Field(..., description="Serum Creatinine (mg/dL)")
    bilirubin: float = Field(..., description="Total Bilirubin (mg/dL)")
    urine_output: Optional[float] = Field(None, description="Urine Output (mL/hr)")
    additional_labs: Optional[Dict[str, float]] = None

class ShapFactor(BaseModel):
    factor: str
    value: str
    impact: str
    direction: str # '+' or '-'
    contribution: float
    output_scale: str

class PredictionResponse(BaseModel):
    id: str
    patient_id: str
    vitals_entry_id: str
    risk_score: float
    risk_tier: str # 'Low', 'Moderate', 'High'
    model_used: str
    confidence_score: Optional[float] = None
    rf_score: Optional[float] = None
    xgb_score: Optional[float] = None
    lgbm_score: Optional[float] = None
    shap_top_factors: List[ShapFactor]
    created_at: datetime
    alert_generated: bool
    alert_message: Optional[str] = None
    predicted_label: int
    target_column: str
    target_definition: str
    prediction_horizon_hours: int
    prediction_task: str
    model_version: str
    shap_base_value: float
    shap_model_output: float
    shap_output_scale: str

class AlertResponse(BaseModel):
    id: str
    patient_id: str
    patient_name: str
    patient_code: str
    message: str
    risk_level: str
    acknowledged: bool
    created_at: datetime

class DashboardSummary(BaseModel):
    total_patients: int
    unscored_patients: int = 0
    high_risk_patients: int
    moderate_risk_patients: int
    low_risk_patients: int
    active_alerts_count: int
    recent_alerts: List[AlertResponse]
    model_benchmarks: Dict[str, Any]
    predictions_sparkline: List[Dict[str, Any]]


class MeasurementCorrection(BaseModel):
    value: float = Field(..., allow_inf_nan=False)
    unit: str = Field(..., min_length=1, max_length=32)


class ReportMeasurementCorrection(BaseModel):
    values: Dict[str, MeasurementCorrection]


SYMPTOM_OPTIONS = {
    "fever_or_shivering",
    "confusion_or_disorientation",
    "shortness_of_breath",
    "unresponsive_or_hard_to_wake",
    "blue_or_gray_lips",
    "clammy_or_sweaty_skin",
    "severe_pain_or_discomfort",
    "fast_heart_rate",
    "weak_or_irregular_pulse",
    "reduced_urine_output",
    "cold_or_pale_skin",
    "new_extreme_weakness",
    "other",
}


class SymptomAssessmentCreate(BaseModel):
    symptoms: List[str] = Field(..., max_length=len(SYMPTOM_OPTIONS))
    onset: Optional[str] = Field(None, max_length=160)
    clinical_context: Optional[str] = Field(None, max_length=4000)
    medication_context: Optional[str] = Field(None, max_length=2000)

    @field_validator("symptoms")
    @classmethod
    def validate_symptoms(cls, value: List[str]) -> List[str]:
        invalid = set(value) - SYMPTOM_OPTIONS
        if invalid:
            raise ValueError(f"Unsupported symptom selections: {', '.join(sorted(invalid))}.")
        return list(dict.fromkeys(value))

class NoteInput(BaseModel):
    note: str = Field(min_length=1, max_length=10000, pattern=r"\S")


class TaskInput(BaseModel):
    patient_id: str
    task: str = Field(min_length=1, max_length=2000, pattern=r"\S")
    priority: str = Field(pattern="^(normal|moderate|high|critical)$")
    due_time: str = Field(min_length=1, max_length=100)

class AccountState(BaseModel):
    active: bool


class ProfileInput(BaseModel):
    display_name: str = Field(min_length=1, max_length=80, pattern=r"\S")
