"""Inference for the exported median / standard scaler / logistic regression pipeline."""
import json
import math
from pathlib import Path


class ModelUnavailableError(RuntimeError):
    pass


class DatasetValidationError(ValueError):
    pass


class SepsisMLPredictor:
    is_ready = True

    def __init__(self):
        self.model = json.loads(Path(__file__).with_name("weights.json").read_text())

    def model_status(self):
        return self.model["status"]

    def evaluate(self, vitals, age):
        if not isinstance(age, (int, float)) or not math.isfinite(age) or age <= 0:
            raise ValueError("Patient age must be a finite number greater than zero.")
        values = dict(vitals, age=int(age))
        row, contributions = {}, {}
        score = self.model["intercept"]
        for key, (median, mean, scale, weight, reference) in self.model["features"].items():
            value = values.get(key)
            row[key] = None if value is None else float(value)
            number = median if value is None else row[key]
            if not math.isfinite(number):
                raise ValueError(f"Input feature '{key}' must be finite.")
            z = (number - mean) / scale
            score += z * weight
            # Interventional linear SHAP in positive-class log-odds.
            contributions[key] = (z - reference) * weight
        return row, score, contributions

    def predict(self, vitals, patient_age):
        row, score, _ = self.evaluate(vitals, patient_age)
        exp = math.exp(-abs(score))
        probability = (1 if score >= 0 else exp) / (1 + exp)
        label = int(probability >= self.model["threshold"])
        status = self.model_status()
        return {
            **{key: status[key] for key in ("model_version", "target_column", "target_definition",
                                             "prediction_horizon_hours", "prediction_task")},
            "predicted_label": label, "probability": probability,
            "risk_tier": "High" if label else "Low", "model_used": status["model_family"],
            "threshold": self.model["threshold"], "input_features": row,
            "unsupported_inputs": ["urine_output", "additional_labs", "gender"],
        }

    def explain(self, vitals, patient_age):
        row, score, impacts = self.evaluate(vitals, patient_age)
        scale = "positive-class log-odds"
        return {
            "base_value": self.model["base"], "model_output": score, "output_scale": scale,
            "factors": [{
                "factor": key, "value": str(row[key]) if row[key] is not None else "Missing (median-imputed)",
                "impact": "Increase model output" if impact > 0 else "Decrease model output",
                "direction": "+" if impact > 0 else "-", "contribution": impact, "output_scale": scale,
            } for key, impact in sorted(impacts.items(), key=lambda pair: -abs(pair[1]))],
        }


predictor_instance = SepsisMLPredictor()
