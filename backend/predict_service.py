import os
import threading
from pathlib import Path
from typing import Any, Dict, List, Optional

import joblib
import numpy as np
import pandas as pd

from physionet2019_pipeline import (
    FEATURE_COLUMNS,
    MODEL_VERSION_PREFIX,
    PhysioNet2019Trainer,
)


class ModelUnavailableError(RuntimeError):
    pass


class DatasetValidationError(ValueError):
    pass


class SepsisMLPredictor:
    """Load and serve the versioned PhysioNet Challenge 2019 baseline model."""

    def __init__(self, model_path: Optional[str] = None):
        configured_path = model_path or os.getenv("SEPSIS_MODEL_PATH")
        if configured_path:
            self.model_path = Path(configured_path).expanduser().resolve()
        else:
            artifact_dir = Path(os.getenv(
                "SEPSIS_MODEL_DIR",
                str(Path(__file__).resolve().parent / "model_artifacts" / "physionet2019"),
            )).expanduser().resolve()
            self.model_path = self._latest_artifact(artifact_dir)
        self.artifact: Optional[Dict[str, Any]] = None
        self._training_lock = threading.Lock()
        self._load_artifact()

    @staticmethod
    def _latest_artifact(artifact_dir: Path) -> Path:
        artifacts = []
        if artifact_dir.is_dir():
            artifacts = [
                path for path in artifact_dir.glob(f"{MODEL_VERSION_PREFIX}-v*.joblib")
                if path.stem.rsplit("-v", 1)[-1].isdigit()
            ]
            artifacts.sort(key=lambda path: int(path.stem.rsplit("-v", 1)[-1]))
        if artifacts:
            return artifacts[-1]
        return artifact_dir / f"{MODEL_VERSION_PREFIX}-v1.joblib"

    def _load_artifact(self) -> None:
        if not self.model_path.is_file():
            self.artifact = None
            return
        artifact = joblib.load(self.model_path)
        if not isinstance(artifact, dict) or not all(
            key in artifact for key in ("pipeline", "metadata", "background")
        ):
            raise ModelUnavailableError(
                f"Model artifact at {self.model_path} has an unsupported format. "
                "Train a PhysioNet 2019 model using the backend command."
            )
        if artifact["metadata"].get("feature_names") != FEATURE_COLUMNS:
            raise ModelUnavailableError(
                f"Model artifact at {self.model_path} has an incompatible feature schema."
            )
        self.artifact = artifact

    @property
    def is_ready(self) -> bool:
        return bool(self.artifact and self.artifact.get("pipeline"))

    def model_status(self) -> Dict[str, Any]:
        if not self.is_ready:
            return {
                "available": False,
                "message": "No trained PhysioNet 2019 artifact is available. Configure local .psv files and run training.",
                "model_version": None,
                "metrics": {},
                "artifact_path": str(self.model_path),
            }
        metadata = self.artifact["metadata"]
        return {
            "available": True,
            "message": "Inference uses the persisted PhysioNet Challenge 2019 pipeline.",
            "model_version": metadata["model_version"],
            "model_family": metadata["model_family"],
            "trained_at": metadata["trained_at"],
            "dataset_source": metadata["dataset_source"],
            "dataset_version": metadata["dataset_version"],
            "dataset_sha256": metadata["dataset_sha256"],
            "target_column": metadata["target_column"],
            "target_definition": metadata["target_definition"],
            "prediction_horizon_hours": metadata["prediction_horizon_hours"],
            "prediction_task": metadata["prediction_task"],
            "feature_names": metadata["feature_names"],
            "split_strategy": metadata["split_strategy"],
            "split_patient_counts": metadata["split_patient_counts"],
            "metrics": metadata["evaluation"],
            "limitations": metadata["limitations"],
            "artifact_path": str(self.model_path),
        }

    def train_from_directory(self, data_dir: Optional[str] = None) -> Dict[str, Any]:
        with self._training_lock:
            trainer = PhysioNet2019Trainer(data_dir=data_dir)
            try:
                result = trainer.train()
            except ValueError as exc:
                raise DatasetValidationError(str(exc)) from exc

            artifact_path = Path(result["artifact_path"])
            self.model_path = artifact_path
            self._load_artifact()
            return result

    def _input_frame(self, vitals: Dict[str, Any], patient_age: int) -> pd.DataFrame:
        values = dict(vitals)
        values["age"] = patient_age
        row: Dict[str, Optional[float]] = {}
        for feature in FEATURE_COLUMNS:
            value = values.get(feature)
            if value is None:
                row[feature] = np.nan
                continue
            try:
                numeric_value = float(value)
            except (TypeError, ValueError) as exc:
                raise ValueError(f"Input feature '{feature}' must be numeric or missing.") from exc
            if not np.isfinite(numeric_value):
                raise ValueError(f"Input feature '{feature}' must be finite.")
            row[feature] = numeric_value
        if all(pd.isna(value) for value in row.values()):
            raise ValueError("At least one supported clinical feature must be provided.")
        return pd.DataFrame([row], columns=FEATURE_COLUMNS)

    def predict(self, vitals: Dict[str, Any], patient_age: int) -> Dict[str, Any]:
        if not self.is_ready:
            raise ModelUnavailableError(
                "No trained PhysioNet 2019 model is available; prediction was not created."
            )
        if not isinstance(patient_age, (int, float)) or not np.isfinite(patient_age) or patient_age <= 0:
            raise ValueError("Patient age must be a finite number greater than zero.")

        input_frame = self._input_frame(vitals, int(patient_age))
        pipeline = self.artifact["pipeline"]
        probability = float(pipeline.predict_proba(input_frame)[0, 1])
        predicted_label = int(probability >= self.artifact["metadata"]["threshold"])
        metadata = self.artifact["metadata"]
        return {
            "predicted_label": predicted_label,
            "probability": probability,
            "risk_tier": "High" if predicted_label else "Low",
            "model_used": metadata["model_family"],
            "model_version": metadata["model_version"],
            "target_column": metadata["target_column"],
            "target_definition": metadata["target_definition"],
            "prediction_horizon_hours": metadata["prediction_horizon_hours"],
            "prediction_task": metadata["prediction_task"],
            "threshold": metadata["threshold"],
            "input_features": input_frame.iloc[0].to_dict(),
            "unsupported_inputs": ["urine_output", "additional_labs", "gender"],
        }

    def explain(self, vitals: Dict[str, Any], patient_age: int) -> Dict[str, Any]:
        if not self.is_ready:
            raise ModelUnavailableError("A trained model is required to calculate SHAP explanations.")
        try:
            import shap
        except ImportError as exc:
            raise ModelUnavailableError("SHAP is not installed; install backend requirements to explain predictions.") from exc

        input_frame = self._input_frame(vitals, patient_age)
        pipeline = self.artifact["pipeline"]
        transformed = pipeline[:-1].transform(input_frame)
        classifier = pipeline.named_steps["classifier"]
        background = self.artifact["background"]
        explainer = shap.LinearExplainer(classifier, background)
        explanation = explainer(transformed)
        contributions = np.asarray(explanation.values).reshape(-1)
        base_values = np.asarray(explanation.base_values).reshape(-1)
        base_value = float(base_values[0])
        model_output = float(classifier.decision_function(transformed)[0])
        if not np.isclose(base_value + contributions.sum(), model_output, atol=1e-5):
            raise RuntimeError("SHAP values failed the positive-class log-odds additivity check.")

        raw_values = input_frame.iloc[0]
        ranked = sorted(
            zip(FEATURE_COLUMNS, contributions),
            key=lambda item: abs(float(item[1])),
            reverse=True,
        )
        factors = [{
            "factor": feature,
            "value": "Missing (median-imputed)" if pd.isna(raw_values[feature]) else str(raw_values[feature]),
            "impact": "Increase model output" if contribution > 0 else "Decrease model output",
            "direction": "+" if contribution > 0 else "-",
            "contribution": float(contribution),
            "output_scale": "positive-class log-odds",
        } for feature, contribution in ranked]
        return {
            "base_value": base_value,
            "model_output": model_output,
            "output_scale": "positive-class log-odds",
            "factors": factors,
        }


predictor_instance = SepsisMLPredictor()
