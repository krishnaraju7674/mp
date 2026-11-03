from typing import Any, Dict

from predict_service import SepsisMLPredictor, predictor_instance


class ShapExplainerService:
    """Return additive SHAP contributions for the fitted positive-class log-odds."""

    def __init__(self, predictor: SepsisMLPredictor = predictor_instance):
        self.predictor = predictor

    def explain(self, vitals: Dict[str, Any], patient_age: int) -> Dict[str, Any]:
        return self.predictor.explain(vitals, patient_age)


shap_service_instance = ShapExplainerService()
