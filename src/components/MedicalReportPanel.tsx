import React, { useEffect, useMemo, useState } from 'react';
import {
  analyzeMedicalReport,
  correctMedicalReportMeasurements,
  createPatientInvitation,
  createSymptomAssessment,
  downloadMedicalReport,
  fetchMedicalReports,
  fetchSymptomAssessments,
  uploadMedicalReport,
} from '../services/api';
import { ClinicalMeasurement, MedicalReport, Patient, SymptomAssessment } from '../types';
import { Activity, Copy, Download, FileText, ShieldAlert, Upload, ClipboardList, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { jsPDF } from 'jspdf';

interface MedicalReportPanelProps {
  patientId: string;
  readOnly?: boolean;
  canManageAccess?: boolean;
  liveRefresh?: boolean;
  section?: 'all' | 'symptoms' | 'reports' | 'comparison';
  patient?: Patient | null;
}

interface MeasurementDraft {
  value: string;
  unit: string;
}

const MODEL_FEATURES = [
  { key: 'hr', label: 'Heart rate', unit: 'bpm' },
  { key: 'spo2', label: 'Oxygen saturation', unit: '%' },
  { key: 'temp', label: 'Temperature', unit: '°C' },
  { key: 'sbp', label: 'Systolic blood pressure', unit: 'mmHg' },
  { key: 'map', label: 'Mean arterial pressure', unit: 'mmHg' },
  { key: 'dbp', label: 'Diastolic blood pressure', unit: 'mmHg' },
  { key: 'resp_rate', label: 'Respiratory rate', unit: 'breaths/min' },
  { key: 'wbc', label: 'White blood cell count', unit: '10^3/µL' },
  { key: 'lactate', label: 'Lactate', unit: 'mmol/L' },
  { key: 'platelets', label: 'Platelets', unit: '10^3/µL' },
  { key: 'creatinine', label: 'Creatinine', unit: 'mg/dL' },
  { key: 'bilirubin', label: 'Total bilirubin', unit: 'mg/dL' },
  { key: 'age', label: 'Age', unit: 'years' },
] as const;

const MODEL_FEATURE_KEYS = MODEL_FEATURES.map(({ key }) => key);

const assertReviewPersisted = (
  report: MedicalReport,
  corrections: Record<string, { value: number; unit: string }>,
) => {
  const savedMeasurements = new Map(report.extracted_data.measurements.map((item) => [item.id, item]));
  const missingReview = Object.entries(corrections).find(([id, correction]) => {
    const saved = savedMeasurements.get(id);
    return saved?.reviewed_value !== correction.value || saved.reviewed_unit !== correction.unit;
  });
  if (missingReview) {
    throw new Error('The review API response did not confirm all saved measurements. Please retry the review.');
  }
};

const assertValidModelAnalysis = (report: MedicalReport) => {
  const analysis = report.analysis;
  if (!analysis?.eligible) return;
  if (
    typeof analysis.probability !== 'number'
    || !Number.isFinite(analysis.probability)
    || analysis.probability < 0
    || analysis.probability > 1
  ) {
    throw new Error('The analysis API marked this report eligible but returned no valid model probability.');
  }
  const inputFeatures = analysis.input_features;
  const returnedKeys = inputFeatures ? Object.keys(inputFeatures) : [];
  if (
    analysis.model_input_count !== MODEL_FEATURE_KEYS.length
    || analysis.model_feature_count !== MODEL_FEATURE_KEYS.length
    || returnedKeys.join(',') !== MODEL_FEATURE_KEYS.join(',')
    || Object.values(inputFeatures || {}).some((value) => !Number.isFinite(value))
  ) {
    throw new Error('The analysis API returned an incomplete or incorrectly ordered model input set.');
  }
};

const displayValue = (measurement: ClinicalMeasurement) =>
  measurement.normalized_value ?? measurement.reviewed_value ?? measurement.original_value;

const validModelProbability = (report: MedicalReport | null) => {
  const probability = report?.analysis?.probability;
  return report?.analysis?.eligible
    && typeof probability === 'number'
    && Number.isFinite(probability)
    && probability >= 0
    && probability <= 1
    ? probability
    : null;
};

const measurementValue = (measurement: ClinicalMeasurement) =>
  measurement.normalized_value ?? measurement.reviewed_value ?? null;

const warningRule = (measurement: ClinicalMeasurement) => {
  const value = measurementValue(measurement);
  if (value == null) return null;
  const referenceBounds = measurement.reference_range?.match(
    /^\s*([-+]?\d+(?:\.\d+)?)\s*(?:-|–|to)\s*([-+]?\d+(?:\.\d+)?)\s*$/i,
  );
  if (referenceBounds && ['creatinine', 'bilirubin'].includes(measurement.key)) {
    const low = Number(referenceBounds[1]);
    const high = Number(referenceBounds[2]);
    if (value < low || value > high) {
      return {
        urgency: 'Clinician review',
        threshold: `report reference ${measurement.reference_range}`,
        reason: 'The result is outside the reference range printed on this report; interpret it with the patient’s context.',
      };
    }
  }
  const rules: Record<string, { threshold: string; attention: string; urgent?: string; emergency?: string }> = {
    hr: { threshold: '>100 bpm', attention: 'Heart rate is above a common adult screening threshold.' },
    spo2: { threshold: '<94%', attention: 'Oxygen saturation is below a common screening threshold.', emergency: '<90% can require emergency assessment.' },
    temp: { threshold: '≥38°C or <36°C', attention: 'Temperature is outside a commonly used adult screening range.', emergency: '<35°C needs urgent assessment.' },
    sbp: { threshold: '≤100 mmHg (screening flag)', attention: 'Low systolic pressure can be concerning in possible infection.', emergency: '≤90 mmHg needs emergency assessment.' },
    map: { threshold: '<65 mmHg', attention: 'Mean arterial pressure is below a commonly used perfusion warning threshold.', urgent: 'Below 65 mmHg warrants urgent clinical assessment.' },
    dbp: { threshold: '<60 mmHg', attention: 'Diastolic pressure is low; interpret with the full blood pressure and patient context.' },
    resp_rate: { threshold: '≥22 breaths/min (screening flag)', attention: 'An elevated respiratory rate can signal physiological stress.', urgent: '≥22 breaths/min warrants prompt assessment.', emergency: '≥30 breaths/min with illness needs emergency assessment.' },
    lactate: { threshold: '≥2 mmol/L', attention: 'Elevated lactate may indicate physiological stress and needs clinician interpretation.', urgent: '≥2 mmol/L warrants prompt assessment.', emergency: '≥4 mmol/L needs urgent emergency assessment.' },
    wbc: { threshold: '>12 or <4 ×10³/µL', attention: 'White-cell count is outside a common adult screening range; infection is not established by this result alone.' },
    platelets: { threshold: '<150 ×10³/µL', attention: 'Platelet count is below a common adult reference threshold.', urgent: '<50 ×10³/µL warrants urgent clinician assessment.' },
  };
  const rule = rules[measurement.key];
  if (!rule) return null;
  let attention = false;
  let urgent = false;
  let emergency = false;
  switch (measurement.key) {
    case 'hr': attention = value > 100; break;
    case 'spo2': attention = value < 94; emergency = value < 90; break;
    case 'temp': attention = value >= 38 || value < 36; emergency = value < 35; break;
    case 'sbp': attention = value <= 100; emergency = value <= 90; break;
    case 'map': attention = value < 65; urgent = attention; break;
    case 'dbp': attention = value < 60; break;
    case 'resp_rate': attention = value >= 22; urgent = attention; emergency = value >= 30; break;
    case 'lactate': attention = value >= 2; urgent = attention; emergency = value >= 4; break;
    case 'wbc': attention = value > 12 || value < 4; break;
    case 'platelets': attention = value < 150; urgent = value < 50; break;
    default: break;
  }
  if (!attention) return null;
  return {
    urgency: emergency ? 'Emergency assessment' : urgent ? 'Urgent assessment' : 'Clinician review',
    threshold: rule.threshold,
    reason: emergency || urgent
      ? rule.emergency || rule.urgent || rule.attention
      : rule.attention,
  };
};

const asVisitDate = (report: MedicalReport) => report.visit_date
  ? new Date(report.visit_date)
  : null;

const reportDateOrder = (left: MedicalReport, right: MedicalReport) =>
  (asVisitDate(right)?.getTime() ?? 0) - (asVisitDate(left)?.getTime() ?? 0);

const symptomOptions = [
  ['fever_or_shivering', 'Fever or shivering'],
  ['confusion_or_disorientation', 'New confusion or disorientation'],
  ['shortness_of_breath', 'Shortness of breath'],
  ['unresponsive_or_hard_to_wake', 'Unresponsive or difficult to wake'],
  ['blue_or_gray_lips', 'Blue or gray lips or skin'],
  ['clammy_or_sweaty_skin', 'Clammy or sweaty skin'],
  ['severe_pain_or_discomfort', 'Severe pain or discomfort'],
  ['fast_heart_rate', 'Fast heart rate'],
  ['weak_or_irregular_pulse', 'Weak or irregular pulse'],
  ['reduced_urine_output', 'Reduced urine output'],
  ['cold_or_pale_skin', 'Cold or pale skin'],
  ['new_extreme_weakness', 'New extreme weakness'],
  ['other', 'Other symptoms (describe below)'],
] as const;

export const MedicalReportPanel: React.FC<MedicalReportPanelProps> = ({
  patientId,
  readOnly = false,
  canManageAccess = false,
  liveRefresh = false,
  section = 'all',
  patient = null,
}) => {
  const [reports, setReports] = useState<MedicalReport[]>([]);
  const [symptomAssessments, setSymptomAssessments] = useState<SymptomAssessment[]>([]);
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([]);
  const [symptomOnsetDays, setSymptomOnsetDays] = useState('');
  const [otherSymptomText, setOtherSymptomText] = useState('');
  const [selectedReportId, setSelectedReportId] = useState('');
  const [firstVisitReportId, setFirstVisitReportId] = useState('');
  const [secondVisitReportId, setSecondVisitReportId] = useState('');
  const [comparisonAnalyzed, setComparisonAnalyzed] = useState(false);
  const [comparisonModelError, setComparisonModelError] = useState('');
  const [trendKey, setTrendKey] = useState('');
  const [drafts, setDrafts] = useState<Record<string, MeasurementDraft>>({});
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [savingReview, setSavingReview] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [downloadingId, setDownloadingId] = useState('');
  const [invitation, setInvitation] = useState<{ token: string; expires_at: string } | null>(null);
  const [creatingInvitation, setCreatingInvitation] = useState(false);
  const [savingSymptoms, setSavingSymptoms] = useState(false);
  const [downloadingAnalysis, setDownloadingAnalysis] = useState(false);
  const [error, setError] = useState('');

  const loadReports = async () => {
    setLoading(true);
    setError('');
    try {
      const loaded = await fetchMedicalReports(patientId);
      const sortedReports = loaded.slice().sort(reportDateOrder);
      const datedReports = sortedReports.filter((report) => asVisitDate(report));
      setReports(sortedReports);
      setSelectedReportId((current) =>
        loaded.some((report) => report.id === current) ? current : sortedReports[0]?.id || '',
      );
      setFirstVisitReportId((current) =>
        loaded.some((report) => report.id === current) ? current : datedReports[datedReports.length - 1]?.id || '',
      );
      setSecondVisitReportId((current) =>
        loaded.some((report) => report.id === current && report.id !== firstVisitReportId)
          ? current
          : datedReports.length > 1 && datedReports[0].id !== firstVisitReportId
            ? datedReports[0].id
            : '',
      );
      setComparisonAnalyzed(false);
      const latestPositiveReport = !readOnly
        ? sortedReports.find((report) =>
          report.analysis?.eligible && report.analysis.predicted_label === 1,
        )
        : undefined;
      if (latestPositiveReport) {
        try {
          const reconciledReport = await analyzeMedicalReport(latestPositiveReport.id);
          assertValidModelAnalysis(reconciledReport);
          setReports((current) => current.map((report) =>
            report.id === reconciledReport.id ? reconciledReport : report,
          ));
          window.dispatchEvent(new CustomEvent('sepsis-report-analyzed', { detail: { patientId } }));
        } catch (alertError) {
          setError(alertError instanceof Error
            ? `Unable to refresh the clinician alert for this positive model classification: ${alertError.message}`
            : 'Unable to refresh the clinician alert for this positive model classification.');
        }
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load uploaded reports.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setInvitation(null);
    loadReports();
    fetchSymptomAssessments(patientId)
      .then(setSymptomAssessments)
      .catch((loadError: unknown) => {
        setError(loadError instanceof Error ? loadError.message : 'Unable to load symptom assessments.');
      });
  }, [patientId]);

  useEffect(() => {
    if (!liveRefresh) return;
    let active = true;
    const refreshSharedRecords = async () => {
      try {
        const [loadedReports, loadedAssessments] = await Promise.all([
          fetchMedicalReports(patientId),
          fetchSymptomAssessments(patientId),
        ]);
        if (!active) return;
        setReports(loadedReports.slice().sort(reportDateOrder));
        setSymptomAssessments(loadedAssessments);
      } catch (refreshError) {
        if (active) {
          console.error('Unable to refresh shared patient reports and symptoms:', refreshError);
          setError(refreshError instanceof Error
            ? refreshError.message
            : 'Unable to refresh shared patient reports and symptoms.');
        }
      }
    };
    const intervalId = window.setInterval(refreshSharedRecords, 10_000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [liveRefresh, patientId]);

  const selectedReport = reports.find((report) => report.id === selectedReportId) || null;
  const firstVisitReport = reports.find((report) => report.id === firstVisitReportId) || null;
  const secondVisitReport = reports.find((report) => report.id === secondVisitReportId) || null;
  const currentComparison = selectedReport;
  const currentVisitDate = selectedReport ? asVisitDate(selectedReport) : null;
  const previousComparison = currentVisitDate
    ? reports
      .filter((report) => report.id !== selectedReport?.id && asVisitDate(report)?.getTime()! < currentVisitDate.getTime())
      .sort(reportDateOrder)[0]
    : null;
  const comparisonReports = section === 'comparison'
    ? firstVisitReport && secondVisitReport && firstVisitReport.id !== secondVisitReport.id
      ? [secondVisitReport, firstVisitReport]
      : []
    : currentComparison && previousComparison && currentComparison.id !== previousComparison.id
      ? [currentComparison, previousComparison]
      : [];
  const trendFeatureKeys = new Set([
    'hr', 'sbp', 'dbp', 'map', 'resp_rate', 'spo2', 'temp',
    'lactate', 'wbc', 'platelets', 'creatinine',
  ]);
  const trendOptions = Array.from(new Map(
    reports.flatMap((report) => report.extracted_data.measurements
      .filter((measurement) => trendFeatureKeys.has(measurement.key) && measurement.normalized_value != null && measurement.unit)
      .map((measurement) => [measurement.key, { key: measurement.key, label: measurement.label, unit: measurement.unit! }] as const)),
  ).values());
  const selectedTrend = trendOptions.find((option) => option.key === trendKey) || trendOptions[0];
  const trendData = selectedTrend
    ? reports.filter((report) => report.visit_date).slice().sort(
      (left, right) => (asVisitDate(left)?.getTime() ?? 0) - (asVisitDate(right)?.getTime() ?? 0),
    ).flatMap((report) => {
      const measurements = report.extracted_data.measurements.filter(
        (measurement) => measurement.key === selectedTrend.key && measurement.unit === selectedTrend.unit,
      );
      if (measurements.length !== 1 || measurements[0].normalized_value == null) return [];
      return [{
        date: new Date(report.visit_date!).toLocaleDateString(),
        value: measurements[0].normalized_value,
      }];
    })
    : [];
  const comparisonRows = useMemo(() => {
    if (comparisonReports.length < 2) return [];
    const [current, previous] = comparisonReports;
    const clinicalKeys: Array<[string, string]> = [
      ['hr', 'Heart rate'],
      ['spo2', 'Oxygen saturation'],
      ['temp', 'Temperature'],
      ['sbp', 'Systolic blood pressure'],
      ['dbp', 'Diastolic blood pressure'],
      ['map', 'Mean arterial pressure'],
      ['resp_rate', 'Respiratory rate'],
      ['wbc', 'White blood cell count'],
      ['lactate', 'Lactate'],
      ['platelets', 'Platelets'],
      ['creatinine', 'Creatinine'],
      ['bilirubin', 'Total bilirubin'],
    ];
    return clinicalKeys.map(([key, label]) => {
      const currentMatches = current.extracted_data.measurements.filter((item) => item.key === key);
      const previousMatches = previous.extracted_data.measurements.filter((item) => item.key === key);
      const currentMeasurement = currentMatches.length === 1 ? currentMatches[0] : undefined;
      const previousMeasurement = previousMatches.length === 1 ? previousMatches[0] : undefined;
      const sameUnits = currentMeasurement && previousMeasurement
        && currentMeasurement.unit && currentMeasurement.unit === previousMeasurement.unit
        && currentMeasurement.normalized_value != null && previousMeasurement.normalized_value != null;
      const currentValue = sameUnits ? measurementValue(currentMeasurement) : null;
      const previousValue = sameUnits ? measurementValue(previousMeasurement) : null;
      const change = currentValue != null && previousValue != null ? currentValue - previousValue : null;
      return {
        key,
        label,
        unit: currentMeasurement?.unit || previousMeasurement?.unit || '',
        measurement: currentMeasurement || previousMeasurement,
        previousMeasurement,
        currentMeasurement,
        currentValue,
        previousValue,
        change,
        previousConfirmed: previousMeasurement?.reviewed_value != null,
        currentConfirmed: currentMeasurement?.reviewed_value != null,
        percent: previousValue == null || previousValue === 0 || change == null
          ? null
          : (change / Math.abs(previousValue)) * 100,
      };
    });
  }, [comparisonReports]);
  const comparisonAssessment = useMemo(() => {
    const comparable = comparisonRows.filter((row) =>
      row.previousValue != null && row.currentValue != null
      && row.previousConfirmed && row.currentConfirmed
      && row.previousMeasurement && row.currentMeasurement,
    );
    if (comparable.length === 0) {
      return 'Comparison summary unavailable: both dated reports need clinician-confirmed measurements with matching supported units.';
    }
    const previouslyFlagged = comparable.filter((row) => warningRule(row.previousMeasurement!)).length;
    const currentlyFlagged = comparable.filter((row) => warningRule(row.currentMeasurement!)).length;
    if (currentlyFlagged < previouslyFlagged) {
      return `Fewer configured screening flags are present in the current report (${currentlyFlagged}) than the previous report (${previouslyFlagged}). This is a measurement comparison, not proof of clinical improvement.`;
    }
    if (currentlyFlagged > previouslyFlagged) {
      return `More configured screening flags are present in the current report (${currentlyFlagged}) than the previous report (${previouslyFlagged}); prompt clinician review is appropriate.`;
    }
    return `The same number of configured screening flags is present in both reports (${currentlyFlagged}). Review the individual measurement changes with the treating clinician.`;
  }, [comparisonRows]);
  const firstVisitDate = firstVisitReport ? asVisitDate(firstVisitReport) : null;
  const secondVisitDate = secondVisitReport ? asVisitDate(secondVisitReport) : null;
  const comparisonIsChronological = Boolean(
    firstVisitDate && secondVisitDate && firstVisitDate.getTime() < secondVisitDate.getTime(),
  );
  const confirmedComparableRows = comparisonRows.filter((row) =>
    row.previousValue != null && row.currentValue != null
    && row.previousConfirmed && row.currentConfirmed,
  );
  const canAnalyzeComparison = comparisonIsChronological && confirmedComparableRows.length > 0;
  const comparisonSection = (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2">
        {([
          { slot: 'first' as const, label: 'First visit', report: firstVisitReport, reportId: firstVisitReportId, setReportId: setFirstVisitReportId },
          { slot: 'second' as const, label: 'Second visit', report: secondVisitReport, reportId: secondVisitReportId, setReportId: setSecondVisitReportId },
        ]).map(({ slot, label, report, reportId, setReportId }) => (
          <div key={slot} className="space-y-3 rounded-xl border border-clinical-border/30 bg-black/20 p-4">
            <h4 className="text-sm font-bold text-white">{label}</h4>
            <label className="flex flex-col gap-1 text-xs text-clinical-muted">
              Choose an uploaded report
              <select
                aria-label={`Choose ${label.toLowerCase()} report`}
                value={reportId}
                onChange={(event) => {
                  setReportId(event.target.value);
                  setComparisonAnalyzed(false);
                  setComparisonModelError('');
                }}
                className="w-full rounded-lg border border-clinical-border/40 bg-black/30 px-3 py-2 text-white"
              >
                <option value="">Select a report</option>
                {reports.filter((item) => asVisitDate(item)).map((item) => (
                  <option
                    key={item.id}
                    value={item.id}
                    disabled={slot === 'first' ? item.id === secondVisitReportId : item.id === firstVisitReportId}
                  >
                    {new Date(item.visit_date!).toLocaleString()} · {item.original_filename}
                  </option>
                ))}
              </select>
            </label>
            {!readOnly && (
              <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-clinical-teal/50 px-3 py-2 text-xs font-semibold text-clinical-teal">
                <Upload className="h-4 w-4" />
                {uploading ? 'Uploading report…' : `Upload ${label.toLowerCase()} report`}
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.csv,application/pdf,image/jpeg,image/png,text/csv"
                  className="sr-only"
                  disabled={uploading}
                  onChange={(event) => handleUpload(event, slot)}
                />
              </label>
            )}
            {report && (
              <>
                <p className="text-xs text-clinical-muted">
                  {report.original_filename}
                  {report.visit_date ? ` · ${new Date(report.visit_date).toLocaleString()}` : ' · Visit date missing'}
                </p>
                {!readOnly && (
                  <details className="rounded-lg border border-white/10 p-3">
                    <summary className="cursor-pointer text-xs font-semibold text-white">
                      Review {label.toLowerCase()} measurements ({report.extracted_data.measurements.length})
                    </summary>
                    <div className="mt-3 space-y-2">
                      {report.extracted_data.measurements.map((measurement) => (
                        <div key={measurement.id} className="grid grid-cols-[minmax(7rem,1fr)_5rem_6rem] items-center gap-2 text-xs">
                          <span className="text-white">{measurement.label}</span>
                          <input
                            aria-label={`${label} reviewed ${measurement.label}`}
                            type="number"
                            step="any"
                            value={drafts[measurement.id]?.value ?? String(displayValue(measurement) ?? '')}
                            onChange={(event) => setDrafts((current) => ({
                              ...current,
                              [measurement.id]: {
                                value: event.target.value,
                                unit: current[measurement.id]?.unit ?? measurement.unit ?? measurement.original_unit ?? '',
                              },
                            }))}
                            className="w-full rounded-md border border-clinical-border/40 bg-black/30 px-2 py-1 text-white"
                          />
                          <input
                            aria-label={`${label} reviewed unit for ${measurement.label}`}
                            type="text"
                            value={drafts[measurement.id]?.unit ?? measurement.unit ?? measurement.original_unit ?? ''}
                            onChange={(event) => setDrafts((current) => ({
                              ...current,
                              [measurement.id]: {
                                value: current[measurement.id]?.value ?? String(displayValue(measurement) ?? ''),
                                unit: event.target.value,
                              },
                            }))}
                            className="w-full rounded-md border border-clinical-border/40 bg-black/30 px-2 py-1 text-white"
                          />
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => handleSaveReview(report)}
                        disabled={savingReview || report.extracted_data.measurements.length === 0}
                        className="rounded-lg border border-clinical-teal/50 px-3 py-2 text-xs font-semibold text-clinical-teal disabled:opacity-50"
                      >
                        {savingReview ? 'Saving review…' : `Confirm ${label.toLowerCase()} values`}
                      </button>
                    </div>
                  </details>
                )}
                <p className="text-xs text-clinical-muted">
                  {report.extracted_data.measurements.filter((item) => item.reviewed_value != null).length}
                  /{report.extracted_data.measurements.length} measurements confirmed
                </p>
              </>
            )}
          </div>
        ))}
      </div>
      {firstVisitReport && secondVisitReport && firstVisitDate && secondVisitDate
        && firstVisitDate.getTime() >= secondVisitDate.getTime() && (
          <p role="alert" className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 text-sm text-amber-100">
            Choose an earlier dated report as First visit and a later dated report as Second visit.
          </p>
        )}
      {!readOnly && (
        <button
          type="button"
          onClick={() => handleAnalyzeComparison()}
          disabled={!canAnalyzeComparison || analyzing}
          className="rounded-lg bg-clinical-teal px-4 py-2.5 text-xs font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {analyzing ? 'Analyzing comparison…' : 'Analyze visits'}
        </button>
      )}
      {comparisonAnalyzed && canAnalyzeComparison ? (
        <section className="space-y-3 rounded-xl border border-clinical-border/30 bg-black/20 p-4">
          {validModelProbability(firstVisitReport) != null && validModelProbability(secondVisitReport) != null ? (
            <div className="rounded-lg border border-clinical-teal/30 bg-clinical-teal/5 p-3">
              <h4 className="text-sm font-bold text-white">Change in model estimate</h4>
              <p className="mt-1 text-sm text-clinical-teal">
                {(() => {
                  const firstProbability = validModelProbability(firstVisitReport)!;
                  const secondProbability = validModelProbability(secondVisitReport)!;
                  const difference = (secondProbability - firstProbability) * 100;
                  if (Math.abs(difference) < 0.05) {
                    return `The model estimate is unchanged at ${(firstProbability * 100).toFixed(1)}% between visits.`;
                  }
                  const direction = difference > 0 ? 'increased' : 'decreased';
                  return `The model estimate ${direction} by ${Math.abs(difference).toFixed(1)} percentage points, from ${(firstProbability * 100).toFixed(1)}% at the first visit to ${(secondProbability * 100).toFixed(1)}% at the second visit.`;
                })()}
              </p>
              <p className="mt-1 text-[10px] text-clinical-muted">
                Research-model benchmark estimates only; this change is not a calibrated measure of the patient’s sepsis risk or proof of clinical improvement or worsening.
              </p>
            </div>
          ) : (
            <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-3">
              <h4 className="text-sm font-bold text-white">Model estimate change unavailable</h4>
              <p className="mt-1 text-xs text-amber-100">
                A valid model estimate was not returned for both visits. Review each report’s clinician-confirmed inputs and model analysis before comparing estimates.
                {comparisonModelError ? ` ${comparisonModelError}` : ''}
                {firstVisitReport?.analysis?.message ? ` First visit: ${firstVisitReport.analysis.message}` : ''}
                {secondVisitReport?.analysis?.message ? ` Second visit: ${secondVisitReport.analysis.message}` : ''}
              </p>
            </div>
          )}
          <h4 className="text-base font-bold text-white">Visit comparison result</h4>
          <p className="text-xs text-clinical-muted">
            First visit: {firstVisitDate!.toLocaleString()} · Second visit: {secondVisitDate!.toLocaleString()}
          </p>
          <p className={`rounded-lg border p-3 text-sm ${
            comparisonAssessment.startsWith('More configured')
              ? 'border-amber-500/30 bg-amber-950/20 text-amber-100'
              : 'border-clinical-border/30 bg-black/20 text-white'
          }`}>
            {comparisonAssessment}
          </p>
          <div className="overflow-x-auto rounded-lg border border-clinical-border/30">
            <table className="w-full min-w-[36rem] text-left text-xs">
              <thead className="bg-black/30 text-[10px] uppercase text-clinical-muted">
                <tr>
                  <th className="p-2.5">Measurement</th>
                  <th className="p-2.5">First visit</th>
                  <th className="p-2.5">Second visit</th>
                  <th className="p-2.5">Difference</th>
                  <th className="p-2.5">Screening flags</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-clinical-border/20">
                {comparisonRows.map((row) => {
                  const previousFlag = row.previousMeasurement ? warningRule(row.previousMeasurement) : null;
                  const currentFlag = row.currentMeasurement ? warningRule(row.currentMeasurement) : null;
                  const reviewComplete = row.previousConfirmed && row.currentConfirmed;
                  return (
                    <tr key={row.key}>
                      <td className="p-2.5 text-white">{row.label}</td>
                      <td className="p-2.5 text-clinical-muted">
                        {row.previousValue == null ? 'Not comparable' : `${row.previousValue} ${row.unit}`}
                      </td>
                      <td className="p-2.5 text-clinical-muted">
                        {row.currentValue == null ? 'Not comparable' : `${row.currentValue} ${row.unit}`}
                      </td>
                      <td className="p-2.5 text-white">
                        {row.change == null ? '—' : `${row.change > 0 ? '+' : ''}${row.change.toFixed(2)} ${row.unit}`}
                      </td>
                      <td className="p-2.5 text-clinical-muted">
                        {!reviewComplete ? 'Clinician confirmation needed'
                          : previousFlag && !currentFlag ? 'Flag no longer present'
                            : !previousFlag && currentFlag ? 'New flag'
                              : currentFlag ? 'Flag present in both' : 'No configured flag in either'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {comparisonReports.every((report) => report.analysis?.eligible
            && typeof report.analysis.probability === 'number') && (
            <p className="text-xs text-clinical-muted">
              Research-model benchmark outputs: {((comparisonReports[1].analysis!.probability!) * 100).toFixed(1)}% at the first visit and {((comparisonReports[0].analysis!.probability!) * 100).toFixed(1)}% at the second. These are not calibrated clinical risks and do not alone establish improvement or worsening.
            </p>
          )}
        </section>
      ) : (
        <p className="text-sm text-clinical-muted">
          Upload or select two reports with visit dates, review and confirm the measurements in both, then analyze the comparison.
        </p>
      )}
    </div>
  );

  const measurements = selectedReport?.extracted_data.measurements || [];
  const reportSymptoms = selectedReport?.extracted_data.symptoms || [];
  const clinicalSignals = measurements.flatMap((measurement) => {
    const rule = warningRule(measurement);
    return rule ? [{ measurement, ...rule }] : [];
  });
  const latestSymptoms = symptomAssessments[0] || null;
  const reportEmergencySymptoms = reportSymptoms
    .filter((symptom) => /\b(unresponsive|difficult to wake|blue or gray lips|blue lips|gray lips|severe shortness of breath|not breathing)\b/i.test(symptom.text))
    .map((symptom) => symptom.text);
  const documentedEmergencySymptoms = reportEmergencySymptoms;
  const emergencySignals = clinicalSignals.filter((signal) => signal.urgency === 'Emergency assessment');
  const urgentSignals = clinicalSignals.filter((signal) => signal.urgency === 'Urgent assessment');
  const attentionSignals = clinicalSignals.filter((signal) => signal.urgency === 'Clinician review');
  const unclassifiedMeasurements = measurements.filter((measurement) => measurement.key !== 'age' && !warningRule(measurement));
  const modelUnits = Object.fromEntries(MODEL_FEATURES.map(({ key, unit }) => [key, unit]));
  const measurementsByFeature = new Map(
    MODEL_FEATURE_KEYS.map((key) => [key, measurements.filter((measurement) => measurement.key === key)]),
  );
  const supportedInputs = new Set(MODEL_FEATURE_KEYS.filter((key) => {
    const candidates = measurementsByFeature.get(key) || [];
    if (!candidates.length) return key === 'age' && patient != null && Number.isFinite(patient.age) && patient.age >= 1 && patient.age <= 125;
    return candidates.every((measurement) =>
      measurement.normalized_value != null && measurement.unit === modelUnits[key],
    );
  }));
  const patientAgeIsModelInput = !measurementsByFeature.get('age')?.length
    && patient != null
    && Number.isFinite(patient.age)
    && patient.age >= 1
    && patient.age <= 125;
  const missingMeasurements = MODEL_FEATURES
    .filter(({ key }) => !supportedInputs.has(key))
    .map(({ key }) => key);
  const unconfirmedMeasurements = measurements.filter((measurement) =>
    MODEL_FEATURE_KEYS.includes(measurement.key as (typeof MODEL_FEATURE_KEYS)[number])
    && measurement.normalized_value != null
    && measurement.unit === modelUnits[measurement.key]
    && measurement.reviewed_value == null,
  );
  const confirmedInputKeys = new Set(MODEL_FEATURES
    .filter(({ key }) => {
      if (key === 'age' && patientAgeIsModelInput) return true;
      const candidates = measurementsByFeature.get(key) || [];
      return candidates.length > 0 && candidates.every((measurement) =>
        measurement.normalized_value != null
        && measurement.unit === modelUnits[key]
        && measurement.reviewed_value != null,
      );
    })
    .map(({ key }) => key));
  const emergencyAttention = emergencySignals.length > 0 || documentedEmergencySymptoms.length > 0;
  const urgentAttention = urgentSignals.length > 0;
  const recommendedAttention = emergencyAttention
    ? {
      level: 'Emergency assessment required',
      reason: 'One or more documented findings meet an emergency warning threshold. A low model output must not delay emergency assessment.',
      service: 'Emergency department / emergency medicine or the treating acute-care team',
    }
    : urgentAttention
      ? {
        level: 'Urgent medical assessment required',
        reason: 'One or more documented findings meet a prompt-assessment screening threshold.',
        service: 'Treating clinician / acute-care or internal medicine team',
      }
      : clinicalSignals.length > 0 || (section === 'symptoms' && (latestSymptoms?.symptoms.length || 0) > 0)
        ? {
          level: 'Prompt clinician review',
          reason: 'Documented symptoms or findings need interpretation in the patient’s clinical context.',
          service: 'Treating clinician / primary or internal medicine team',
        }
        : {
          level: 'No rule-based urgency flag identified',
          reason: 'No configured warning criterion was identified in the available data. This does not rule out serious illness.',
          service: 'Treating clinician if there is ongoing concern',
        };
  const specialistGuidance = [
    ...(emergencyAttention ? [{
      role: 'Emergency Medicine / Acute Care',
      reason: 'Emergency warning signs are documented; assess immediately rather than waiting for an outpatient referral.',
    }] : []),
    ...(urgentAttention && !emergencyAttention ? [{
      role: 'Acute Care / Internal Medicine',
      reason: 'Prompt review is suggested by the documented vital-sign or laboratory screening flags.',
    }] : []),
    ...(measurements.some((measurement) => ['wbc', 'lactate'].includes(measurement.key) && warningRule(measurement))
      ? [{
        role: 'Infectious Disease (if the treating team confirms complex or severe infection)',
        reason: 'Consider specialist input only if supported by examination and the full clinical picture.',
      }]
      : []),
    ...(measurements.some((measurement) => measurement.key === 'creatinine' && warningRule(measurement))
      ? [{
        role: 'Nephrology (if kidney dysfunction is confirmed)',
        reason: 'The reported creatinine should be interpreted against baseline, reference range, and clinical context.',
      }]
      : []),
  ];
  const seriousFindings = [...emergencySignals, ...urgentSignals];
  const otherAbnormalFindings = attentionSignals;
  const flaggedMeasurementKeys = new Set(
    [...seriousFindings, ...otherAbnormalFindings].map(({ measurement }) => measurement.key),
  );
  const recommendedTests = [
    ...(flaggedMeasurementKeys.has('wbc') || flaggedMeasurementKeys.has('platelets')
      ? [{
        name: 'Complete blood count (CBC)',
        why: 'The report contains a flagged white-cell or platelet result.',
        helps: 'Reviews white blood cells, platelets, and other blood components.',
      }]
      : []),
    ...(flaggedMeasurementKeys.has('lactate')
      ? [{
        name: 'Repeat serum lactate',
        why: 'The reported lactate meets a configured screening flag.',
        helps: 'Checks whether the lactate level is changing; clinicians interpret it with the full clinical picture.',
      }]
      : []),
    ...(flaggedMeasurementKeys.has('wbc') || flaggedMeasurementKeys.has('lactate') || flaggedMeasurementKeys.has('temp')
      ? [{
        name: 'Blood cultures',
        why: 'The report contains infection-related screening flags.',
        helps: 'May help identify organisms in the bloodstream when infection is suspected.',
      }]
      : []),
    ...(flaggedMeasurementKeys.has('creatinine')
      ? [{
        name: 'Kidney function tests',
        why: 'Creatinine is outside the reference range provided in the report.',
        helps: 'Assesses kidney function alongside prior results and the patient’s clinical context.',
      }]
      : []),
    ...(flaggedMeasurementKeys.has('bilirubin')
      ? [{
        name: 'Liver function tests',
        why: 'Bilirubin is outside the reference range provided in the report.',
        helps: 'Checks bilirubin and other measures of liver function.',
      }]
      : []),
    ...(flaggedMeasurementKeys.has('wbc') || flaggedMeasurementKeys.has('lactate') || flaggedMeasurementKeys.has('temp')
      ? [{
        name: 'CRP or procalcitonin',
        why: 'Infection-related screening findings are present.',
        helps: 'May help assess inflammation or infection when appropriate to the clinical context.',
      }]
      : []),
    ...(flaggedMeasurementKeys.has('spo2') || flaggedMeasurementKeys.has('resp_rate')
      ? [{
        name: 'Respiratory assessment; chest X-ray if clinically indicated',
        why: 'The report contains an oxygen saturation or respiratory-rate screening flag.',
        helps: 'Evaluates breathing and may help identify a lung or respiratory cause.',
      }]
      : []),
  ];
  const suggestedDoctors = [
    ...(emergencyAttention
      ? [{
        name: 'Emergency Medicine / Emergency Department',
      }]
      : urgentAttention
        ? [{
          name: 'Acute Care / Internal Medicine',
        }]
        : []),
    ...(seriousFindings.length >= 2
      ? [{
        name: 'Critical Care / Intensivist',
      }]
      : []),
    ...(flaggedMeasurementKeys.has('wbc') || flaggedMeasurementKeys.has('lactate')
      ? [{
        name: 'Infectious Disease',
      }]
      : []),
    ...(flaggedMeasurementKeys.has('creatinine')
      ? [{
        name: 'Nephrology',
      }]
      : []),
    ...(measurements.some((measurement) =>
      measurement.key === 'spo2' && warningRule(measurement),
    ) || reportSymptoms.some(({ text }) => /\b(shortness of breath|difficulty breathing|breathing difficulty|cough|chest pain)\b/i.test(text))
      ? [{ name: 'Pulmonology / Respiratory Medicine' }]
      : []),
    ...(reportSymptoms.some(({ text }) =>
      /\b(pregnan(?:t|cy)|postpartum|vaginal bleeding|pelvic pain|labor|labour)\b/i.test(text),
    )
      ? [{ name: 'Obstetrics & Gynecology' }]
      : []),
    ...(reportSymptoms.some(({ text }) =>
      /\b(seizure|convulsion|new confusion|disorientation|focal weakness|one-sided weakness|severe headache|loss of consciousness)\b/i.test(text),
    )
      ? [{ name: 'Neurology' }]
      : []),
    ...(reportSymptoms.some(({ text }) =>
      /\b(painful urination|burning urination|urinary|flank pain|blood in urine)\b/i.test(text),
    )
      ? [{ name: 'Urology' }]
      : []),
  ];

  const handleUpload = async (
    event: React.ChangeEvent<HTMLInputElement>,
    visitSlot?: 'first' | 'second',
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const created = await uploadMedicalReport(patientId, file);
      setReports((current) => [created, ...current].sort(reportDateOrder));
      setSelectedReportId(created.id);
      if (visitSlot === 'first') setFirstVisitReportId(created.id);
      if (visitSlot === 'second') setSecondVisitReportId(created.id);
      if (visitSlot) {
        setComparisonAnalyzed(false);
        setComparisonModelError('');
      }
      setDrafts({});
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Report upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveReview = async (report: MedicalReport | null = selectedReport) => {
    if (!report) return;
    const corrections: Record<string, { value: number; unit: string }> = {};
    for (const measurement of report.extracted_data.measurements) {
      const draft = drafts[measurement.id];
      if (!draft && measurement.normalized_value == null) continue;
      const value = Number(draft?.value ?? measurement.normalized_value);
      const unit = draft?.unit ?? measurement.unit;
      if (!Number.isFinite(value) || !unit?.trim()) {
        setError(`Enter a valid value and unit for ${measurement.label}.`);
        return;
      }
      corrections[measurement.id] = { value, unit: unit.trim() };
    }
    if (Object.keys(corrections).length === 0) {
      setError('No supported measurement can be confirmed. Review the extracted values and units first.');
      return;
    }
    setSavingReview(true);
    setError('');
    try {
      const updated = await correctMedicalReportMeasurements(report.id, corrections);
      assertReviewPersisted(updated, corrections);
      setReports((current) => current.map((report) => report.id === updated.id ? updated : report));
      setComparisonAnalyzed(false);
      setComparisonModelError('');
      setDrafts({});
      setError('');
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : 'Unable to save reviewed values.');
    } finally {
      setSavingReview(false);
    }
  };

  const handleAnalyzeComparison = async () => {
    if (!firstVisitReport || !secondVisitReport) {
      setError('Upload or select both visit reports before comparing them.');
      return;
    }
    if (!comparisonIsChronological) {
      setError('Select reports with reliable visit dates in chronological order.');
      return;
    }
    if (confirmedComparableRows.length === 0) {
      setError('Confirm at least one matching supported measurement from both reports before comparing visits.');
      return;
    }
    setAnalyzing(true);
    setError('');
    setComparisonModelError('');
    const updatedReports = new Map<string, MedicalReport>([
      [firstVisitReport.id, firstVisitReport],
      [secondVisitReport.id, secondVisitReport],
    ]);
    const modelErrors: string[] = [];
    for (const [label, report] of [
      ['First visit', firstVisitReport],
      ['Second visit', secondVisitReport],
    ] as const) {
      if (validModelProbability(report) != null) continue;
      try {
        const analyzed = await analyzeMedicalReport(report.id);
        assertValidModelAnalysis(analyzed);
        updatedReports.set(report.id, analyzed);
      } catch (analysisError) {
        modelErrors.push(
          `${label}: ${analysisError instanceof Error ? analysisError.message : 'model analysis failed.'}`,
        );
      }
    }
    setReports((current) => current.map((report) => updatedReports.get(report.id) || report));
    setComparisonModelError(modelErrors.join(' '));
    setComparisonAnalyzed(true);
    setAnalyzing(false);
  };

  const handleAnalyze = async () => {
    if (!selectedReport) return;
    setAnalyzing(true);
    setError('');
    try {
      const analyzed = await analyzeMedicalReport(selectedReport.id);
      assertValidModelAnalysis(analyzed);
      setReports((current) => current.map((report) => report.id === analyzed.id ? analyzed : report));
      window.dispatchEvent(new CustomEvent('sepsis-report-analyzed', { detail: { patientId } }));
    } catch (analysisError) {
      setError(analysisError instanceof Error ? analysisError.message : 'Report analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleConfirmAndAnalyze = async () => {
    if (!selectedReport) return;
    if (missingMeasurements.length > 0) {
      setError(`Cannot analyze yet. Missing or unsupported measurements: ${missingMeasurements.map((key) => key.toUpperCase()).join(', ')}.`);
      return;
    }

    const confirmations: Record<string, { value: number; unit: string }> = {};
    for (const measurement of selectedReport.extracted_data.measurements) {
      if (measurement.normalized_value == null || !measurement.unit) continue;
      const draft = drafts[measurement.id];
      const value = Number(draft?.value ?? measurement.normalized_value);
      const unit = (draft?.unit ?? measurement.unit).trim();
      if (!Number.isFinite(value) || !unit) {
        setError(`Check the value and unit entered for ${measurement.label}.`);
        return;
      }
      confirmations[measurement.id] = { value, unit };
    }
    if (!Object.keys(confirmations).length) {
      setError('No supported extracted measurements are available to confirm.');
      return;
    }

    setSavingReview(true);
    setAnalyzing(true);
    setError('');
    try {
      const reviewed = await correctMedicalReportMeasurements(selectedReport.id, confirmations);
      assertReviewPersisted(reviewed, confirmations);
      setReports((current) => current.map((report) => report.id === reviewed.id ? reviewed : report));
      setDrafts({});
      setSavingReview(false);

      const analyzed = await analyzeMedicalReport(reviewed.id);
      assertValidModelAnalysis(analyzed);
      setReports((current) => current.map((report) => report.id === analyzed.id ? analyzed : report));
      window.dispatchEvent(new CustomEvent('sepsis-report-analyzed', { detail: { patientId } }));
    } catch (analysisError) {
      setError(analysisError instanceof Error ? analysisError.message : 'Unable to confirm and analyze the report.');
    } finally {
      setSavingReview(false);
      setAnalyzing(false);
    }
  };

  const handleDownload = async (report: MedicalReport) => {
    setDownloadingId(report.id);
    setError('');
    try {
      await downloadMedicalReport(report);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : 'Report download failed.');
    } finally {
      setDownloadingId('');
    }
  };

  const handleCreateInvitation = async () => {
    setCreatingInvitation(true);
    setError('');
    try {
      setInvitation(await createPatientInvitation(patientId));
    } catch (invitationError) {
      setError(invitationError instanceof Error ? invitationError.message : 'Unable to create a patient invitation.');
    } finally {
      setCreatingInvitation(false);
    }
  };

  const handleCopyInvitation = async () => {
    if (!invitation) return;
    try {
      await navigator.clipboard.writeText(invitation.token);
    } catch {
      setError('Clipboard access is unavailable. Select and copy the invitation token manually.');
    }
  };

  const handleCopySignupLink = async () => {
    if (!invitation) return;
    const signupUrl = new URL(window.location.href);
    signupUrl.searchParams.set('patientInvitation', invitation.token);
    try {
      await navigator.clipboard.writeText(signupUrl.toString());
    } catch {
      setError('Clipboard access is unavailable. Copy the invitation token and share it with the patient.');
    }
  };

  const handleSaveSymptoms = async (event: React.FormEvent) => {
    event.preventDefault();
    const symptoms = otherSymptomText.trim()
      ? Array.from(new Set([...selectedSymptoms, 'other']))
      : selectedSymptoms;
    if (symptoms.length === 0) {
      setError('Select at least one symptom or describe another symptom.');
      return;
    }
    if (selectedSymptoms.includes('other') && !otherSymptomText.trim()) {
      setError('Describe the other symptom you selected.');
      return;
    }
    setSavingSymptoms(true);
    setError('');
    try {
      const saved = await createSymptomAssessment(patientId, {
        symptoms,
        onset: symptomOnsetDays ? `${symptomOnsetDays} day(s) ago` : '',
        clinical_context: otherSymptomText.trim()
          ? `Other symptom described: ${otherSymptomText.trim()}`
          : '',
        medication_context: '',
      });
      setSymptomAssessments((current) => [saved, ...current]);
      setSelectedSymptoms([]);
      setSymptomOnsetDays('');
      setOtherSymptomText('');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save symptom assessment.');
    } finally {
      setSavingSymptoms(false);
    }
  };

  const handleDownloadAnalysis = async () => {
    if (!selectedReport) {
      setError('Upload or select a clinical report before generating the analysis summary.');
      return;
    }
    setDownloadingAnalysis(true);
    setError('');
    try {
      const pdf = new jsPDF();
      const pageWidth = pdf.internal.pageSize.getWidth();
      const margin = 16;
      const maxWidth = pageWidth - margin * 2;
      let y = 18;
      const write = (text: string, size = 10, gap = 6) => {
        pdf.setFontSize(size);
        const lines = pdf.splitTextToSize(text, maxWidth) as string[];
        const height = lines.length * (size * 0.45);
        if (y + height > pdf.internal.pageSize.getHeight() - margin) {
          pdf.addPage();
          y = 18;
        }
        pdf.text(lines, margin, y);
        y += height + gap;
      };
      write('SEPSIS ANALYSIS REPORT', 18, 8);
      write(`Patient: ${patient?.name || 'Not provided'} · ${patient?.patient_code || patientId}`);
      write(`Source report: ${selectedReport.original_filename}`);
      write(`Visit date/time: ${selectedReport.visit_date ? new Date(selectedReport.visit_date).toLocaleString() : 'Not extracted'}`);
      write('SEPSIS RISK', 14, 3);
      if (selectedReport.analysis?.eligible) {
        write(
          typeof selectedReport.analysis.probability === 'number'
            ? `${(selectedReport.analysis.probability * 100).toFixed(1)}%`
            : 'Sepsis risk estimate unavailable',
          26,
          4,
        );
        write(`The existing ${selectedReport.analysis.model_name || 'PhysioNet'} model estimates this probability for its research benchmark label from clinician-confirmed report measurements. It is not a clinically validated or calibrated probability of sepsis. Model version: ${selectedReport.analysis.model_version || 'not available'}.`);
      } else {
        write('Sepsis risk estimate unavailable', 16, 3);
        write(selectedReport.analysis?.message || 'No prediction has been generated. Confirm the extracted measurements and select Analyze report.');
        if (missingMeasurements.length) write(`Missing or unsupported measurements: ${missingMeasurements.map((key) => key.toUpperCase()).join(', ')}.`);
        if (unconfirmedMeasurements.length) write(`Awaiting clinician confirmation: ${unconfirmedMeasurements.map((item) => item.label).join(', ')}.`);
        if (selectedReport.analysis?.unsuitable_inputs?.length) write(`Needs review: ${selectedReport.analysis.unsuitable_inputs.join('; ')}.`);
      }
      write('CLINICAL FINDINGS', 14, 3);
      write('Serious warning signs', 11, 2);
      if (seriousFindings.length) {
        seriousFindings.forEach(({ measurement, reason }) => write(`${measurement.label}: ${measurementValue(measurement)} ${measurement.unit}. ${reason}`));
      } else {
        write('No serious screening flags were identified in the extracted measurements. This does not rule out serious illness.');
      }
      write('Other abnormal findings', 11, 2);
      if (otherAbnormalFindings.length) {
        otherAbnormalFindings.forEach(({ measurement, reason }) => write(`${measurement.label}: ${measurementValue(measurement)} ${measurement.unit}. ${reason}`));
      } else {
        write('No other configured measurement flags were identified.');
      }
      write('RECOMMENDED MEDICAL TESTS', 14, 3);
      if (recommendedTests.length) {
        recommendedTests.forEach((test) => write(`${test.name}: ${test.why} ${test.helps}`));
      } else {
        write('No additional tests suggested from configured report flags. The treating doctor decides which tests are necessary.');
      }
      write('SUGGESTED DOCTOR / SPECIALIST', 14, 3);
      if (suggestedDoctors.length) {
        suggestedDoctors.forEach((doctor) => write(doctor.name));
      } else {
        write('No specialist identified from the documented report findings; consult the treating clinician.');
      }
      write('OVERALL REPORT SUMMARY', 14, 3);
      write(emergencyAttention
        ? 'Immediate emergency assessment is recommended based on serious report warning signs.'
        : urgentAttention
          ? 'Prompt clinical assessment is recommended based on report findings.'
          : 'Review the extracted measurements with the treating clinician; no emergency-level configured flag was identified.');
      write(`Important findings: ${[...seriousFindings, ...otherAbnormalFindings].map(({ measurement }) => `${measurement.label} ${measurementValue(measurement)} ${measurement.unit}`).join('; ') || 'No configured abnormal flags identified'}.`);
      write(`Tests: ${recommendedTests.map((test) => test.name).join(', ') || 'Treating doctor to determine if needed'}.`);
      write(`Clinical team: ${suggestedDoctors.map((doctor) => doctor.name).join(', ') || 'Treating clinician'}.`);
      write('Research model estimate only; not clinically validated or calibrated and not a diagnosis. Clinical warning signs take priority; a low estimate does not rule out sepsis.', 9, 2);
      pdf.save(`sepsis-analysis-report-${selectedReport.id.slice(0, 8)}.pdf`);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : 'Unable to generate the analysis PDF.');
    } finally {
      setDownloadingAnalysis(false);
    }
  };

  if (section === 'comparison') {
    return (
      <section className="mx-auto w-full max-w-5xl space-y-4 rounded-2xl border border-clinical-border/40 bg-[#0D121D] p-4 sm:p-6">
        <header className="border-b border-clinical-border/30 pb-4">
          <div>
            <h3 className="text-lg font-bold text-white">Compare Reports</h3>
            <p className="mt-1 text-xs text-clinical-muted">
              Upload a report for each visit. Review both sets of extracted values, then compare the confirmed measurements and their screening flags.
            </p>
          </div>
        </header>
        {loading ? (
          <p role="status" className="text-sm text-clinical-muted">Loading this patient’s reports…</p>
        ) : (
          comparisonSection
        )}
        {error && <p role="alert" className="rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-200">{error}</p>}
      </section>
    );
  }

  if (section !== 'symptoms') {
    const showWarning = (finding: (typeof seriousFindings)[number]) =>
      `${finding.measurement.label}: ${measurementValue(finding.measurement)} ${finding.measurement.unit}. ${finding.reason}`;
    const riskExplanation = selectedReport?.analysis?.eligible
      ? `The existing PhysioNet model estimates the benchmark outcome from clinician-confirmed report measurements. This research estimate is not clinically validated or calibrated and is not the patient's confirmed probability of sepsis.`
      : selectedReport
        ? selectedReport.analysis?.message || 'No model estimate is shown until required values are present, supported, and clinician-confirmed. Clinical warning signs should be assessed independently of the model.'
        : 'Upload a patient report to extract measurements for review and analysis.';
    const reportSummary = emergencyAttention
      ? 'Immediate emergency assessment is recommended based on serious warning signs in the uploaded measurements.'
      : urgentAttention
        ? 'Prompt clinical assessment is recommended based on the uploaded measurements.'
        : seriousFindings.length || otherAbnormalFindings.length
          ? 'Review the flagged report measurements with the treating clinician.'
          : 'No configured abnormal measurement flags were identified; this does not rule out serious illness.';

    return (
      <section className="mx-auto w-full max-w-5xl space-y-5 rounded-2xl border border-clinical-border/40 bg-[#0D121D] p-4 sm:p-6">
        <header className="flex flex-col gap-3 border-b border-clinical-border/30 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-lg font-bold text-white">Sepsis Analysis Report</h3>
            <p className="mt-1 text-xs text-clinical-muted">
              {selectedReport ? selectedReport.original_filename : 'Upload a patient report for clinician-reviewed analysis.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {!readOnly && (
              <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-clinical-teal px-4 py-2.5 text-xs font-bold text-slate-950">
                {uploading ? <Activity className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {uploading ? 'Uploading…' : 'Upload report'}
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.csv,application/pdf,image/jpeg,image/png,text/csv"
                  className="sr-only"
                  disabled={uploading}
                  onChange={handleUpload}
                />
              </label>
            )}
            {selectedReport && !readOnly && !selectedReport.analysis?.eligible && (
              <button
                type="button"
                onClick={missingMeasurements.length === 0 && unconfirmedMeasurements.length > 0
                  ? handleConfirmAndAnalyze
                  : handleAnalyze}
                disabled={analyzing || Boolean(Object.keys(drafts).length)}
                className="inline-flex items-center gap-2 rounded-lg bg-clinical-teal px-4 py-2.5 text-xs font-bold text-slate-950 disabled:opacity-50"
              >
                {(analyzing || savingReview) && <Activity className="h-4 w-4 animate-spin" />}
                {analyzing
                  ? savingReview ? 'Confirming values…' : 'Analyzing…'
                  : missingMeasurements.length === 0 && unconfirmedMeasurements.length > 0
                    ? 'Confirm values & analyze'
                    : 'Analyze report'}
              </button>
            )}
          </div>
        </header>

        {error && <p role="alert" className="rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-200">{error}</p>}

        <section className={`rounded-2xl border p-5 sm:p-7 ${
          emergencyAttention ? 'border-red-500/50 bg-red-950/20' : 'border-clinical-teal/30 bg-black/20'
        }`}>
          <h4 className="text-xs font-bold uppercase tracking-[0.16em] text-clinical-muted">Sepsis Risk</h4>
          {selectedReport?.analysis?.eligible ? (
            <>
              <p className="mt-2 text-5xl font-black tracking-tight text-white sm:text-6xl">
                {typeof selectedReport.analysis.probability === 'number'
                  && Number.isFinite(selectedReport.analysis.probability)
                  && selectedReport.analysis.probability >= 0
                  && selectedReport.analysis.probability <= 1
                  ? `${(selectedReport.analysis.probability * 100).toFixed(1)}%`
                  : 'Unavailable'}
              </p>
              <p className="mt-3 text-sm text-white">
                Model output for the PhysioNet benchmark label. It is not a diagnosis or a clinically calibrated patient-specific sepsis risk.
              </p>
              <p className="mt-1 text-xs text-clinical-muted">
                {selectedReport.analysis.model_name || 'PhysioNet model'} · {selectedReport.analysis.model_version || 'Version unavailable'} · Analysis complete
              </p>
              {typeof selectedReport.analysis.probability !== 'number'
                || !Number.isFinite(selectedReport.analysis.probability)
                || selectedReport.analysis.probability < 0
                || selectedReport.analysis.probability > 1 ? (
                  <p className="mt-2 text-sm text-amber-100">
                    The analysis response did not contain a valid model probability; no percentage is displayed.
                  </p>
                ) : null}
            </>
          ) : (
            <>
              <p className="mt-3 text-2xl font-bold text-amber-100">Sepsis risk estimate unavailable</p>
              <p className="mt-2 max-w-3xl text-sm text-clinical-muted">{riskExplanation}</p>
              {selectedReport && (
                <p className="mt-2 text-xs text-clinical-muted">
                  Model inputs available: {supportedInputs.size}/{MODEL_FEATURE_KEYS.length}.
                  {patientAgeIsModelInput ? ' Age is supplied from the patient record.' : ''}
                  {selectedReport.analysis?.model_age_source === 'clinician_confirmed_report' ? ' Age is from the clinician-confirmed report.' : ''}
                </p>
              )}
              {selectedReport && missingMeasurements.length > 0 && (
                <p className="mt-2 text-sm text-amber-100">
                  Missing or unsupported: {missingMeasurements.map((key) => MODEL_FEATURES.find((feature) => feature.key === key)?.label || key).join(', ')}.
                </p>
              )}
              {selectedReport && unconfirmedMeasurements.length > 0 && (
                <p className="mt-1 text-sm text-amber-100">
                  Clinician confirmation is required for {unconfirmedMeasurements.length} extracted measurement(s): {unconfirmedMeasurements.map((item) => item.label).join(', ')}.
                  {' '}Model inputs confirmed or supplied from the patient record: {confirmedInputKeys.size}/{MODEL_FEATURE_KEYS.length}.
                  {!missingMeasurements.length && !readOnly
                    ? ' Select “Confirm values & analyze” above to confirm the displayed values and run the model.'
                    : ''}
                </p>
              )}
              {selectedReport && unconfirmedMeasurements.length === 0 && !missingMeasurements.length && (
                <p className="mt-1 text-xs text-clinical-muted">
                  {confirmedInputKeys.size}/{MODEL_FEATURE_KEYS.length} model inputs are confirmed or supplied from the patient record.
                </p>
              )}
              {selectedReport?.analysis?.unsuitable_inputs?.length ? (
                <ul className="mt-2 list-inside list-disc text-xs text-amber-100">
                  {selectedReport.analysis.unsuitable_inputs.map((item) => <li key={item}>{item}</li>)}
                </ul>
              ) : null}
            </>
          )}
          {selectedReport && !selectedReport.analysis?.eligible && selectedReport.extraction_warnings.length > 0 && (
            <ul className="mt-3 space-y-1 text-xs text-amber-100">
              {selectedReport.extraction_warnings.map((warning) => <li key={warning}>{warning}</li>)}
            </ul>
          )}
          {selectedReport && !readOnly && !selectedReport.prediction_id && (
            <details className="mt-4 rounded-lg border border-white/10 bg-black/20 p-3">
              <summary className="cursor-pointer text-xs font-semibold text-white">
                Review extracted measurements ({selectedReport.extracted_data.measurements.length})
              </summary>
              {selectedReport.extracted_data.measurements.length > 0 ? (
                <div className="mt-3 space-y-2">
                  {selectedReport.extracted_data.measurements.map((measurement) => (
                    <div key={measurement.id} className="grid gap-2 border-b border-white/10 pb-2 text-xs sm:grid-cols-[minmax(8rem,1fr)_auto_auto] sm:items-center">
                      <span className="text-white">{measurement.label}</span>
                      <span className="text-clinical-muted">
                        Extracted: {measurement.original_value} {measurement.original_unit || '(unit not stated)'}
                        {measurement.normalized_value != null && measurement.unit
                          ? ` · normalized ${measurement.normalized_value} ${measurement.unit}`
                          : ' · unsupported unit'}
                      </span>
                      <div className="flex gap-2">
                        <input
                          aria-label={`Reviewed ${measurement.label}`}
                          type="number"
                          step="any"
                          value={drafts[measurement.id]?.value ?? String(displayValue(measurement) ?? '')}
                          onChange={(event) => setDrafts((current) => ({
                            ...current,
                            [measurement.id]: {
                              value: event.target.value,
                              unit: current[measurement.id]?.unit ?? measurement.unit ?? measurement.original_unit ?? '',
                            },
                          }))}
                          className="w-24 rounded-md border border-clinical-border/40 bg-black/30 px-2 py-1 text-white"
                        />
                        <input
                          aria-label={`Reviewed unit for ${measurement.label}`}
                          type="text"
                          value={drafts[measurement.id]?.unit ?? measurement.unit ?? measurement.original_unit ?? ''}
                          onChange={(event) => setDrafts((current) => ({
                            ...current,
                            [measurement.id]: {
                              value: current[measurement.id]?.value ?? String(displayValue(measurement) ?? ''),
                              unit: event.target.value,
                            },
                          }))}
                          className="w-28 rounded-md border border-clinical-border/40 bg-black/30 px-2 py-1 text-white"
                        />
                      </div>
                      <span className="text-[10px] text-clinical-muted sm:col-span-3">
                        {Math.round(measurement.confidence * 100)}% extraction confidence · {measurement.source}
                      </span>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => handleSaveReview()}
                    disabled={savingReview || selectedReport.extracted_data.measurements.length === 0}
                    className="rounded-lg border border-clinical-teal/50 px-3 py-2 text-xs font-semibold text-clinical-teal disabled:opacity-50"
                  >
                    {savingReview ? 'Saving review…' : 'Confirm extracted values'}
                  </button>
                </div>
              ) : (
                <p className="mt-3 text-xs text-amber-100">No supported measurements were extracted. No prediction will be generated.</p>
              )}
            </details>
          )}
        </section>

        <section className="space-y-3">
          <h4 className="text-base font-bold text-white">Clinical Findings</h4>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-red-500/35 bg-red-950/10 p-4">
              <h5 className="text-sm font-semibold text-red-200">Serious Warning Signs</h5>
              {seriousFindings.length ? (
                <ul className="mt-2 space-y-2 text-sm text-white">
                  {seriousFindings.map((finding) => <li key={finding.measurement.id}>{showWarning(finding)}</li>)}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-clinical-muted">No serious configured screening flags were found in extracted measurements. This does not rule out serious illness.</p>
              )}
              {reportSymptoms.length > 0 && (
                <p className="mt-2 text-xs text-red-100">
                  Report-documented symptoms: {reportSymptoms.map((symptom) => symptom.text).join('; ')}
                </p>
              )}
            </div>
            <div className="rounded-xl border border-amber-500/35 bg-amber-950/10 p-4">
              <h5 className="text-sm font-semibold text-amber-100">Other Abnormal Findings</h5>
              {otherAbnormalFindings.length ? (
                <ul className="mt-2 space-y-2 text-sm text-white">
                  {otherAbnormalFindings.map((finding) => <li key={finding.measurement.id}>{showWarning(finding)}</li>)}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-clinical-muted">No other configured abnormal measurement flags were identified.</p>
              )}
              {(selectedReport?.extracted_data.other_findings || []).length > 0 && (
                <ul className="mt-3 space-y-1 border-t border-white/10 pt-2 text-xs text-clinical-muted">
                  {selectedReport?.extracted_data.other_findings?.map((finding, index) => (
                    <li key={`${finding.source}-${finding.name}-${index}`}>
                      Report result for clinician review: {finding.name} {finding.value} {finding.unit || ''}
                      {finding.reference_range ? ` · report range ${finding.reference_range}` : ''}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>

        <section className="space-y-2">
          <h4 className="text-base font-bold text-white">Recommended Medical Tests</h4>
          {recommendedTests.length ? (
            <ul className="space-y-2 text-sm text-clinical-muted">
              {recommendedTests.map((test) => (
                <li key={test.name}>
                  <strong className="text-white">{test.name}:</strong> {test.why} {test.helps}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-clinical-muted">No additional tests suggested from configured report flags.</p>
          )}
          <p className="text-xs text-clinical-muted">These are considerations only; the treating doctor decides which tests are necessary.</p>
        </section>

        <section className="space-y-2">
          <h4 className="text-base font-bold text-white">Suggested Doctor / Specialist</h4>
          {suggestedDoctors.length ? (
            <ul className="list-inside list-disc space-y-1 text-sm text-white">
              {suggestedDoctors.map((doctor) => (
                <li
                  key={doctor.name}
                  className={emergencyAttention && doctor.name.includes('Emergency') ? 'font-semibold text-red-200' : ''}
                >
                  {doctor.name}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-clinical-muted">No specialist identified from the documented report findings; consult the treating clinician.</p>
          )}
          <p className="text-xs text-clinical-muted">
            Suggestions use only the uploaded report’s documented symptoms and flagged measurements. The treating clinician decides referrals.
            {emergencyAttention ? ' Seek immediate emergency assessment; do not wait for an outpatient specialist.' : ''}
          </p>
        </section>

        <section className="rounded-xl border border-clinical-border/30 bg-black/20 p-4">
          <h4 className="text-base font-bold text-white">Overall Report Summary</h4>
          <p className={`mt-2 text-sm font-semibold ${emergencyAttention ? 'text-red-200' : urgentAttention ? 'text-amber-100' : 'text-white'}`}>
            {reportSummary}
          </p>
          <p className="mt-2 text-sm text-clinical-muted">
            Key findings: {[...seriousFindings, ...otherAbnormalFindings]
              .map(({ measurement }) => `${measurement.label} ${measurementValue(measurement)} ${measurement.unit}`)
              .join('; ') || 'No configured abnormal flags identified'}.
          </p>
          <p className="mt-1 text-sm text-clinical-muted">
            Recommended tests: {recommendedTests.map((test) => test.name).join(', ') || 'as determined by the treating doctor'}.
            {' '}Clinical team: {suggestedDoctors.map((doctor) => doctor.name).join(', ') || 'treating clinician'}.
          </p>
        </section>

        <footer className="flex flex-col gap-2 border-t border-clinical-border/30 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-3xl text-xs text-clinical-muted">
            Research model estimate only; not clinically validated or calibrated. A low model estimate does not override serious warning signs or rule out sepsis.
          </p>
          {selectedReport && (
            <button
              type="button"
              onClick={handleDownloadAnalysis}
              disabled={downloadingAnalysis}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-clinical-teal/50 px-4 py-2.5 text-xs font-semibold text-clinical-teal disabled:opacity-50"
            >
              {downloadingAnalysis ? <Activity className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              {downloadingAnalysis ? 'Preparing PDF…' : 'Download Analysis PDF'}
            </button>
          )}
        </footer>
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-5xl space-y-4 rounded-2xl border border-clinical-border/40 bg-[#0D121D] p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-white">
            {section === 'symptoms'
              ? <ClipboardList className="h-4 w-4 text-clinical-teal" />
              : <FileText className="h-4 w-4 text-clinical-teal" />}
            {section === 'symptoms' ? 'Symptom Analysis' : 'Clinical Reports & Visit Review'}
          </h3>
          <p className="mt-1 text-xs text-clinical-muted">
            {section === 'symptoms'
              ? 'Enter symptoms and duration to view clear next-step guidance.'
              : readOnly
              ? 'View reports shared with your linked patient account.'
              : 'Upload PDF, scanned PDF, JPG, PNG, or CSV reports (maximum 20 MB).'}
          </p>
        </div>
        {section !== 'symptoms' && (
          <div className="flex flex-wrap gap-2">
          {canManageAccess && (
            <button
              type="button"
              onClick={handleCreateInvitation}
              disabled={creatingInvitation}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-clinical-teal/50 px-4 py-2.5 text-xs font-bold text-clinical-teal disabled:opacity-50"
            >
              {creatingInvitation && <Activity className="h-4 w-4 animate-spin" />}
              Invite patient to portal
            </button>
          )}
          {!readOnly && (
            <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-clinical-teal to-clinical-cyan px-4 py-2.5 text-xs font-bold text-slate-950">
              {uploading ? <Activity className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {uploading ? 'Uploading…' : 'Upload report'}
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.csv,application/pdf,image/jpeg,image/png,text/csv"
                className="sr-only"
                disabled={uploading}
                onChange={handleUpload}
              />
            </label>
          )}
          {!readOnly && selectedReport && !selectedReport.analysis?.eligible && (
            <button
              type="button"
              onClick={handleAnalyze}
              disabled={analyzing || Boolean(Object.keys(drafts).length)}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-clinical-teal/60 bg-clinical-teal/10 px-4 py-2.5 text-xs font-bold text-clinical-teal disabled:cursor-not-allowed disabled:opacity-50"
            >
              {analyzing && <Activity className="h-4 w-4 animate-spin" />}
              {analyzing ? 'Analyzing report…' : 'Analyze report'}
            </button>
          )}
          </div>
        )}
      </div>

      {section !== 'symptoms' && !readOnly && (
        <p className="rounded-lg border border-clinical-teal/20 bg-clinical-teal/5 p-3 text-xs text-clinical-muted">
          {selectedReport
            ? <>Selected report: <strong className="text-white">{selectedReport.original_filename}</strong>. Review the extracted values below, confirm the clinician review, then select <strong className="text-clinical-teal">Analyze report</strong>. Unsupported or missing required values will be reported instead of generating a prediction.</>
            : 'Upload a report to extract and review its clinical measurements. The Analyze report action will appear here after upload.'}
        </p>
      )}

      {section !== 'symptoms' && invitation && (
        <div className="space-y-2 rounded-xl border border-clinical-teal/30 bg-clinical-teal/5 p-3">
          <p className="text-xs text-white">One-time patient signup token — expires {new Date(invitation.expires_at).toLocaleString()}.</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded-lg bg-black/30 p-2 text-[10px] text-clinical-teal">{invitation.token}</code>
            <button
              type="button"
              onClick={handleCopyInvitation}
              className="inline-flex items-center gap-1 rounded-lg border border-clinical-border/40 px-2.5 py-2 text-xs text-white"
            >
              <Copy className="h-3.5 w-3.5" /> Copy token
            </button>
            <button
              type="button"
              onClick={handleCopySignupLink}
              className="inline-flex items-center gap-1 rounded-lg border border-clinical-border/40 px-2.5 py-2 text-xs text-white"
            >
              <Copy className="h-3.5 w-3.5" /> Copy signup link
            </button>
          </div>
          <p className="text-[10px] text-clinical-muted">
            Share the link securely; the patient can create their account with it. Generating a new invitation invalidates this one.
          </p>
        </div>
      )}

      <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-100">
        {section === 'symptoms'
          ? 'Symptom guidance is a checklist, not an AI diagnosis or a way to rule out sepsis. Seek emergency help for severe or rapidly worsening symptoms.'
          : 'Research decision support only; not a diagnosis or clinically validated assessment. Do not use a low model output to rule out sepsis. Scanned reports require Tesseract OCR to be installed on the backend host.'}
      </div>

      {error && <p role="alert" className="rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-200">{error}</p>}

      {section !== 'symptoms' && selectedReport && (
        <div className="space-y-4">
          <section className="rounded-xl border border-clinical-border/30 bg-black/20 p-4">
            <h4 className="text-xs font-bold uppercase tracking-wide text-clinical-muted">Patient overview · latest selected visit</h4>
            <div className="mt-2 grid gap-2 text-xs text-white sm:grid-cols-2 lg:grid-cols-4">
              <p>Name: {patient?.name || 'Not provided'}</p>
              <p>Patient ID: {patient?.patient_code || patientId}</p>
              <p>Age: {patient?.age ? `${patient.age} years (patient record)` : 'Not available'}</p>
              <p>Department: {patient?.department || 'Not recorded'}</p>
              <p>Visit date/time: {selectedReport.visit_date ? new Date(selectedReport.visit_date).toLocaleString() : 'Not extracted'}</p>
              {measurements.find((measurement) => measurement.key === 'age') && (
                <p>
                  Report age: {measurements.find((measurement) => measurement.key === 'age')?.normalized_value ?? 'unavailable'} years
                  {selectedReport.analysis?.model_age != null
                    ? ` · model used ${selectedReport.analysis.model_age} years (${selectedReport.analysis.model_age_source === 'clinician_confirmed_report' ? 'confirmed report' : 'patient record'})`
                    : ' · clinician confirmation required before use'}
                </p>
              )}
              <p className="break-all">Report: {selectedReport.original_filename}</p>
            </div>
          </section>

          <section className={`rounded-2xl border p-5 ${
            emergencyAttention ? 'border-red-500/60 bg-red-950/30'
              : urgentAttention ? 'border-amber-500/50 bg-amber-950/20'
                : 'border-clinical-teal/30 bg-clinical-surface'
          }`}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h4 className="text-base font-bold text-white">Sepsis model assessment</h4>
                {selectedReport.analysis?.eligible ? (
                  <>
                    <p className="mt-2 text-4xl font-black text-clinical-teal">
                      {typeof selectedReport.analysis.probability === 'number'
                        && Number.isFinite(selectedReport.analysis.probability)
                        && selectedReport.analysis.probability >= 0
                        && selectedReport.analysis.probability <= 1
                        ? `${(100 * selectedReport.analysis.probability).toFixed(1)}%`
                        : 'Unavailable'}
                    </p>
                    <p className="mt-1 text-xs text-white">
                      Model-estimated probability for the dataset benchmark label; not the patient’s calibrated probability of having sepsis.
                    </p>
                    <p className="mt-2 text-xs text-clinical-muted">
                      {selectedReport.analysis.model_name || 'PhysioNet model'} · {selectedReport.analysis.model_version}
                      {' · '}Prediction: {selectedReport.analysis.prediction_created_at
                        ? new Date(selectedReport.analysis.prediction_created_at).toLocaleString()
                        : 'time not recorded'}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="mt-2 text-lg font-bold text-amber-100">No model estimate generated</p>
                    <p className="mt-1 text-xs text-clinical-muted">
                      {selectedReport.analysis?.message || 'The model has not run yet. A clinician must confirm the extracted values first; then select Analyze report.'}
                    </p>
                    {missingMeasurements.length > 0 && (
                      <p className="mt-2 text-xs text-amber-100">
                        Missing or unsupported report measurements: {missingMeasurements.map((key) => key.toUpperCase()).join(', ')}.
                      </p>
                    )}
                    {unconfirmedMeasurements.length > 0 && (
                      <p className="mt-2 text-xs text-amber-100">
                        Clinician confirmation still needed for: {unconfirmedMeasurements.map((measurement) => measurement.label).join(', ')}.
                      </p>
                    )}
                    {selectedReport.analysis?.missing_inputs?.length ? (
                      <p className="mt-1 text-xs text-amber-100">
                        Model requires: {selectedReport.analysis.missing_inputs.map((key) => key.toUpperCase()).join(', ')}.
                      </p>
                    ) : null}
                    {selectedReport.analysis?.unsuitable_inputs?.length ? (
                      <ul className="mt-1 list-inside list-disc text-xs text-amber-100">
                        {selectedReport.analysis.unsuitable_inputs.map((item) => <li key={item}>{item}</li>)}
                      </ul>
                    ) : null}
                  </>
                )}
              </div>
              <div className="rounded-xl border border-white/10 bg-black/20 p-3 text-xs text-white">
                <p className="font-semibold">Input completeness</p>
                <p className="mt-1">
                  {supportedInputs.size}/{MODEL_FEATURE_KEYS.length} required model inputs have supported values
                </p>
                <p className="mt-1">
                  {confirmedInputKeys.size}/{MODEL_FEATURE_KEYS.length} model inputs confirmed or supplied from the patient record
                </p>
                <p className="mt-1">
                  Model age: {selectedReport.analysis?.model_age != null
                    ? `${selectedReport.analysis.model_age} years (${selectedReport.analysis.model_age_source === 'clinician_confirmed_report' ? 'confirmed report' : 'patient record'})`
                    : measurements.some((item) => item.key === 'age')
                      ? 'awaiting report confirmation'
                      : patient?.age
                        ? `${patient.age} years (patient record)`
                        : 'missing'}
                </p>
                <p className="mt-1">
                  Status: {selectedReport.analysis?.eligible
                    ? 'Prediction completed'
                    : selectedReport.analysis
                      ? 'Blocked pending required inputs/review'
                      : 'Awaiting review and analysis'}
                </p>
              </div>
            </div>
            <p className="mt-3 rounded-lg border border-amber-500/20 bg-black/20 p-2.5 text-[10px] text-amber-100">
              Research benchmark only. The installed PhysioNet model is not clinically validated or calibrated for patient-specific risk. No low model output rules out sepsis; warning signs take priority. No clinical risk category is assigned.
            </p>
            {selectedReport.analysis?.eligible && selectedReport.analysis.shap?.factors?.length ? (
              <div className="mt-4 rounded-xl border border-white/10 bg-black/20 p-3">
                <h5 className="text-xs font-semibold text-white">SHAP: factors influencing the model output</h5>
                <p className="mt-1 text-[10px] text-clinical-muted">
                  Positive log-odds contributions increase the model output; negative contributions decrease it. This describes model behavior, not medical cause.
                </p>
                <div className="mt-3 space-y-2">
                  {selectedReport.analysis.shap.factors.slice(0, 8).map((factor) => {
                    const maxContribution = Math.max(
                      0.0001,
                      ...selectedReport.analysis!.shap!.factors.slice(0, 8).map((item) => Math.abs(item.contribution)),
                    );
                    const width = Math.max(2, Math.abs(factor.contribution) / maxContribution * 48);
                    return (
                      <div key={factor.factor} className="grid grid-cols-[minmax(6rem,1fr)_minmax(5rem,1fr)_5rem] items-center gap-2 text-[10px]">
                        <span className="truncate text-white">{factor.factor.replace(/_/g, ' ')}: {factor.value}{factor.unit ? ` ${factor.unit}` : ''}</span>
                        <div className="relative h-2 rounded-full bg-white/10">
                          <div
                            className={`absolute top-0 h-2 rounded-full ${factor.contribution >= 0 ? 'left-1/2 bg-rose-400' : 'right-1/2 bg-cyan-400'}`}
                            style={{ width: `${width}%` }}
                          />
                        </div>
                        <span className={factor.contribution >= 0 ? 'text-rose-200' : 'text-cyan-200'}>
                          {factor.contribution > 0 ? '+' : ''}{factor.contribution.toFixed(3)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : selectedReport.analysis?.eligible ? (
              <p className="mt-3 text-xs text-amber-100">
                No genuine SHAP explanation is available. {selectedReport.analysis.warnings?.join(' ') || 'The explainer returned no contributions.'}
              </p>
            ) : null}
            {selectedReport.analysis?.model_evaluation && (
              <p className="mt-2 text-[10px] text-clinical-muted">
                Artifact test metrics (not clinical validation): AUROC {selectedReport.analysis.model_evaluation.auroc?.toFixed(3) ?? 'not available'};
                {' '}precision {selectedReport.analysis.model_evaluation.precision?.toFixed(3) ?? 'not available'};
                {' '}Brier score {selectedReport.analysis.model_evaluation.brier_score?.toFixed(3) ?? 'not available'}.
              </p>
            )}
          </section>

          <section className="rounded-xl border border-clinical-border/30 bg-black/20 p-4">
            <h4 className="text-xs font-bold text-white">Symptoms explicitly documented in this report</h4>
            {reportSymptoms.length > 0 ? (
              <ul className="mt-2 space-y-1 text-xs text-white">
                {reportSymptoms.map((symptom) => (
                  <li key={`${symptom.source}-${symptom.text}`}>
                    {symptom.text}
                    <span className="ml-2 text-[10px] text-clinical-muted">Source: {symptom.source}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-xs text-clinical-muted">No symptoms explicitly documented in the uploaded report.</p>
            )}
          </section>

          <section className={`rounded-xl border p-4 ${
            emergencyAttention ? 'border-red-500/50 bg-red-950/20'
              : urgentAttention ? 'border-amber-500/40 bg-amber-950/10'
                : 'border-clinical-border/30 bg-black/20'
          }`}>
            <div className="flex items-start gap-2">
              {emergencyAttention || urgentAttention
                ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-clinical-teal" />}
              <div>
                <h4 className="text-sm font-bold text-white">Recommended Clinical Attention</h4>
                <p className="mt-1 text-sm font-semibold text-amber-100">{recommendedAttention.level}</p>
                <p className="mt-1 text-xs text-clinical-muted">{recommendedAttention.reason}</p>
                <p className="mt-1 text-xs text-white">Care team: {recommendedAttention.service}</p>
                <p className="mt-1 text-[10px] text-clinical-muted">This is suggested routing from recorded flags, not a diagnosis or automatic referral. Treating clinicians decide urgency.</p>
              </div>
            </div>
          </section>

          <section className="grid gap-3 lg:grid-cols-3">
            <div className="rounded-xl border border-red-500/30 bg-red-950/10 p-4">
              <h4 className="text-xs font-bold text-red-200">Serious warning signs</h4>
              {emergencySignals.length || documentedEmergencySymptoms.length ? (
                <ul className="mt-2 space-y-2 text-xs text-white">
                  {emergencySignals.map(({ measurement, threshold, reason }) => (
                    <li key={measurement.id}>
                      {measurement.label}: {measurementValue(measurement)} {measurement.unit}
                      {' · '}flag {threshold}. {reason}
                    </li>
                  ))}
                  {reportEmergencySymptoms.map((symptom) => (
                    <li key={symptom}>Emergency warning symptom explicitly documented in report: {symptom}</li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-xs text-clinical-muted">No configured emergency threshold flag in the available documented data. This does not rule out an emergency.</p>}
            </div>
            <div className="rounded-xl border border-amber-500/30 bg-amber-950/10 p-4">
              <h4 className="text-xs font-bold text-amber-100">Findings requiring medical attention</h4>
              {urgentSignals.length || attentionSignals.length ? (
                <ul className="mt-2 space-y-2 text-xs text-white">
                  {[...urgentSignals, ...attentionSignals].map(({ measurement, threshold, reason, urgency }) => (
                    <li key={measurement.id}>
                      {measurement.label}: {measurementValue(measurement)} {measurement.unit}
                      {' · '}{urgency}; flag {threshold}. {reason}
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-xs text-clinical-muted">No configured attention flags identified in the available data.</p>}
            </div>
            <div className="rounded-xl border border-clinical-border/30 bg-black/20 p-4">
              <h4 className="text-xs font-bold text-white">Other recorded findings</h4>
              {unclassifiedMeasurements.length ? (
                <ul className="mt-2 space-y-1 text-xs text-clinical-muted">
                  {unclassifiedMeasurements.map((measurement) => (
                    <li key={measurement.id}>
                      {measurement.label}: {measurementValue(measurement) ?? 'Not normalized'} {measurement.unit || measurement.original_unit || ''}
                      {measurement.reference_range
                        ? ` · report reference ${measurement.reference_range}`
                        : ' · no configured interpretation/reference; not labeled normal'}
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-xs text-clinical-muted">All available measurements met a configured flag rule or lack usable normalized values.</p>}
            </div>
          </section>

          {specialistGuidance.length > 0 && (
            <section className="rounded-xl border border-clinical-border/30 bg-black/20 p-4">
              <h4 className="text-xs font-bold text-white">Suggested specialist involvement</h4>
              <ul className="mt-2 space-y-2 text-xs text-clinical-muted">
                {specialistGuidance.map((specialist) => (
                  <li key={specialist.role}><strong className="text-white">{specialist.role}:</strong> {specialist.reason}</li>
                ))}
              </ul>
              <p className="mt-2 text-[10px] text-clinical-muted">Suggested routing only; the treating physician determines referral.</p>
            </section>
          )}
        </div>
      )}

      <section className="space-y-4 rounded-xl border border-clinical-border/30 bg-black/20 p-4">
        <div className="flex items-start gap-3">
          <ClipboardList className="mt-0.5 h-5 w-5 shrink-0 text-clinical-teal" />
          <div>
            <h4 className="text-sm font-bold text-white">Symptom analysis</h4>
            <p className="mt-1 text-xs text-clinical-muted">
              Check the symptoms and how long they have been present to receive plain-language urgency guidance. This checklist does not diagnose sepsis or calculate a model score.
            </p>
          </div>
        </div>
        <form onSubmit={handleSaveSymptoms} className="space-y-3">
          <fieldset>
            <legend className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-clinical-muted">Symptoms</legend>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {symptomOptions.map(([key, label]) => (
                <label key={key} className="flex min-w-0 items-start gap-2 rounded-lg border border-clinical-border/20 bg-black/20 p-2 text-xs text-white">
                  <input
                    type="checkbox"
                    checked={selectedSymptoms.includes(key)}
                    onChange={(event) => setSelectedSymptoms((current) =>
                      event.target.checked
                        ? [...current, key]
                        : current.filter((symptom) => symptom !== key),
                    )}
                    className="mt-0.5 accent-teal-400"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="block space-y-1 text-[10px] uppercase text-clinical-muted">
            How many days ago did the symptoms start?
            <input
              type="number"
              min="0"
              max="3650"
              step="1"
              value={symptomOnsetDays}
              onChange={(event) => setSymptomOnsetDays(event.target.value)}
              placeholder="For example, 2"
              className="block w-full rounded-lg border border-clinical-border/40 bg-black/30 px-3 py-2 text-xs normal-case text-white placeholder:text-slate-500 sm:max-w-xs"
            />
          </label>
          {(selectedSymptoms.includes('other') || otherSymptomText) && (
            <label className="block space-y-1 text-[10px] uppercase text-clinical-muted">
              Describe the other symptom
              <textarea
                value={otherSymptomText}
                onChange={(event) => setOtherSymptomText(event.target.value)}
                maxLength={500}
                rows={2}
                placeholder="Type any other symptom"
                className="block w-full resize-y rounded-lg border border-clinical-border/40 bg-black/30 px-3 py-2 text-xs normal-case text-white placeholder:text-slate-500"
              />
            </label>
          )}
          <button
            type="submit"
          disabled={savingSymptoms || (selectedSymptoms.length === 0 && !otherSymptomText.trim())}
            className="inline-flex items-center gap-2 rounded-lg bg-clinical-teal px-3 py-2 text-xs font-bold text-slate-950 disabled:opacity-50"
          >
            {savingSymptoms && <Activity className="h-3.5 w-3.5 animate-spin" />}
            {savingSymptoms ? 'Checking symptoms…' : 'Check symptoms'}
          </button>
        </form>

        {symptomAssessments.length > 0 && (
          <div className="space-y-3 border-t border-clinical-border/20 pt-3">
            <h5 className="text-xs font-semibold text-white">Symptom analysis results</h5>
            {symptomAssessments.slice(0, 3).map((assessment, index) => (
              <article key={assessment.id} className="space-y-2 rounded-lg border border-clinical-border/30 bg-[#0D121D] p-3">
                <h6 className="text-xs font-semibold text-clinical-teal">
                  {index === 0 ? 'Latest analysis' : 'Previous analysis'}
                </h6>
                <p className="text-[10px] text-clinical-muted">{new Date(assessment.created_at).toLocaleString()}</p>
                <p className="text-xs text-white">{assessment.result.summary}</p>
                <p className="text-xs font-semibold text-amber-100">
                  {assessment.result.emergency_warning_signs.length > 0
                    ? 'Urgency: emergency warning signs were selected.'
                    : 'Urgency: no emergency warning signs were selected; this does not rule out a serious illness.'}
                </p>
                {assessment.result.emergency_warning_signs.length > 0 && (
                  <p role="alert" className="rounded-md border border-red-500/40 bg-red-950/30 p-2 text-xs font-semibold text-red-200">
                    Emergency warning symptoms recorded: {assessment.result.emergency_warning_signs.join(', ')}.
                  </p>
                )}
                <p className="text-xs text-amber-100">{assessment.result.consultation_recommendation}</p>
                <p className="text-xs text-clinical-muted">Care to contact: {assessment.result.recommended_service}.</p>
                {assessment.onset && <p className="text-xs text-clinical-muted">Onset: {assessment.onset}</p>}
                {assessment.clinical_context?.startsWith('Other symptom described:')
                  && <p className="whitespace-pre-wrap text-xs text-clinical-muted">{assessment.clinical_context}</p>}
                <p className="text-xs text-clinical-muted">{assessment.result.test_recommendation}</p>
                <p className="text-[10px] text-clinical-muted">
                  Guidance is based on the selected symptom checklist, not an AI diagnosis. Seek emergency help if symptoms are severe or rapidly worsening.
                </p>
              </article>
            ))}
          </div>
        )}
      </section>

      {section !== 'symptoms' && (
        <div className="space-y-4">
        {loading ? (
        <div className="flex items-center gap-2 py-4 text-xs text-clinical-muted">
          <Activity className="h-4 w-4 animate-spin text-clinical-teal" /> Loading report history…
        </div>
      ) : reports.length === 0 ? (
        <p className="rounded-xl border border-clinical-border/30 bg-clinical-surface p-4 text-xs text-clinical-muted">
          No reports have been uploaded for this patient.
        </p>
      ) : (
        <div className="space-y-4">
          {selectedReport && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleDownload(selectedReport)}
                  disabled={Boolean(downloadingId)}
                  className="inline-flex items-center gap-2 rounded-lg border border-clinical-border/40 px-3 py-2 text-xs text-white disabled:opacity-50"
                >
                  {downloadingId === selectedReport.id ? <Activity className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                  Download source
                </button>
                <button
                  type="button"
                  onClick={handleDownloadAnalysis}
                  disabled={downloadingAnalysis}
                  className="inline-flex items-center gap-2 rounded-lg border border-clinical-teal/50 px-3 py-2 text-xs text-clinical-teal disabled:opacity-50"
                >
                  {downloadingAnalysis ? <Activity className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                  Download analysis PDF
                </button>
              </div>

              <p className="rounded-lg border border-clinical-border/30 bg-black/20 p-3 text-[10px] text-clinical-muted">
                Analysis applies the existing trained PhysioNet model to review-confirmed report measurements and shows SHAP when available. It does not search for matching individual records in the training dataset, diagnose sepsis, assign a sepsis stage, or recommend medicines. Missing or unsupported inputs remain unscored.
              </p>

              {selectedReport.extraction_warnings.map((warning) => (
                <p key={warning} className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-2.5 text-xs text-amber-100">
                  {warning}
                </p>
              ))}

              {selectedReport.extracted_data.original_text && (
                <details className="rounded-xl border border-clinical-border/30 bg-black/20 p-3">
                  <summary className="cursor-pointer text-xs font-semibold text-clinical-teal">
                    Show original extracted text
                  </summary>
                  <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-words text-[10px] leading-relaxed text-clinical-muted">
                    {selectedReport.extracted_data.original_text}
                  </pre>
                </details>
              )}

              <p className="text-[10px] text-clinical-muted">
                Extracted {selectedReport.extracted_data.measurements.length} supported measurement(s)
                and {selectedReport.extracted_data.other_findings?.length || 0} other unclassified finding(s).
                {' '}Values with unsupported units or low extraction confidence must be verified before analysis.
              </p>

              {selectedReport.extracted_data.measurements.length > 0 ? (
                <div className="overflow-x-auto rounded-xl border border-clinical-border/30">
                  <table className="w-full min-w-[44rem] text-left text-xs">
                    <thead className="bg-black/30 text-[10px] uppercase text-clinical-muted">
                      <tr>
                        <th className="p-2.5">Measurement</th>
                        <th className="p-2.5">Extracted value</th>
                        <th className="p-2.5">Extraction status</th>
                        <th className="p-2.5">Date / time</th>
                        <th className="p-2.5">Review value</th>
                        <th className="p-2.5">Unit</th>
                        <th className="p-2.5">Confidence</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-clinical-border/20">
                      {selectedReport.extracted_data.measurements.map((measurement) => (
                        <tr key={measurement.id}>
                          <td className="p-2.5 text-white">{measurement.label}</td>
                          <td className="p-2.5 text-clinical-muted">
                            {measurement.original_value} {measurement.original_unit || '(unit not stated)'}
                            {measurement.normalized_value != null && measurement.normalized_value !== measurement.original_value && (
                              <span className="block text-[10px]">Normalized: {measurement.normalized_value} {measurement.unit}</span>
                            )}
                          </td>
                          <td className="p-2.5">
                            {measurement.normalized_value != null
                              ? <span className="text-emerald-300">Unit normalized</span>
                              : <span className="text-amber-200">Unit missing / unsupported</span>}
                            <span className="block text-[10px] text-clinical-muted">
                              {Math.round(measurement.confidence * 100)}% confidence · {measurement.source}
                            </span>
                          </td>
                          <td className="p-2.5 text-clinical-muted">
                            {measurement.timestamp || measurement.collection_date || 'Not found'}
                          </td>
                          <td className="p-2.5">
                            <input
                              aria-label={`Reviewed ${measurement.label}`}
                              type="number"
                              step="any"
                              value={drafts[measurement.id]?.value ?? String(displayValue(measurement))}
                              onChange={(event) => setDrafts((current) => ({
                                ...current,
                                [measurement.id]: {
                                  value: event.target.value,
                                  unit: current[measurement.id]?.unit ?? measurement.unit ?? measurement.original_unit ?? '',
                                },
                              }))}
                              disabled={readOnly || Boolean(selectedReport.prediction_id)}
                              className="w-24 rounded-md border border-clinical-border/40 bg-black/30 px-2 py-1 text-white"
                            />
                          </td>
                          <td className="p-2.5">
                            <input
                              aria-label={`Reviewed unit for ${measurement.label}`}
                              type="text"
                              value={drafts[measurement.id]?.unit ?? measurement.unit ?? measurement.original_unit ?? ''}
                              onChange={(event) => setDrafts((current) => ({
                                ...current,
                                [measurement.id]: {
                                  value: current[measurement.id]?.value ?? String(displayValue(measurement)),
                                  unit: event.target.value,
                                },
                              }))}
                              disabled={readOnly || Boolean(selectedReport.prediction_id)}
                              className="w-28 rounded-md border border-clinical-border/40 bg-black/30 px-2 py-1 text-white"
                            />
                          </td>
                          <td className="p-2.5 text-clinical-muted">
                            {Math.round(measurement.confidence * 100)}%
                            {measurement.collection_date && <span className="block text-[10px]">{measurement.collection_date}</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="rounded-lg border border-clinical-border/30 p-3 text-xs text-clinical-muted">
                  No model-supported measurements were extracted. Review the original document and warnings above.
                </p>
              )}

              {(selectedReport.extracted_data.other_findings?.length || 0) > 0 && (
                <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-950/10 p-3">
                  <h4 className="text-xs font-semibold text-amber-100">Other extracted test results — clinician review required</h4>
                  <p className="text-[10px] text-clinical-muted">These results are shown for context only. They are not interpreted or used by the sepsis model.</p>
                  <ul className="space-y-1 text-xs text-white">
                    {selectedReport.extracted_data.other_findings?.map((finding, index) => (
                      <li key={`${finding.source}-${finding.name}-${index}`}>
                        {finding.name}: {finding.value} {finding.unit || '(unit not stated)'}
                        {finding.reference_range ? ` · reference ${finding.reference_range}` : ''}
                        {finding.collection_date ? ` · ${finding.collection_date}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {!readOnly && !selectedReport.prediction_id && (
                <button
                  type="button"
                  onClick={() => handleSaveReview()}
                  disabled={savingReview}
                  className="rounded-lg border border-clinical-teal/50 px-3 py-2 text-xs font-semibold text-clinical-teal disabled:opacity-50"
                >
                  {savingReview
                    ? 'Saving clinician review…'
                    : Object.keys(drafts).length
                      ? 'Save corrected values & confirm review'
                      : 'Confirm extracted values & save review'}
                </button>
              )}

              {selectedReport.analysis && (
                <div className="space-y-3 rounded-xl border border-clinical-border/40 bg-black/20 p-4">
                  <div className="flex items-start gap-2 text-sm font-semibold text-white">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                    {selectedReport.analysis.message}
                  </div>
                  {!selectedReport.analysis.eligible ? (
                    <p className="text-xs text-clinical-muted">
                      Missing: {selectedReport.analysis.missing_inputs?.join(', ') || 'none'}.
                      {selectedReport.analysis.unsuitable_inputs?.length
                        ? ` Needs review: ${selectedReport.analysis.unsuitable_inputs.join('; ')}.`
                        : ''}
                    </p>
                  ) : (
                    <>
                      <p className="text-xs text-clinical-muted">
                        Plain-language model result: the benchmark classifier marked this input as
                        {' '}{selectedReport.analysis.predicted_label === 1 ? 'positive' : 'negative'} for its dataset label.
                        Its classifier probability is {(100 * (selectedReport.analysis.probability || 0)).toFixed(1)}%.
                        {' '}This is the installed PhysioNet-trained model applied to reviewed report measurements;
                        it does not search individual dataset records, train on this report, diagnose sepsis, or provide a clinically calibrated risk.
                        {' '}{selectedReport.analysis.model_version} · {selectedReport.analysis.prediction_horizon_hours}-hour benchmark task.
                      </p>
                      {selectedReport.analysis.shap?.factors?.length ? (
                        <div>
                          <h4 className="mb-2 text-xs font-semibold text-white">Actual SHAP contributions (log-odds)</h4>
                          <ul className="space-y-1 text-xs text-clinical-muted">
                            {selectedReport.analysis.shap.factors.slice(0, 5).map((factor) => (
                              <li key={factor.factor}>
                                {factor.factor.replace(/_/g, ' ')}: {factor.value} · contribution {factor.contribution > 0 ? '+' : ''}
                                {factor.contribution.toFixed(3)} {factor.unit || ''} ({factor.impact})
                              </li>
                            ))}
                          </ul>
                          <p className="mt-2 text-[10px] text-clinical-muted">SHAP explains model behavior, not medical causation.</p>
                        </div>
                      ) : (
                        <p className="text-xs text-clinical-muted">No genuine SHAP explanation is available for this analysis.</p>
                      )}
                    </>
                  )}
                  {selectedReport.analysis.limitations?.map((limitation) => (
                    <p key={limitation} className="text-[10px] text-amber-100">{limitation}</p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {selectedReport && (
        <section className="space-y-3 rounded-xl border border-clinical-border/30 bg-black/20 p-4">
          <div>
            <h4 className="text-sm font-bold text-white">Previous visit vs current visit</h4>
            <p className="text-[10px] text-clinical-muted">
              Reports are matched by this patient and ordered only by extracted visit dates. Changes are descriptive; a rise or fall is not automatically improvement or deterioration.
            </p>
          </div>
          {!currentVisitDate ? (
            <p className="text-xs text-amber-100">A reliable chronological comparison is unavailable because the current report has no visit date.</p>
          ) : !previousComparison ? (
            <p className="text-xs text-clinical-muted">No previous visit available with a date earlier than this report.</p>
          ) : (
            <>
              <p className="text-[10px] text-clinical-muted">
                Previous: {previousComparison.visit_date ? new Date(previousComparison.visit_date).toLocaleDateString() : 'date missing'} ·
                {' '}Current: {selectedReport.visit_date ? new Date(selectedReport.visit_date).toLocaleDateString() : 'date missing'}
              </p>
              <div className="overflow-x-auto rounded-xl border border-clinical-border/30">
                <table className="w-full min-w-[42rem] text-left text-xs">
                  <thead className="bg-black/30 text-[10px] uppercase text-clinical-muted">
                    <tr><th className="p-2.5">Measurement</th><th className="p-2.5">Previous</th><th className="p-2.5">Current</th><th className="p-2.5">Change</th><th className="p-2.5">Trend / note</th></tr>
                  </thead>
                  <tbody className="divide-y divide-clinical-border/20">
                    {comparisonRows.map((row) => {
                      const direction = row.change == null || Math.abs(row.change) < 0.0001
                        ? 'Unchanged / unavailable'
                        : row.change > 0 ? 'Increased' : 'Decreased';
                      return (
                        <tr key={row.key}>
                          <td className="p-2.5 text-white">{row.label}</td>
                          <td className="p-2.5 text-clinical-muted">{row.previousValue == null ? 'Not available' : `${row.previousValue} ${row.unit}`}</td>
                          <td className="p-2.5 text-clinical-muted">{row.currentValue == null ? 'Not available' : `${row.currentValue} ${row.unit}`}</td>
                          <td className="p-2.5 text-white">{row.change == null ? 'Not available' : `${row.change > 0 ? '+' : ''}${row.change.toFixed(2)} ${row.unit}`}</td>
                          <td className="p-2.5 text-clinical-muted">
                            {direction}
                            {row.measurement && warningRule(row.measurement)
                              ? ` · current value meets ${warningRule(row.measurement)?.threshold} screening flag`
                              : ' · no trend direction implies clinical improvement'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {comparisonReports.every((report) => report.analysis?.eligible) ? (
                <p className="text-[10px] text-clinical-muted">
                  Research-model benchmark outputs: previous {(100 * (comparisonReports[1].analysis?.probability || 0)).toFixed(1)}%;
                  {' '}current {(100 * (comparisonReports[0].analysis?.probability || 0)).toFixed(1)}%. Not a clinical change in risk.
                </p>
              ) : (
                <p className="text-[10px] text-clinical-muted">Model outputs are not compared unless both dated reports have complete, clinician-confirmed inputs and eligible analyses.</p>
              )}
            </>
          )}
        </section>
      )}

      {trendOptions.length > 0 && (
        <div className="space-y-2 rounded-xl border border-clinical-border/30 bg-black/20 p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h4 className="text-sm font-bold text-white">Uploaded measurement trend</h4>
              <p className="text-[10px] text-clinical-muted">Only normalized observations from uploaded reports are plotted.</p>
            </div>
            <select
              aria-label="Measurement trend"
              value={selectedTrend?.key || ''}
              onChange={(event) => setTrendKey(event.target.value)}
              className="rounded-lg border border-clinical-border/40 bg-black/30 px-3 py-2 text-xs text-white"
            >
              {trendOptions.map((option) => (
                <option key={option.key} value={option.key}>{option.label} ({option.unit})</option>
              ))}
            </select>
          </div>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(45, 212, 191, 0.1)" />
                <XAxis dataKey="date" stroke="#8B949E" fontSize={10} />
                <YAxis stroke="#8B949E" fontSize={10} />
                <Tooltip contentStyle={{ backgroundColor: '#0D1117', borderColor: '#2DD4BF', borderRadius: '8px', fontSize: '11px' }} />
                <Line type="monotone" dataKey="value" stroke="#2DD4BF" strokeWidth={2} dot={{ r: 3 }} connectNulls={false} name={`${selectedTrend?.label} (${selectedTrend?.unit})`} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {reports.length > 1 && (
        <details className="rounded-xl border border-clinical-border/30 bg-black/20 p-4">
          <summary className="cursor-pointer text-xs font-semibold text-clinical-teal">
            Previous reports ({reports.length - 1})
          </summary>
          <div className="mt-3 space-y-2">
            {reports.slice(1).map((report) => (
              <button
                type="button"
                key={report.id}
                onClick={() => {
                  setSelectedReportId(report.id);
                  setDrafts({});
                }}
                className={`w-full rounded-xl border p-3 text-left transition-colors ${
                  report.id === selectedReportId
                    ? 'border-clinical-teal/60 bg-clinical-teal/10'
                    : 'border-clinical-border/30 bg-black/20 hover:border-clinical-teal/40'
                }`}
              >
                <span className="block truncate text-xs font-semibold text-white">{report.original_filename}</span>
                <span className="mt-1 block text-[10px] text-clinical-muted">
                  Visit: {report.visit_date ? new Date(report.visit_date).toLocaleDateString() : 'date not extracted'}
                  {' · Uploaded '}{new Date(report.created_at).toLocaleString()} · {report.extraction_status.replace(/_/g, ' ')}
                </span>
              </button>
            ))}
          </div>
        </details>
      )}
        </div>
      )}
    </section>
  );
};
