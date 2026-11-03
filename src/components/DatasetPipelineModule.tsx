import React, { useEffect, useState } from 'react';
import { apiFetch } from '../services/api';
import { Activity, AlertTriangle, CheckCircle2, Database, RefreshCw } from 'lucide-react';

interface EvaluationMetrics {
  auroc: number | null;
  pr_auc: number | null;
  sensitivity: number | null;
  specificity: number | null;
  precision: number;
  recall: number;
  f1: number;
  accuracy: number;
  brier_score: number;
  log_loss: number;
  positive_rows: number;
  negative_rows: number;
  confusion_matrix: { tn: number; fp: number; fn: number; tp: number };
  warnings: string[];
}

interface ModelStatus {
  available: boolean;
  message: string;
  model_version?: string | null;
  model_family?: string;
  trained_at?: string;
  dataset_source?: string;
  dataset_version?: string;
  target_column?: string;
  target_definition?: string;
  prediction_horizon_hours?: number;
  prediction_task?: string;
  feature_names?: string[];
  split_strategy?: string;
  split_patient_counts?: Record<string, number>;
  metrics?: { validation?: EvaluationMetrics; test?: EvaluationMetrics };
  limitations?: string[];
  artifact_path?: string;
}

interface DatasetStatus {
  available: boolean;
  directory: string;
  file_count: number;
  message: string;
  dataset_version?: string;
  source?: string;
}

interface DatasetValidation {
  status: string;
  message: string;
  target_column: string;
  prediction_horizon_hours: number;
  target_handling: string;
  summary: {
    row_count: number;
    usable_row_count: number;
    excluded_all_feature_missing_rows: number;
    exact_duplicate_observation_rows: number;
    patient_count: number;
    file_count: number;
    label_counts: Record<string, number>;
    missing_values_by_feature: Record<string, number>;
    dataset_sha256: string;
  };
}

const metricValue = (value: number | null | undefined, percent = false) => {
  if (value == null || !Number.isFinite(value)) return 'Undefined';
  return percent ? `${(value * 100).toFixed(1)}%` : value.toFixed(3);
};

export const DatasetPipelineModule: React.FC = () => {
  const [status, setStatus] = useState<ModelStatus | null>(null);
  const [dataset, setDataset] = useState<DatasetStatus | null>(null);
  const [validation, setValidation] = useState<DatasetValidation | null>(null);
  const [uploadToken, setUploadToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [training, setTraining] = useState(false);
  const [validating, setValidating] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadStatus = async () => {
    try {
      const [modelResponse, datasetResponse] = await Promise.all([
        apiFetch('/api/model/status'),
        apiFetch('/api/admin/dataset/physionet/status'),
      ]);
      const modelPayload = await modelResponse.json();
      const datasetPayload = await datasetResponse.json();
      if (!modelResponse.ok) throw new Error(modelPayload.detail || `Model status failed (${modelResponse.status}).`);
      if (!datasetResponse.ok) throw new Error(datasetPayload.detail || `Dataset status failed (${datasetResponse.status}).`);
      setStatus(modelPayload);
      setDataset(datasetPayload);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not retrieve dataset/model status.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  const validateDataset = async () => {
    if (!uploadToken) {
      setError('Enter the configured dataset training token.');
      return;
    }
    setValidating(true);
    setError('');
    setNotice('');
    try {
      const response = await apiFetch('/api/admin/dataset/physionet/validate', {
        method: 'POST',
        headers: { 'X-Dataset-Upload-Token': uploadToken },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || `Dataset validation failed (${response.status}).`);
      setValidation(result);
      setNotice(result.message);
    } catch (err) {
      setValidation(null);
      setError(err instanceof Error ? err.message : 'Dataset validation failed.');
    } finally {
      setValidating(false);
    }
  };

  const train = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!dataset?.available) {
      setError(dataset?.message || 'The configured local dataset directory is unavailable.');
      return;
    }
    if (!uploadToken) {
      setError('Enter the configured dataset training token.');
      return;
    }
    setTraining(true);
    setError('');
    setNotice('');
    try {
      const response = await apiFetch('/api/admin/dataset/physionet/train', {
        method: 'POST',
        headers: { 'X-Dataset-Upload-Token': uploadToken },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || `Training failed (${response.status}).`);
      setNotice(result.message || 'Training and held-out evaluation completed.');
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Training failed.');
    } finally {
      setTraining(false);
    }
  };

  const renderMetrics = (name: string, metrics?: EvaluationMetrics) => (
    <div className="rounded-xl border border-slate-700 bg-black/30 p-4">
      <h3 className="mb-3 text-sm font-bold text-white">{name} patient split</h3>
      {!metrics ? (
        <p className="text-xs text-slate-400">No measured metrics are available.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
            {[
              ['AUROC', metricValue(metrics.auroc)],
              ['PR-AUC', metricValue(metrics.pr_auc)],
              ['Sensitivity / Recall', metricValue(metrics.sensitivity, true)],
              ['Specificity', metricValue(metrics.specificity, true)],
              ['Precision', metricValue(metrics.precision, true)],
              ['F1', metricValue(metrics.f1, true)],
              ['Brier score', metricValue(metrics.brier_score)],
              ['Log loss', metricValue(metrics.log_loss)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-slate-900/70 p-2">
                <span className="block text-slate-400">{label}</span>
                <strong className="mt-1 block text-white">{value}</strong>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-300">
            Confusion matrix (threshold 0.5): TN {metrics.confusion_matrix.tn}, FP {metrics.confusion_matrix.fp},
            FN {metrics.confusion_matrix.fn}, TP {metrics.confusion_matrix.tp}.
          </p>
          {metrics.warnings.map((warning) => (
            <p key={warning} className="mt-2 text-xs text-amber-200">{warning}</p>
          ))}
        </>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <section className="clay-card space-y-5 border border-cyan-500/40 p-6">
        <div className="flex items-start gap-3">
          <Database className="mt-1 h-7 w-7 text-cyan-300" />
          <div>
            <h1 className="text-2xl font-bold text-white">PhysioNet 2019 dataset and training</h1>
            <p className="mt-2 text-sm text-slate-300">
              Uses locally downloaded official patient .psv files only. This page does not upload,
              download, or substitute dataset files.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-600/60 bg-black/30 p-4 text-xs text-slate-300">
          <p className="font-bold text-white">Local dataset status</p>
          <p className="mt-2 break-all">Directory: {dataset?.directory || 'Checking backend configuration…'}</p>
          <p className="mt-2">Files found: {dataset?.file_count ?? '—'}</p>
          <p className={`mt-2 ${dataset?.available ? 'text-emerald-300' : 'text-amber-200'}`}>
            {dataset?.message || 'Checking configured dataset directory…'}
          </p>
          <p className="mt-2">
            Source: {dataset?.source || 'PhysioNet/Computing in Cardiology Challenge 2019'} ·
            version {dataset?.dataset_version || '1.0.0'} · target label <code>SepsisLabel</code>.
            The supplied hourly challenge label is used as-is; it is not shifted again.
          </p>
        </div>

        <form onSubmit={train} className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            type="password"
            autoComplete="off"
            value={uploadToken}
            onChange={(event) => setUploadToken(event.target.value)}
            placeholder="Dataset training token"
            aria-label="Dataset training token"
            className="min-h-11 flex-1 rounded-xl border border-cyan-500/30 bg-black/40 px-4 text-sm text-white placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={training || loading || !dataset?.available || !uploadToken}
            className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-cyan-300 px-5 font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {training ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Activity className="h-4 w-4" />}
            {training ? 'Training and evaluating…' : 'Train baseline model'}
          </button>
          <button
            type="button"
            onClick={() => void validateDataset()}
            disabled={validating || training || !dataset?.available || !uploadToken}
            className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-cyan-500/40 px-4 text-sm font-semibold text-cyan-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {validating ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Database className="h-4 w-4" />}
            {validating ? 'Validating files…' : 'Validate local files'}
          </button>
          <button type="button" onClick={() => void loadStatus()} className="text-xs text-cyan-200 underline">
            Refresh status
          </button>
        </form>

        {validation && (
          <div className="rounded-xl border border-slate-700 bg-slate-950/40 p-4 text-xs text-slate-300">
            <p className="font-bold text-white">Validated local dataset summary</p>
            <p className="mt-2">{validation.summary.file_count} files · {validation.summary.patient_count} patients · {validation.summary.usable_row_count}/{validation.summary.row_count} usable rows</p>
            <p className="mt-1">Excluded rows with every supported feature missing: {validation.summary.excluded_all_feature_missing_rows}</p>
            <p className="mt-1">Exact duplicate observation rows (reported, not discarded): {validation.summary.exact_duplicate_observation_rows}</p>
            <p className="mt-1">Labels: {Object.entries(validation.summary.label_counts).map(([label, count]) => `${label}: ${count}`).join(' · ')}</p>
            <p className="mt-1 break-all">Dataset SHA-256: {validation.summary.dataset_sha256}</p>
            <p className="mt-1">{validation.target_handling}</p>
            <p className="mt-1">Missing feature values: {Object.entries(validation.summary.missing_values_by_feature).map(([feature, count]) => `${feature}: ${count}`).join(' · ')}</p>
          </div>
        )}

        <p className="text-xs leading-relaxed text-amber-100/80">
          Target: official per-hour <code>SepsisLabel</code> with the challenge’s six-hour-ahead framing.
          Training uses patient-level train/validation/test splits, training-only median imputation,
          class-weighted logistic regression, and a fixed 0.5 classification threshold. This is a research
          benchmark classifier, not a diagnosis, clinical validation, or treatment recommendation.
        </p>
      </section>

      {notice && (
        <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-4 text-sm text-emerald-200">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-500/50 bg-red-950/40 p-4 text-sm text-red-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <section className="clay-card space-y-4 border border-cyan-500/30 p-6">
        <div className="flex items-center gap-2">
          {status?.available ? <CheckCircle2 className="h-5 w-5 text-emerald-300" /> : <AlertTriangle className="h-5 w-5 text-amber-200" />}
          <h2 className="text-lg font-bold text-white">Persisted model status</h2>
        </div>
        <p className="text-sm text-slate-300">{status?.message || 'Checking model artifact status…'}</p>
        {status?.available && (
          <>
            <div className="grid gap-2 text-xs text-slate-300 sm:grid-cols-2">
              <p>Version: <strong className="text-white">{status.model_version}</strong></p>
              <p>Model: <strong className="text-white">{status.model_family}</strong></p>
              <p>Trained: <strong className="text-white">{status.trained_at}</strong></p>
              <p>Prediction horizon: <strong className="text-white">{status.prediction_horizon_hours} hours</strong></p>
              <p>Target: <strong className="text-white">{status.target_column}</strong></p>
              <p>Split: <strong className="text-white">{status.split_strategy}</strong></p>
              <p className="break-all sm:col-span-2">Artifact: {status.artifact_path}</p>
              <p className="sm:col-span-2">Patients per split: {Object.entries(status.split_patient_counts || {}).map(([key, value]) => `${key} ${value}`).join(' · ')}</p>
            </div>
            {renderMetrics('Validation', status.metrics?.validation)}
            {renderMetrics('Held-out test', status.metrics?.test)}
            {status.limitations?.map((limitation) => (
              <p key={limitation} className="text-xs text-amber-100/80">{limitation}</p>
            ))}
          </>
        )}
      </section>
    </div>
  );
};
