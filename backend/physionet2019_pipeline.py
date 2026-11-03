import hashlib
import json
import os
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import joblib
import numpy as np
import pandas as pd
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    log_loss,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler


DATASET_VERSION = "1.0.0"
MODEL_FAMILY = "Logistic Regression"
MODEL_VERSION_PREFIX = "physionet2019-logistic"
TARGET_COLUMN = "SepsisLabel"
PREDICTION_HORIZON_HOURS = 6
RANDOM_SEED = 42

# This feature subset maps to fields supported by the existing clinical-entry API.
FEATURE_SOURCE_COLUMNS = {
    "hr": "HR",
    "spo2": "O2Sat",
    "temp": "Temp",
    "sbp": "SBP",
    "map": "MAP",
    "dbp": "DBP",
    "resp_rate": "Resp",
    "wbc": "WBC",
    "lactate": "Lactate",
    "platelets": "Platelets",
    "creatinine": "Creatinine",
    "bilirubin": "Bilirubin_total",
    "age": "Age",
}
FEATURE_COLUMNS = list(FEATURE_SOURCE_COLUMNS)
FEATURE_UNIT_CONVERSIONS = {
    "lactate": {
        "source_unit": "mg/dL",
        "model_unit": "mmol/L",
        "divide_by": 9.01,
    },
}


class DatasetPipelineError(ValueError):
    pass


class PhysioNet2019Dataset:
    def __init__(self, data_dir: Optional[str] = None):
        configured_path = data_dir or os.getenv(
            "PHYSIONET_2019_DATA_DIR",
            str(Path(__file__).resolve().parent / "data" / "physionet2019"),
        )
        self.data_dir = Path(configured_path).expanduser().resolve()

    def _files(self) -> List[Path]:
        if not self.data_dir.exists():
            raise DatasetPipelineError(
                f"PhysioNet 2019 dataset directory does not exist: {self.data_dir}. "
                "Download and extract the official training files locally, then set "
                "PHYSIONET_2019_DATA_DIR to that directory."
            )
        if not self.data_dir.is_dir():
            raise DatasetPipelineError(
                f"PHYSIONET_2019_DATA_DIR is not a directory: {self.data_dir}."
            )
        files = sorted(path for path in self.data_dir.rglob("*.psv") if path.is_file())
        if not files:
            raise DatasetPipelineError(
                f"No .psv patient files were found in {self.data_dir}. "
                "Extract the official PhysioNet 2019 training data and retry."
            )
        stems = [path.stem for path in files]
        if len(stems) != len(set(stems)):
            raise DatasetPipelineError(
                "Patient file names must be unique across the configured dataset directory."
            )
        return files

    @staticmethod
    def _normalise_headers(frame: pd.DataFrame, path: Path) -> pd.DataFrame:
        renamed = frame.copy()
        renamed.columns = [str(column).strip() for column in renamed.columns]
        if len(set(renamed.columns)) != len(renamed.columns):
            raise DatasetPipelineError(f"{path.name} contains duplicate column names.")
        return renamed

    def inspect(self) -> Dict[str, Any]:
        if not self.data_dir.exists():
            return {
                "available": False,
                "directory": str(self.data_dir),
                "file_count": 0,
                "message": (
                    "Dataset directory is missing. Download and extract the official "
                    "PhysioNet 2019 training files, then configure PHYSIONET_2019_DATA_DIR."
                ),
            }
        if not self.data_dir.is_dir():
            return {
                "available": False,
                "directory": str(self.data_dir),
                "file_count": 0,
                "message": "PHYSIONET_2019_DATA_DIR must point to a directory.",
            }
        files = sorted(path for path in self.data_dir.rglob("*.psv") if path.is_file())
        return {
            "available": bool(files),
            "directory": str(self.data_dir),
            "file_count": len(files),
            "message": (
                f"Found {len(files)} patient .psv files."
                if files else
                "No .psv patient files found. Extract the official training files into this directory."
            ),
            "dataset_version": DATASET_VERSION,
            "source": "PhysioNet/Computing in Cardiology Challenge 2019",
        }

    def load(self) -> Tuple[pd.DataFrame, pd.Series, pd.Series, Dict[str, Any]]:
        files = self._files()
        all_frames: List[pd.DataFrame] = []
        total_rows = 0
        excluded_empty_feature_rows = 0
        exact_duplicate_rows = 0
        missing_by_source: Dict[str, int] = {source: 0 for source in FEATURE_SOURCE_COLUMNS.values()}
        label_counts = {0: 0, 1: 0}
        file_hash = hashlib.sha256()
        expected_headers: Optional[List[str]] = None

        for path in files:
            try:
                frame = pd.read_csv(path, sep="|")
            except (UnicodeDecodeError, pd.errors.ParserError, OSError) as exc:
                raise DatasetPipelineError(f"Unable to parse {path.name} as a pipe-delimited file: {exc}") from exc
            if frame.empty:
                raise DatasetPipelineError(f"{path.name} contains no patient observations.")
            frame = self._normalise_headers(frame, path)
            exact_duplicate_rows += int(frame.duplicated().sum())
            required = list(FEATURE_SOURCE_COLUMNS.values()) + [TARGET_COLUMN]
            missing_columns = [column for column in required if column not in frame.columns]
            if missing_columns:
                raise DatasetPipelineError(
                    f"{path.name} is missing required PhysioNet columns: {', '.join(missing_columns)}."
                )
            if expected_headers is None:
                expected_headers = list(frame.columns)
            elif list(frame.columns) != expected_headers:
                raise DatasetPipelineError(
                    f"{path.name} has a different column order or schema from the other patient files."
                )

            source_features = frame[list(FEATURE_SOURCE_COLUMNS.values())]
            parsed_features = source_features.apply(pd.to_numeric, errors="coerce")
            invalid_mask = source_features.notna() & parsed_features.isna()
            if invalid_mask.any().any():
                invalid_columns = invalid_mask.columns[invalid_mask.any()].tolist()
                raise DatasetPipelineError(
                    f"{path.name} has non-numeric feature values in: {', '.join(invalid_columns)}."
                )
            if np.isinf(parsed_features.to_numpy(dtype=float)).any():
                raise DatasetPipelineError(f"{path.name} contains infinite feature values.")
            parsed_features = parsed_features.copy()
            parsed_features["Lactate"] = parsed_features["Lactate"] / 9.01

            labels = pd.to_numeric(frame[TARGET_COLUMN], errors="coerce")
            if labels.isna().any() or not labels.isin([0, 1]).all():
                raise DatasetPipelineError(
                    f"{path.name} column {TARGET_COLUMN} must contain only non-missing binary 0/1 labels."
                )
            labels = labels.astype(int)
            if labels.nunique() == 0:
                raise DatasetPipelineError(f"{path.name} has no valid target labels.")

            usable_rows = parsed_features.notna().any(axis=1)
            excluded_empty_feature_rows += int((~usable_rows).sum())
            parsed_features = parsed_features.loc[usable_rows]
            labels = labels.loc[usable_rows]
            if parsed_features.empty:
                raise DatasetPipelineError(f"{path.name} has no rows with any usable clinical features.")

            patient_id = path.stem
            patient_frame = parsed_features.rename(
                columns={source: feature for feature, source in FEATURE_SOURCE_COLUMNS.items()}
            )
            patient_frame[TARGET_COLUMN] = labels
            patient_frame["__patient_id"] = patient_id
            patient_frame["__hour_index"] = patient_frame.index

            total_rows += len(frame)
            for source in missing_by_source:
                missing_by_source[source] += int(source_features[source].isna().sum())
            counts = labels.value_counts()
            label_counts[0] += int(counts.get(0, 0))
            label_counts[1] += int(counts.get(1, 0))
            file_hash.update(path.name.encode("utf-8"))
            file_hash.update(path.read_bytes())
            all_frames.append(patient_frame)

        data = pd.concat(all_frames, ignore_index=True)
        data = data.sort_values(["__patient_id", "__hour_index"], kind="mergesort").reset_index(drop=True)
        data["__patient_id"] = data["__patient_id"].astype(str)
        data_hash = file_hash.hexdigest()
        summary = {
            **self.inspect(),
            "row_count": int(total_rows),
            "usable_row_count": int(len(data)),
            "excluded_all_feature_missing_rows": int(excluded_empty_feature_rows),
            "exact_duplicate_observation_rows": int(exact_duplicate_rows),
            "patient_count": int(data["__patient_id"].nunique()),
            "label_counts": {str(label): int(count) for label, count in label_counts.items()},
            "missing_values_by_feature": {
                feature: int(missing_by_source[source])
                for feature, source in FEATURE_SOURCE_COLUMNS.items()
            },
            "dataset_sha256": data_hash,
        }
        return (
            data[FEATURE_COLUMNS],
            data[TARGET_COLUMN].astype(int),
            data["__patient_id"],
            {
                "data": data,
                "summary": summary,
                "file_count": len(files),
                "headers": expected_headers or [],
            },
        )

    def validate(self) -> Dict[str, Any]:
        _, _, _, loaded = self.load()
        return {
            "status": "valid",
            "message": "All local patient files passed schema and value validation.",
            "summary": loaded["summary"],
            "feature_names": FEATURE_COLUMNS,
            "target_column": TARGET_COLUMN,
            "prediction_horizon_hours": PREDICTION_HORIZON_HOURS,
            "target_handling": "Official SepsisLabel values are consumed as supplied; no additional label shift is applied.",
        }


class PhysioNet2019Trainer:
    def __init__(
        self,
        data_dir: Optional[str] = None,
        model_dir: Optional[str] = None,
        model_path: Optional[str] = None,
        random_seed: int = RANDOM_SEED,
    ):
        self.dataset = PhysioNet2019Dataset(data_dir)
        self.random_seed = random_seed
        self.explicit_model_path = model_path or os.getenv("SEPSIS_MODEL_PATH")
        self.model_dir = Path(model_dir or os.getenv(
            "SEPSIS_MODEL_DIR",
            str(Path(__file__).resolve().parent / "model_artifacts" / "physionet2019"),
        )).expanduser().resolve()

    def _split_patients(self, groups: pd.Series, labels: pd.Series) -> Dict[str, List[str]]:
        patient_targets = (
            pd.DataFrame({"patient": groups, "label": labels})
            .groupby("patient", sort=True)["label"]
            .max()
        )
        patients = patient_targets.index.to_numpy()
        patient_labels = patient_targets.to_numpy()
        if len(patients) < 20 or len(np.unique(patient_labels)) != 2:
            raise DatasetPipelineError(
                "Patient-level train/validation/test splitting requires at least 20 patients "
                "with both positive and negative target-bearing patients."
            )
        try:
            train_validation, test_patients = train_test_split(
                patients,
                test_size=0.15,
                random_state=self.random_seed,
                stratify=patient_labels,
            )
            train_validation_labels = patient_targets.loc[train_validation].to_numpy()
            train_patients, validation_patients = train_test_split(
                train_validation,
                test_size=0.15 / 0.85,
                random_state=self.random_seed,
                stratify=train_validation_labels,
            )
        except ValueError as exc:
            raise DatasetPipelineError(
                f"Unable to create stratified patient-level splits: {exc}. "
                "Provide more patients in both target groups."
            ) from exc

        split = {
            "train": [str(patient) for patient in train_patients],
            "validation": [str(patient) for patient in validation_patients],
            "test": [str(patient) for patient in test_patients],
        }
        if any(not set(split[a]).isdisjoint(split[b]) for a, b in [
            ("train", "validation"), ("train", "test"), ("validation", "test")
        ]):
            raise DatasetPipelineError("Patient leakage detected between data partitions.")
        return split

    @staticmethod
    def _metrics(y_true: pd.Series, probabilities: np.ndarray, threshold: float = 0.5) -> Dict[str, Any]:
        predictions = (probabilities >= threshold).astype(int)
        matrix = confusion_matrix(y_true, predictions, labels=[0, 1])
        tn, fp, fn, tp = (int(value) for value in matrix.ravel())
        positive_count = tp + fn
        negative_count = tn + fp
        warnings = []
        if len(np.unique(y_true)) < 2:
            roc_auc = None
            pr_auc = None
            warnings.append("AUROC and PR-AUC are undefined because this split has only one target class.")
        else:
            roc_auc = float(roc_auc_score(y_true, probabilities))
            pr_auc = float(average_precision_score(y_true, probabilities))
        return {
            "auroc": roc_auc,
            "pr_auc": pr_auc,
            "sensitivity": float(tp / positive_count) if positive_count else None,
            "specificity": float(tn / negative_count) if negative_count else None,
            "precision": float(precision_score(y_true, predictions, zero_division=0)),
            "recall": float(recall_score(y_true, predictions, zero_division=0)),
            "f1": float(f1_score(y_true, predictions, zero_division=0)),
            "accuracy": float(accuracy_score(y_true, predictions)),
            "brier_score": float(brier_score_loss(y_true, probabilities)),
            "log_loss": float(log_loss(y_true, probabilities, labels=[0, 1])),
            "threshold": threshold,
            "confusion_matrix": {"tn": tn, "fp": fp, "fn": fn, "tp": tp},
            "positive_rows": int(positive_count),
            "negative_rows": int(negative_count),
            "warnings": warnings,
        }

    def _artifact_path(self, model_version: str) -> Path:
        if self.explicit_model_path:
            return Path(self.explicit_model_path).expanduser().resolve()
        return self.model_dir / f"{model_version}.joblib"

    def train(self) -> Dict[str, Any]:
        features, labels, groups, loaded = self.dataset.load()
        split = self._split_patients(groups, labels)
        split_masks = {
            name: groups.isin(patient_ids)
            for name, patient_ids in split.items()
        }
        x_train, y_train = features.loc[split_masks["train"]], labels.loc[split_masks["train"]]
        x_validation, y_validation = features.loc[split_masks["validation"]], labels.loc[split_masks["validation"]]
        x_test, y_test = features.loc[split_masks["test"]], labels.loc[split_masks["test"]]
        for name, y_split in [("training", y_train), ("validation", y_validation), ("test", y_test)]:
            if y_split.nunique() != 2:
                raise DatasetPipelineError(f"The {name} partition must contain both target classes.")

        pipeline = Pipeline([
            ("imputer", SimpleImputer(strategy="median", keep_empty_features=True)),
            ("scaler", StandardScaler()),
            ("classifier", LogisticRegression(
                class_weight="balanced",
                max_iter=1000,
                random_state=self.random_seed,
                solver="liblinear",
            )),
        ])
        pipeline.fit(x_train, y_train)
        validation_probabilities = pipeline.predict_proba(x_validation)[:, 1]
        test_probabilities = pipeline.predict_proba(x_test)[:, 1]
        metrics = {
            "validation": self._metrics(y_validation, validation_probabilities),
            "test": self._metrics(y_test, test_probabilities),
        }

        if self.explicit_model_path:
            model_version = f"{MODEL_VERSION_PREFIX}-v1"
            artifact_path = self._artifact_path(model_version)
        else:
            versions = []
            if self.model_dir.exists():
                pattern = re.compile(rf"^{re.escape(MODEL_VERSION_PREFIX)}-v(\d+)\.joblib$")
                for path in self.model_dir.glob(f"{MODEL_VERSION_PREFIX}-v*.joblib"):
                    match = pattern.match(path.name)
                    if match:
                        versions.append(int(match.group(1)))
            model_version = f"{MODEL_VERSION_PREFIX}-v{max(versions, default=0) + 1}"
            artifact_path = self._artifact_path(model_version)

        transformed_background = pipeline[:-1].transform(x_train.iloc[: min(100, len(x_train))])
        metadata = {
            "model_version": model_version,
            "model_family": MODEL_FAMILY,
            "trained_at": pd.Timestamp.now("UTC").isoformat(),
            "dataset_source": "PhysioNet/Computing in Cardiology Challenge 2019",
            "dataset_version": DATASET_VERSION,
            "dataset_reference": (
                "Reyna et al. (2019), Early Prediction of Sepsis from Clinical Data: "
                "the PhysioNet/Computing in Cardiology Challenge 2019, version 1.0.0, "
                "doi:10.13026/v64v-d857"
            ),
            "dataset_sha256": loaded["summary"]["dataset_sha256"],
            "patient_count": loaded["summary"]["patient_count"],
            "row_count": loaded["summary"]["usable_row_count"],
            "excluded_all_feature_missing_rows": loaded["summary"]["excluded_all_feature_missing_rows"],
            "file_count": loaded["file_count"],
            "feature_names": FEATURE_COLUMNS,
            "feature_unit_conversions": FEATURE_UNIT_CONVERSIONS,
            "target_column": TARGET_COLUMN,
            "target_definition": (
                "The official per-hour SepsisLabel supplied in each PhysioNet Challenge 2019 "
                "training file. Labels are consumed as supplied; this pipeline does not shift "
                "or regenerate them."
            ),
            "prediction_horizon_hours": PREDICTION_HORIZON_HOURS,
            "prediction_task": "benchmark early-prediction label classification, not retrospective diagnosis",
            "threshold": 0.5,
            "class_weight": "balanced",
            "random_seed": self.random_seed,
            "split_strategy": "stratified patient-level 70/15/15; all hourly rows from one patient stay in one partition",
            "split_patient_counts": {name: len(patient_ids) for name, patient_ids in split.items()},
            "evaluation": metrics,
            "quality_summary": loaded["summary"],
            "missing_value_strategy": "median imputation fitted on training partition only",
            "chronology": "source row order preserved as hourly order; no future rows/features are used for an earlier row",
            "limitations": [
                "Research benchmark results are not clinical validation or an authorization for clinical use.",
                "Probability estimates are not calibrated for clinical use; Brier score and log loss are reported as calibration-sensitive metrics only.",
                "Only fields available through the existing clinical input API are model features; unsupported challenge columns are excluded.",
            ],
        }
        artifact = {
            "pipeline": pipeline,
            "metadata": metadata,
            "background": transformed_background,
        }
        artifact_path.parent.mkdir(parents=True, exist_ok=True)
        temporary_path = artifact_path.with_suffix(artifact_path.suffix + ".tmp")
        joblib.dump(artifact, temporary_path)
        temporary_path.replace(artifact_path)
        return {
            "available": True,
            "message": "Training and held-out evaluation completed from local PhysioNet 2019 files.",
            "artifact_path": str(artifact_path),
            **metadata,
        }


def dataset_status(data_dir: Optional[str] = None) -> Dict[str, Any]:
    return PhysioNet2019Dataset(data_dir).inspect()
