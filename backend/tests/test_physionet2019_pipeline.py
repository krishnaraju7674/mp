import numpy as np
import pandas as pd
import pytest

from physionet2019_pipeline import (
    DatasetPipelineError,
    FEATURE_COLUMNS,
    PhysioNet2019Dataset,
    PhysioNet2019Trainer,
)
from predict_service import ModelUnavailableError, SepsisMLPredictor


CHALLENGE_HEADERS = [
    "HR", "O2Sat", "Temp", "SBP", "MAP", "DBP", "Resp", "WBC", "Lactate",
    "Platelets", "Creatinine", "Bilirubin_total", "Age", "SepsisLabel",
]


def _test_patient_rows(patient_number: int, sepsis: bool) -> pd.DataFrame:
    rows = []
    for hour in range(6):
        rows.append({
            "HR": 82 + patient_number % 15 + (hour * 2 if sepsis else 0),
            "O2Sat": 98 - (hour if sepsis else 0),
            "Temp": 36.8 + (hour * 0.15 if sepsis else 0),
            "SBP": 118 - (hour * 2 if sepsis else 0),
            "MAP": 82 - (hour if sepsis else 0),
            "DBP": 72 - (hour if sepsis else 0),
            "Resp": 16 + (hour if sepsis else 0),
            "WBC": 8 + (hour * 0.5 if sepsis else 0),
            "Lactate": 9.01 + (hour * 2 if sepsis else 0),
            "Platelets": 220 - (hour * 2 if sepsis else 0),
            "Creatinine": 1.0 + (hour * 0.1 if sepsis else 0),
            "Bilirubin_total": 0.7 + (hour * 0.1 if sepsis else 0),
            "Age": 35 + patient_number,
            # Challenge labels are provided as-is; the test data is only a mechanics fixture.
            "SepsisLabel": int(sepsis and hour >= 3),
        })
    return pd.DataFrame(rows, columns=CHALLENGE_HEADERS)


def _write_test_dataset(data_dir, patient_count: int = 40):
    data_dir.mkdir(parents=True, exist_ok=True)
    for patient_number in range(patient_count):
        frame = _test_patient_rows(patient_number, sepsis=patient_number < patient_count // 2)
        frame.to_csv(data_dir / f"p{patient_number:06d}.psv", sep="|", index=False)


def test_missing_dataset_directory_has_actionable_status(tmp_path):
    status = PhysioNet2019Dataset(str(tmp_path / "not-extracted")).inspect()
    assert not status["available"]
    assert "PHYSIONET_2019_DATA_DIR" in status["message"]


def test_empty_dataset_directory_is_rejected(tmp_path):
    with pytest.raises(DatasetPipelineError, match="No .psv patient files"):
        PhysioNet2019Dataset(str(tmp_path)).load()


def test_psv_schema_labels_and_lactate_preprocessing(tmp_path):
    _write_test_dataset(tmp_path, patient_count=40)
    sample_path = tmp_path / "p000000.psv"
    frame = pd.read_csv(sample_path, sep="|")
    frame.loc[0, "HR"] = np.nan
    frame.to_csv(sample_path, sep="|", index=False)

    features, labels, groups, loaded = PhysioNet2019Dataset(str(tmp_path)).load()

    assert features.columns.tolist() == FEATURE_COLUMNS
    assert features.loc[0, "lactate"] == pytest.approx(1.0)
    assert labels.tolist()[:6] == [0, 0, 0, 1, 1, 1]
    assert groups.nunique() == 40
    assert loaded["summary"]["excluded_all_feature_missing_rows"] == 0
    assert loaded["summary"]["exact_duplicate_observation_rows"] == 100
    assert loaded["summary"]["missing_values_by_feature"]["hr"] == 1
    assert loaded["summary"]["dataset_version"] == "1.0.0"


def test_duplicate_observations_are_reported_and_chronology_is_preserved(tmp_path):
    _write_test_dataset(tmp_path, patient_count=40)
    sample_path = tmp_path / "p000000.psv"
    frame = pd.read_csv(sample_path, sep="|")
    frame = pd.concat([frame, frame.iloc[[0]]], ignore_index=True)
    frame.to_csv(sample_path, sep="|", index=False)

    _, _, groups, loaded = PhysioNet2019Dataset(str(tmp_path)).load()
    patient_rows = loaded["data"].loc[groups == "p000000"]

    assert loaded["summary"]["exact_duplicate_observation_rows"] == 101
    assert patient_rows["__hour_index"].tolist() == list(range(7))


def test_missing_columns_and_invalid_labels_are_rejected(tmp_path):
    _write_test_dataset(tmp_path, patient_count=40)
    file_path = tmp_path / "p000000.psv"
    frame = pd.read_csv(file_path, sep="|").drop(columns=["MAP"])
    frame.to_csv(file_path, sep="|", index=False)
    with pytest.raises(DatasetPipelineError, match="MAP"):
        PhysioNet2019Dataset(str(tmp_path)).load()

    _write_test_dataset(tmp_path, patient_count=40)
    file_path = tmp_path / "p000000.psv"
    frame = pd.read_csv(file_path, sep="|")
    frame.loc[0, "SepsisLabel"] = 2
    frame.to_csv(file_path, sep="|", index=False)
    with pytest.raises(DatasetPipelineError, match="binary 0/1"):
        PhysioNet2019Dataset(str(tmp_path)).load()


def test_patient_split_has_no_overlap_and_preserves_patient_rows(tmp_path):
    _write_test_dataset(tmp_path, patient_count=40)
    trainer = PhysioNet2019Trainer(data_dir=str(tmp_path), model_dir=str(tmp_path / "artifacts"))
    _, labels, groups, _ = trainer.dataset.load()
    split = trainer._split_patients(groups, labels)

    assert not set(split["train"]) & set(split["validation"])
    assert not set(split["train"]) & set(split["test"])
    assert not set(split["validation"]) & set(split["test"])
    assert sum(map(len, split.values())) == 40


def test_training_is_reproducible_and_artifact_loads_for_prediction(tmp_path):
    data_dir = tmp_path / "data"
    _write_test_dataset(data_dir, patient_count=40)
    first = PhysioNet2019Trainer(
        data_dir=str(data_dir), model_dir=str(tmp_path / "artifacts-a")
    ).train()
    second = PhysioNet2019Trainer(
        data_dir=str(data_dir), model_dir=str(tmp_path / "artifacts-b")
    ).train()

    assert first["evaluation"] == second["evaluation"]
    assert first["model_version"].endswith("-v1")
    assert first["prediction_horizon_hours"] == 6
    assert first["target_column"] == "SepsisLabel"
    assert first["target_definition"].find("does not shift") >= 0
    assert first["evaluation"]["test"]["confusion_matrix"].keys() == {"tn", "fp", "fn", "tp"}

    predictor = SepsisMLPredictor(model_path=first["artifact_path"])
    assert predictor.is_ready
    prediction = predictor.predict({
        "hr": 105, "temp": 38, "resp_rate": 23, "sbp": 100, "map": 70,
        "dbp": 65, "spo2": 93, "wbc": 14, "lactate": 3.1, "platelets": 150,
        "creatinine": 1.4, "bilirubin": 1.2,
    }, patient_age=60)
    assert prediction["predicted_label"] in (0, 1)
    assert 0 <= prediction["probability"] <= 1
    assert prediction["model_version"] == first["model_version"]
    assert prediction["prediction_horizon_hours"] == 6


def test_predictor_fails_without_artifact_and_rejects_invalid_features(tmp_path):
    predictor = SepsisMLPredictor(model_path=str(tmp_path / "missing.joblib"))
    with pytest.raises(ModelUnavailableError):
        predictor.predict({}, patient_age=50)

    _write_test_dataset(tmp_path / "data", patient_count=40)
    trained = PhysioNet2019Trainer(
        data_dir=str(tmp_path / "data"), model_dir=str(tmp_path / "artifacts")
    ).train()
    loaded = SepsisMLPredictor(model_path=trained["artifact_path"])
    with pytest.raises(ValueError, match="finite"):
        loaded.predict({"hr": float("inf")}, patient_age=50)


def test_shap_explains_positive_class_log_odds_additively(tmp_path):
    _write_test_dataset(tmp_path / "data", patient_count=40)
    trained = PhysioNet2019Trainer(
        data_dir=str(tmp_path / "data"), model_dir=str(tmp_path / "artifacts")
    ).train()
    predictor = SepsisMLPredictor(model_path=trained["artifact_path"])
    explanation = predictor.explain({"hr": 100, "lactate": 2.0}, patient_age=60)

    assert explanation["output_scale"] == "positive-class log-odds"
    assert explanation["base_value"] + sum(
        factor["contribution"] for factor in explanation["factors"]
    ) == pytest.approx(explanation["model_output"], abs=1e-5)
    assert explanation["factors"]
