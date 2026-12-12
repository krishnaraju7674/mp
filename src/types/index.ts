export type UserRole = 'doctor' | 'nurse' | 'admin' | 'patient';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department?: string;
  token?: string;
  approval_required?: boolean;
}

export type RiskTier = 'Critical' | 'High' | 'Moderate' | 'Low';
export type ConditionTrend = 'Deteriorating' | 'Stable' | 'Improving' | 'Unknown';

export interface Patient {
  portal_email?: string;
  id: string;
  patient_code: string;
  name: string;
  age: number;
  gender: string;
  contact?: string;
  admission_date: string;
  department: string;
  bed_number: string;
  medical_history?: string;
  current_risk_score?: number;
  current_risk_tier?: RiskTier;
  condition_trend?: ConditionTrend;
  last_updated?: string;
}

export interface VitalsInput {
  patient_id: string;
  hr: number;
  temp: number;
  resp_rate: number;
  sbp: number;
  map?: number;
  dbp?: number;
  spo2: number;
  wbc: number;
  lactate: number;
  platelets: number;
  creatinine: number;
  bilirubin: number;
  urine_output?: number;
  additional_labs?: Record<string, number>;
}

export interface ShapFactor {
  factor: string;
  value: string;
  impact: string;
  direction: '+' | '-';
  contribution: number;
  output_scale: string;
  unit?: string;
}

export interface PredictionResult {
  id: string;
  patient_id: string;
  vitals_entry_id: string;
  risk_score: number;
  risk_tier: RiskTier;
  model_used: string;
  confidence_score: number | null;
  rf_score: number | null;
  xgb_score: number | null;
  lgbm_score: number | null;
  shap_top_factors: ShapFactor[];
  created_at: string;
  alert_generated: boolean;
  alert_message?: string;
  predicted_label: 0 | 1;
  target_column: string;
  target_definition: string;
  prediction_horizon_hours: number;
  prediction_task: string;
  model_version: string;
  shap_base_value: number;
  shap_model_output: number;
  shap_output_scale: string;
}

export interface PatientHistoryEntry {
  prediction_id: string;
  timestamp: string;
  risk_score: number;
  risk_tier: RiskTier;
  model_used: string;
  lgbm_score: number | null;
  rf_score: number | null;
  xgb_score: number | null;
  shap_top_factors: ShapFactor[];
  vitals: Partial<VitalsInput>;
}

export interface ClinicalMeasurement {
  id: string;
  key: string;
  label: string;
  original_value: number;
  normalized_value: number | null;
  original_unit: string | null;
  unit: string | null;
  reference_range: string | null;
  collection_date: string | null;
  timestamp?: string | null;
  confidence: number;
  source: string;
  reviewed_value?: number;
  reviewed_unit?: string;
}

export interface ReportAnalysis {
  eligible: boolean;
  message: string;
  missing_inputs?: string[];
  unsuitable_inputs?: string[];
  model_version?: string | null;
  model_name?: string;
  prediction_created_at?: string;
  model_input_count?: number;
  model_feature_count?: number;
  input_features?: Record<string, number>;
  model_age?: number;
  model_age_source?: 'patient_record' | 'clinician_confirmed_report';
  threshold?: number;
  model_evaluation?: {
    auroc?: number;
    precision?: number;
    brier_score?: number;
  };
  target_column?: string;
  target_definition?: string;
  prediction_horizon_hours?: number;
  prediction_task?: string;
  predicted_label?: 0 | 1;
  probability?: number;
  shap?: {
    base_value: number;
    model_output: number;
    output_scale: string;
    factors: ShapFactor[];
  } | null;
  warnings?: string[];
  limitations?: string[];
}

export interface MedicalReport {
  id: string;
  patient_id: string;
  uploaded_by_user_id: string;
  original_filename: string;
  content_type: string;
  visit_date: string | null;
  created_at: string;
  extraction_status: string;
  extracted_data: {
    measurements: ClinicalMeasurement[];
    symptoms?: Array<{
      text: string;
      source: string;
    }>;
    other_findings?: Array<{
      name: string;
      value: string;
      unit: string | null;
      reference_range: string | null;
      collection_date: string | null;
      source: string;
    }>;
    ocr_used: boolean;
    original_text?: string;
  };
  extraction_warnings: string[];
  analysis: ReportAnalysis | null;
  prediction_id: string | null;
  reviewed_at: string | null;
  download_url: string;
}

export interface SymptomAssessment {
  id: string;
  patient_id: string;
  symptoms: string[];
  symptom_labels: string[];
  onset: string | null;
  clinical_context: string | null;
  medication_context: string | null;
  result: {
    summary: string;
    emergency_warning_signs: string[];
    consultation_recommendation: string;
    recommended_service: string;
    sepsis_stage: string | null;
    test_recommendation: string;
    medication_recommendation: string;
    limitations: string[];
  };
  created_at: string;
}

export interface PatientCareTeamMember {
  user_id: string;
  name: string;
  email: string;
  role: 'doctor' | 'nurse';
  department?: string;
  assigned_at: string;
}

export interface AlertItem {
  id: string;
  patient_id: string;
  patient_name: string;
  patient_code: string;
  room?: string;
  message: string;
  risk_level: string; // 'Critical' | 'High' | 'Moderate'
  acknowledged: boolean;
  acknowledged_by?: string;
  acknowledged_at?: string;
  action_status?: string;
  reasons?: string[];
  created_at: string;
}

export interface NurseTask {
  id: string;
  patient_id: string;
  patient_name: string;
  room: string;
  task: string;
  due_time: string;
  status: 'pending' | 'completed';
  priority: 'critical' | 'high' | 'moderate' | 'normal';
  completed_by?: string;
  completed_at?: string;
  created_at: string;
}

export interface DeteriorationComparison {
  parameter: string;
  previous: string | number;
  current: string | number;
  change: string;
  direction: 'up' | 'down' | 'neutral';
  isAbnormal: boolean;
}

export interface DashboardSummary {
  total_patients: number;
  unscored_patients: number;
  high_risk_patients: number;
  moderate_risk_patients: number;
  low_risk_patients: number;
  active_alerts_count: number;
  recent_alerts: AlertItem[];
  model_benchmarks: {
    dataset: string;
    models: Array<{
      name: string;
      utility_score?: number;
      auroc: number;
      sensitivity: number;
      specificity: number;
      best: boolean;
    }>;
  };
  predictions_sparkline: Array<{
    hour: string;
    total: number;
    high_risk: number;
  }>;
}

export interface DoctorNote {
  id: string;
  patient_id: string;
  doctor_name: string;
  note: string;
  timestamp: string;
  updated_at?: string;
}
