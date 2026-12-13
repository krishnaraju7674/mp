import datetime
import hashlib
from pathlib import Path

import pytest
import pymupdf
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import main
import models
from database import Base, get_db
from predict_service import predictor_instance
from security import create_access_token, hash_password


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.delenv("AUTH_SECRET_KEY", raising=False)
    monkeypatch.setattr(
        "security.AUTH_SECRET_KEY_FILE",
        tmp_path / ".auth_secret_key",
    )
    monkeypatch.setattr(main, "REPORT_STORAGE_DIR", tmp_path / "secure_reports")
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    test_session = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    def override_get_db():
        db = test_session()
        try:
            yield db
        finally:
            db.close()

    main.app.dependency_overrides[get_db] = override_get_db
    with test_session() as db:
        user = models.User(
            name="Test Administrator",
            email="admin@example.test",
            password_hash=hash_password("test-password-long-enough"),
            role="admin",
        )
        db.add(user)
        db.flush()
        auth_headers = {"Authorization": f"Bearer {create_access_token(user)}"}
        db.commit()
    with TestClient(main.app) as test_client:
        yield test_client, test_session, auth_headers
    main.app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def test_authentication_generates_a_persistent_signing_key(client, monkeypatch, tmp_path):
    test_client, _, _ = client
    monkeypatch.delenv("AUTH_SECRET_KEY", raising=False)
    monkeypatch.setattr(
        "security.AUTH_SECRET_KEY_FILE",
        tmp_path / ".auth_secret_key",
    )

    registered = test_client.post(
        "/api/auth/register",
        json={
            "name": "Clinician",
            "email": "generated-key@example.test",
            "password": "another-long-password",
        },
    )
    assert registered.status_code == 200
    assert (tmp_path / ".auth_secret_key").read_text(encoding="utf-8")

    authenticated = test_client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {registered.json()['token']}"},
    )
    assert authenticated.status_code == 200
    assert authenticated.json()["email"] == "generated-key@example.test"


@pytest.mark.parametrize("role", ["doctor", "nurse"])
def test_registration_allows_only_one_active_account_per_clinician_role(client, role):
    test_client, _, _ = client
    first = test_client.post(
        "/api/auth/register",
        json={
            "name": f"First {role}",
            "email": f"first-{role}@example.test",
            "password": "another-long-password",
            "role": role,
        },
    )
    second = test_client.post(
        "/api/auth/register",
        json={
            "name": f"Second {role}",
            "email": f"second-{role}@example.test",
            "password": "another-long-password",
            "role": role,
        },
    )
    login_response = test_client.post(
        "/api/auth/login",
        json={
            "email": f"first-{role}@example.test",
            "password": "another-long-password",
        },
    )

    assert first.status_code == 200
    assert login_response.status_code == 200
    assert login_response.json()["role"] == role
    assert second.status_code == 409
    assert f"active {role} account already exists" in second.json()["detail"]


def test_deactivated_clinician_cannot_login_or_use_an_existing_token(client):
    test_client, test_session, _ = client
    registered = test_client.post(
        "/api/auth/register",
        json={
            "name": "Clinician",
            "email": "inactive-clinician@example.test",
            "password": "another-long-password",
        },
    )
    assert registered.status_code == 200
    account = registered.json()

    with test_session() as db:
        user = db.query(models.User).filter_by(id=account["id"]).one()
        user.is_active = False
        db.commit()

    login_response = test_client.post(
        "/api/auth/login",
        json={
            "email": "inactive-clinician@example.test",
            "password": "another-long-password",
        },
    )
    authenticated_response = test_client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {account['token']}"},
    )

    assert login_response.status_code == 401
    assert authenticated_response.status_code == 401


def test_nurse_patient_analysis_is_shared_with_the_doctor_and_creates_an_alert(client, monkeypatch):
    test_client, test_session, _ = client
    nurse_response = test_client.post(
        "/api/auth/register",
        json={
            "name": "Assigned Nurse",
            "email": "assigned-nurse@example.test",
            "password": "another-long-password",
            "role": "nurse",
        },
    )
    doctor_response = test_client.post(
        "/api/auth/register",
        json={
            "name": "Assigned Doctor",
            "email": "assigned-doctor@example.test",
            "password": "another-long-password",
            "role": "doctor",
        },
    )
    assert nurse_response.status_code == 200
    assert doctor_response.status_code == 200
    nurse_headers = {"Authorization": f"Bearer {nurse_response.json()['token']}"}
    doctor_headers = {"Authorization": f"Bearer {doctor_response.json()['token']}"}

    patient_response = test_client.post(
        "/api/patients",
        headers=nurse_headers,
        json={
            "patient_code": "NURSE-001",
            "name": "Nurse Entered Patient",
            "age": 55,
            "gender": "Other",
        },
    )
    assert patient_response.status_code == 200
    patient_id = patient_response.json()["id"]

    monkeypatch.setattr(
        main.predictor_instance,
        "predict",
        lambda **_: {
            "probability": 0.42,
            "risk_tier": "Moderate",
            "model_used": "test-model",
            "model_version": "test-version",
            "predicted_label": 0,
            "target_column": "SepsisLabel",
            "target_definition": "test target",
            "prediction_horizon_hours": 6,
            "prediction_task": "test prediction",
            "threshold": 0.5,
            "input_features": {},
        },
    )
    monkeypatch.setattr(
        main.shap_service_instance,
        "explain",
        lambda **_: {
            "factors": [],
            "base_value": 0.0,
            "model_output": 0.0,
            "output_scale": "positive-class log-odds",
        },
    )
    prediction_response = test_client.post(
        "/api/predict",
        headers=nurse_headers,
        json={
            "patient_id": patient_id,
            "hr": 80,
            "temp": 37,
            "resp_rate": 16,
            "sbp": 120,
            "spo2": 98,
            "wbc": 7,
            "lactate": 1,
            "platelets": 200,
            "creatinine": 1,
            "bilirubin": 0.8,
        },
    )

    assert prediction_response.status_code == 200
    assert prediction_response.json()["alert_generated"] is True
    visible_patients = test_client.get("/api/patients", headers=doctor_headers)
    assert visible_patients.status_code == 200
    visible_patient = next(item for item in visible_patients.json() if item["id"] == patient_id)
    assert visible_patient["current_risk_tier"] == "Moderate"
    history = test_client.get(f"/api/patients/{patient_id}/history", headers=doctor_headers)
    assert history.status_code == 200
    assert history.json()["history"][-1]["vitals"]["hr"] == 80
    doctor_alerts = test_client.get("/api/alerts", headers=doctor_headers)
    assert doctor_alerts.status_code == 200
    patient_alert = next(item for item in doctor_alerts.json() if item["patient_id"] == patient_id)
    assert patient_alert["risk_level"] == "Moderate"
    assert "nurse-entered bedside observations" in patient_alert["message"]

    uploaded_report = test_client.post(
        f"/api/patients/{patient_id}/reports",
        headers=nurse_headers,
        files={"file": ("nurse-report.csv", b"Test,Value,Unit\nHeart Rate,80,bpm\n", "text/csv")},
    )
    assert uploaded_report.status_code == 200
    with test_session() as db:
        report = db.query(models.MedicalReport).filter_by(id=uploaded_report.json()["id"]).one()
        vitals = models.VitalsEntry(
            patient_id=patient_id,
            hr=80,
            temp=37,
            resp_rate=16,
            sbp=120,
            spo2=98,
            wbc=7,
            lactate=1,
            platelets=200,
            creatinine=1,
            bilirubin=0.8,
        )
        db.add(vitals)
        db.flush()
        prediction = models.Prediction(
            patient_id=patient_id,
            vitals_entry_id=vitals.id,
            risk_score=42,
            risk_tier="Moderate",
            model_used="test-model",
            shap_top_factors=[],
        )
        db.add(prediction)
        db.flush()
        report.prediction_id = prediction.id
        report.analysis = {"eligible": True, "predicted_label": 0, "probability": 0.42}
        db.commit()
    analyzed_report = test_client.post(
        f"/api/reports/{uploaded_report.json()['id']}/analyze",
        headers=nurse_headers,
    )
    assert analyzed_report.status_code == 200
    visible_reports = test_client.get(
        f"/api/patients/{patient_id}/reports",
        headers=doctor_headers,
    )
    assert visible_reports.status_code == 200
    assert visible_reports.json()[0]["id"] == uploaded_report.json()["id"]
    doctor_alerts = test_client.get("/api/alerts", headers=doctor_headers)
    report_alert = next(
        item for item in doctor_alerts.json()
        if "nurse-submitted report analysis" in item["message"]
    )
    assert report_alert["risk_level"] == "Moderate"

    monkeypatch.setattr(
        main.predictor_instance,
        "model_status",
        lambda: {"feature_names": ["hr"], "model_version": "test-version"},
    )
    incomplete_report = test_client.post(
        f"/api/patients/{patient_id}/reports",
        headers=nurse_headers,
        files={"file": ("incomplete-report.csv", b"Test,Value,Unit\nUnmapped,Pending,text\n", "text/csv")},
    )
    assert incomplete_report.status_code == 200
    incomplete_analysis = test_client.post(
        f"/api/reports/{incomplete_report.json()['id']}/analyze",
        headers=nurse_headers,
    )
    assert incomplete_analysis.status_code == 200
    assert incomplete_analysis.json()["analysis"]["eligible"] is False
    incomplete_alerts = test_client.get("/api/alerts", headers=doctor_headers)
    review_alerts = [
        item for item in incomplete_alerts.json()
        if f"Report ID: {incomplete_report.json()['id']}" in item["message"]
    ]
    assert len(review_alerts) == 1
    assert review_alerts[0]["risk_level"] == "Review"
    assert "No model prediction was produced" in review_alerts[0]["message"]

    with test_session() as db:
        assignments = {
            db.query(models.PatientCareTeam.id)
            .filter_by(patient_id=patient_id, user_id=user_id)
            .count()
            for user_id in (nurse_response.json()["id"], doctor_response.json()["id"])
        }
        assert assignments == {1}


def test_admin_cannot_create_a_second_active_doctor(client):
    test_client, _, admin_headers = client
    registered = test_client.post(
        "/api/auth/register",
        json={
            "name": "Existing Doctor",
            "email": "existing-doctor@example.test",
            "password": "another-long-password",
        },
    )
    assert registered.status_code == 200

    response = test_client.post(
        "/api/admin/doctors",
        headers=admin_headers,
        json={
            "name": "Additional Doctor",
            "email": "additional-doctor@example.test",
            "password": "another-long-password",
        },
    )

    assert response.status_code == 409
    assert "active doctor account already exists" in response.json()["detail"]


def test_prediction_is_not_persisted_without_a_trained_artifact(client, monkeypatch):
    test_client, test_session, auth_headers = client
    monkeypatch.setattr(main.predictor_instance, "artifact", None)
    patient_response = test_client.post(
        "/api/patients",
        json={"patient_code": "TEST-001", "name": "Test Patient", "age": 50, "gender": "Other"},
        headers=auth_headers,
    )
    patient_id = patient_response.json()["id"]

    response = test_client.post("/api/predict", headers=auth_headers, json={
        "patient_id": patient_id,
        "hr": 80, "temp": 37, "resp_rate": 16, "sbp": 120, "spo2": 98,
        "wbc": 7, "lactate": 1, "platelets": 200, "creatinine": 1, "bilirubin": 0.8,
    })

    assert response.status_code == 503
    with test_session() as db:
        assert db.query(models.VitalsEntry).filter_by(patient_id=patient_id).count() == 0
        assert db.query(models.Prediction).filter_by(patient_id=patient_id).count() == 0


def test_dataset_upload_requires_configured_token(client, monkeypatch):
    test_client, _, auth_headers = client
    monkeypatch.setenv("DATASET_UPLOAD_TOKEN", "expected-secret")
    response = test_client.post(
        "/api/admin/dataset-upload",
        headers=auth_headers,
        files={"file": ("training.csv", b"not,a,valid,dataset", "text/csv")},
    )
    assert response.status_code == 401


def test_legacy_csv_training_is_retired_after_token_check(client, monkeypatch):
    test_client, _, auth_headers = client
    monkeypatch.setenv("DATASET_UPLOAD_TOKEN", "expected-secret")
    response = test_client.post(
        "/api/admin/dataset-upload",
        headers={**auth_headers, "X-Dataset-Upload-Token": "expected-secret"},
        files={"file": ("training.csv", b"not,a,valid,dataset", "text/csv")},
    )
    assert response.status_code == 410
    assert "PHYSIONET_2019_DATA_DIR" in response.json()["detail"]


def test_physionet_training_requires_dataset_token(client, monkeypatch):
    test_client, _, auth_headers = client
    monkeypatch.setenv("DATASET_UPLOAD_TOKEN", "expected-secret")
    response = test_client.post(
        "/api/admin/dataset/physionet/train",
        headers=auth_headers,
    )
    assert response.status_code == 401


def test_physionet_training_reports_missing_local_data(client, monkeypatch, tmp_path):
    test_client, _, auth_headers = client
    monkeypatch.setenv("DATASET_UPLOAD_TOKEN", "expected-secret")
    monkeypatch.setenv("PHYSIONET_2019_DATA_DIR", str(tmp_path / "missing-data"))
    response = test_client.post(
        "/api/admin/dataset/physionet/train",
        headers={**auth_headers, "X-Dataset-Upload-Token": "expected-secret"},
    )
    assert response.status_code == 422
    assert "No .psv patient files" in response.json()["detail"] or "directory does not exist" in response.json()["detail"]


def test_patient_api_requires_bearer_authentication(client):
    test_client, _, _ = client
    response = test_client.get("/api/patients")
    assert response.status_code == 401


def _create_report_test_patient(test_session, patient_code="REPORT-001", age=50):
    with test_session() as db:
        patient = models.Patient(
            patient_code=patient_code,
            name="Report Test Patient",
            age=age,
            gender="Other",
        )
        db.add(patient)
        db.commit()
        db.refresh(patient)
        return patient.id


def _confirm_report_measurements(test_client, report, headers):
    values = {}
    for measurement in report["extracted_data"]["measurements"]:
        if measurement["normalized_value"] is None or measurement["unit"] is None:
            continue
        values[measurement["id"]] = {
            "value": measurement["normalized_value"],
            "unit": measurement["unit"],
        }
    return test_client.put(
        f"/api/reports/{report['id']}/measurements",
        headers=headers,
        json={"values": values},
    )


def test_report_upload_analysis_and_history_use_the_real_model(client):
    test_client, test_session, auth_headers = client
    if not predictor_instance.is_ready:
        pytest.skip("The PhysioNet artifact is not available in this checkout.")
    patient_id = _create_report_test_patient(test_session)
    csv_report = (
        "Test,Value,Unit,Reference Range,Collection Date\n"
        "Age,68,years,,2026-10-30\n"
        "Heart Rate,80,bpm,,2026-10-30\n"
        "SpO2,98,%,,2026-10-30\n"
        "Temperature,37,°C,,2026-10-30\n"
        "Systolic Blood Pressure,120,mmHg,,2026-10-30\n"
        "Mean Arterial Pressure,85,mmHg,,2026-10-30\n"
        "Diastolic Blood Pressure,70,mmHg,,2026-10-30\n"
        "Respiratory Rate,16,breaths/min,,2026-10-30\n"
        "WBC,7,10^3/µL,,2026-10-30\n"
        "Lactate,9.01,mg/dL,,2026-10-30\n"
        "Platelets,200,10^9/L,,2026-10-30\n"
        "Creatinine,1,mg/dL,,2026-10-30\n"
        "Total Bilirubin,0.8,mg/dL,,2026-10-30\n"
    ).encode("utf-8")
    uploaded = test_client.post(
        f"/api/patients/{patient_id}/reports",
        headers=auth_headers,
        files={"file": ("visit.csv", csv_report, "text/csv")},
    )
    assert uploaded.status_code == 200
    uploaded_report = uploaded.json()
    assert uploaded_report["extraction_status"] == "review_required"
    lactate = next(
        item for item in uploaded_report["extracted_data"]["measurements"]
        if item["key"] == "lactate"
    )
    assert lactate["original_value"] == pytest.approx(9.01)
    assert lactate["normalized_value"] == pytest.approx(1.0, abs=0.01)
    reviewed = _confirm_report_measurements(test_client, uploaded_report, auth_headers)
    assert reviewed.status_code == 200
    assert all(
        item.get("reviewed_value") is not None
        for item in reviewed.json()["extracted_data"]["measurements"]
        if item.get("normalized_value") is not None and item.get("unit") is not None
    )

    analyzed = test_client.post(
        f"/api/reports/{uploaded_report['id']}/analyze",
        headers=auth_headers,
    )
    assert analyzed.status_code == 200
    analysis = analyzed.json()["analysis"]
    assert analysis["eligible"] is True
    assert analysis["model_version"] == "physionet2019-logistic-v1"
    assert analysis["target_column"] == "SepsisLabel"
    assert analysis["shap"]["factors"]
    assert analysis["shap"]["output_scale"] == "positive-class log-odds"
    assert analysis["model_age"] == 68
    assert analysis["model_age_source"] == "clinician_confirmed_report"
    assert analysis["input_features"]["age"] == 68
    assert len(analysis["input_features"]) == 13

    history = test_client.get(
        f"/api/patients/{patient_id}/reports",
        headers=auth_headers,
    )
    assert history.status_code == 200
    assert len(history.json()) == 1
    assert history.json()[0]["prediction_id"] == analyzed.json()["prediction_id"]
    downloaded = test_client.get(uploaded_report["download_url"], headers=auth_headers)
    assert downloaded.status_code == 200
    assert downloaded.content == csv_report


def test_csv_keeps_additional_lab_results_separate_from_model_inputs(client):
    test_client, test_session, auth_headers = client
    patient_id = _create_report_test_patient(test_session)
    uploaded = test_client.post(
        f"/api/patients/{patient_id}/reports",
        headers=auth_headers,
        files={
            "file": (
                "multiple-labs.csv",
                b"Test,Value,Unit,Reference Range\nHeart Rate,80,bpm,\nCRP,12,mg/L,0-5\n",
                "text/csv",
            )
        },
    )
    assert uploaded.status_code == 200
    data = uploaded.json()["extracted_data"]
    assert [item["key"] for item in data["measurements"]] == ["hr"]
    assert data["other_findings"] == [{
        "name": "CRP",
        "value": "12",
        "unit": "mg/L",
        "reference_range": "0-5",
        "collection_date": None,
        "source": "CSV row 3",
    }]
    assert any("not model inputs" in warning for warning in uploaded.json()["extraction_warnings"])


def test_sample_pdf_upload_persists_table_values_and_source_text(client):
    test_client, test_session, auth_headers = client
    patient_id = _create_report_test_patient(test_session)
    sample_path = Path(__file__).parent / "fixtures" / "sample_sepsis_screening_report.pdf"
    uploaded = test_client.post(
        f"/api/patients/{patient_id}/reports",
        headers=auth_headers,
        files={
            "file": (
                sample_path.name,
                sample_path.read_bytes(),
                "application/pdf",
            )
        },
    )

    assert uploaded.status_code == 200
    report = uploaded.json()
    assert report["visit_date"].startswith("2026-10-31")
    assert len(report["extracted_data"]["measurements"]) == 12
    assert report["extracted_data"]["original_text"]
    extracted = {
        item["key"]: item["normalized_value"]
        for item in report["extracted_data"]["measurements"]
    }
    assert extracted["sbp"] == pytest.approx(102)
    assert extracted["dbp"] == pytest.approx(58)
    assert extracted["lactate"] == pytest.approx(2.8)
    assert extracted["wbc"] == pytest.approx(14.2)
    assert extracted["platelets"] == pytest.approx(145)
    assert extracted["temp"] == pytest.approx(38.4)
    if not predictor_instance.is_ready:
        pytest.skip("The PhysioNet artifact is not available in this checkout.")
    reviewed = _confirm_report_measurements(test_client, report, auth_headers)
    assert reviewed.status_code == 200
    analyzed = test_client.post(
        f"/api/reports/{report['id']}/analyze",
        headers=auth_headers,
    )
    assert analyzed.status_code == 200
    assert analyzed.json()["analysis"]["eligible"] is True
    assert analyzed.json()["prediction_id"]
    assert analyzed.json()["analysis"]["shap"]["factors"]


def test_complete_report_pdf_values_and_visit_time_reach_physionet_model(client):
    test_client, test_session, auth_headers = client
    if not predictor_instance.is_ready:
        pytest.skip("The PhysioNet artifact is not available in this checkout.")
    patient_id = _create_report_test_patient(test_session, patient_code="REPORT-ALL-13", age=35)
    document = pymupdf.open()
    page = document.new_page()
    page.insert_textbox(
        pymupdf.Rect(60, 50, 540, 500),
        "\n".join([
            "Date: 31 October 2026",
            "Time: 02:30 PM",
            "Age: 68 years",
            "HR: 132 bpm",
            "SpO2: 90 %",
            "Temperature: 39.2 °C",
            "SBP: 86 mmHg",
            "DBP: 50 mmHg",
            "MAP: 62 mmHg",
            "Respiratory rate: 30 breaths/min",
            "WBC: 19.5 ×10³/µL",
            "Lactate: 4.2 mmol/L",
            "Platelets: 92 ×10³/µL",
            "Creatinine: 2.0 mg/dL",
            "Total bilirubin: 2.3 mg/dL",
            "Symptoms: none documented",
        ]),
        fontsize=12,
    )
    pdf_content = document.tobytes()
    document.close()
    uploaded = test_client.post(
        f"/api/patients/{patient_id}/reports",
        headers=auth_headers,
        files={"file": ("complete-report.pdf", pdf_content, "application/pdf")},
    )
    assert uploaded.status_code == 200
    report = uploaded.json()
    assert report["visit_date"].startswith("2026-10-31T14:30:00")
    assert report["extracted_data"]["symptoms"] == []
    extracted = {item["key"]: item["normalized_value"] for item in report["extracted_data"]["measurements"]}
    assert extracted == {
        "age": 68,
        "hr": 132,
        "spo2": 90,
        "temp": 39.2,
        "sbp": 86,
        "map": 62,
        "dbp": 50,
        "resp_rate": 30,
        "wbc": 19.5,
        "lactate": 4.2,
        "platelets": 92,
        "creatinine": 2,
        "bilirubin": 2.3,
    }

    reviewed = _confirm_report_measurements(test_client, report, auth_headers)
    assert reviewed.status_code == 200
    reviewed_measurements = reviewed.json()["extracted_data"]["measurements"]
    assert len(reviewed_measurements) == 13
    assert all(item["reviewed_value"] is not None for item in reviewed_measurements)
    analyzed = test_client.post(
        f"/api/reports/{report['id']}/analyze",
        headers=auth_headers,
    )
    assert analyzed.status_code == 200
    analysis = analyzed.json()["analysis"]
    assert analysis["eligible"] is True
    assert 0 <= analysis["probability"] <= 1
    assert analysis["model_input_count"] == 13
    assert analysis["model_feature_count"] == 13
    assert list(analysis["input_features"]) == [
        "hr", "spo2", "temp", "sbp", "map", "dbp", "resp_rate",
        "wbc", "lactate", "platelets", "creatinine", "bilirubin", "age",
    ]
    assert analysis["model_age"] == 68
    assert analysis["model_age_source"] == "clinician_confirmed_report"
    with test_session() as db:
        report_alerts = db.query(models.Alert).filter(
            models.Alert.patient_id == patient_id,
            models.Alert.prediction_id == analyzed.json()["prediction_id"],
        ).all()
        if analysis["predicted_label"] == 1:
            assert len(report_alerts) == 1
            assert "Prompt clinician review is required" in report_alerts[0].message
            assert f"{analysis['probability'] * 100:.1f}%" in report_alerts[0].message
        else:
            assert report_alerts == []
    analyzed_again = test_client.post(
        f"/api/reports/{report['id']}/analyze",
        headers=auth_headers,
    )
    assert analyzed_again.status_code == 200
    with test_session() as db:
        repeated_alerts = db.query(models.Alert).filter(
            models.Alert.patient_id == patient_id,
            models.Alert.prediction_id == analyzed.json()["prediction_id"],
        ).all()
        assert len(repeated_alerts) == (1 if analysis["predicted_label"] == 1 else 0)
    assert analysis["input_features"] == {
        "hr": 132,
        "spo2": 90,
        "temp": pytest.approx(39.2),
        "sbp": 86,
        "map": 62,
        "dbp": 50,
        "resp_rate": 30,
        "wbc": pytest.approx(19.5),
        "lactate": pytest.approx(4.2),
        "platelets": 92,
        "creatinine": 2,
        "bilirubin": pytest.approx(2.3),
        "age": 68,
    }


def test_report_analysis_refuses_missing_model_inputs(client):
    test_client, test_session, auth_headers = client
    patient_id = _create_report_test_patient(test_session)
    upload = test_client.post(
        f"/api/patients/{patient_id}/reports",
        headers=auth_headers,
        files={
            "file": (
                "partial.csv",
                b"Test,Value,Unit\nHeart Rate,80,bpm\n",
                "text/csv",
            )
        },
    )
    assert upload.status_code == 200
    result = test_client.post(
        f"/api/reports/{upload.json()['id']}/analyze",
        headers=auth_headers,
    )
    assert result.status_code == 200
    assert result.json()["analysis"]["eligible"] is False
    assert result.json()["analysis"]["message"] == (
        "Insufficient information for a reliable model prediction."
    )
    assert "wbc" in result.json()["analysis"]["missing_inputs"]
    assert result.json()["prediction_id"] is None


def test_report_analysis_refuses_low_confidence_extraction(client):
    test_client, test_session, auth_headers = client
    patient_id = _create_report_test_patient(test_session)
    sample_path = Path(__file__).parent / "fixtures" / "sample_sepsis_screening_report.pdf"
    uploaded = test_client.post(
        f"/api/patients/{patient_id}/reports",
        headers=auth_headers,
        files={"file": (sample_path.name, sample_path.read_bytes(), "application/pdf")},
    )
    assert uploaded.status_code == 200
    report_id = uploaded.json()["id"]
    with test_session() as db:
        report = db.query(models.MedicalReport).filter_by(id=report_id).one()
        extracted_data = dict(report.extracted_data)
        measurements = [dict(item) for item in extracted_data["measurements"]]
        next(item for item in measurements if item["key"] == "lactate")["confidence"] = 0.55
        report.extracted_data = {**extracted_data, "measurements": measurements}
        db.commit()

    analyzed = test_client.post(
        f"/api/reports/{report_id}/analyze",
        headers=auth_headers,
    )
    assert analyzed.status_code == 200
    analysis = analyzed.json()["analysis"]
    assert analysis["eligible"] is False
    assert any("low-confidence extraction" in item for item in analysis["unsuitable_inputs"])
    assert analyzed.json()["prediction_id"] is None


def test_extracted_measurements_can_be_corrected_with_supported_units(client):
    test_client, test_session, auth_headers = client
    patient_id = _create_report_test_patient(test_session)
    upload = test_client.post(
        f"/api/patients/{patient_id}/reports",
        headers=auth_headers,
        files={
            "file": (
                "temperature.csv",
                b"Test,Value,Unit\nTemperature,98.6,F\n",
                "text/csv",
            )
        },
    )
    assert upload.status_code == 200
    report = upload.json()
    measurement = report["extracted_data"]["measurements"][0]
    correction = test_client.put(
        f"/api/reports/{report['id']}/measurements",
        headers=auth_headers,
        json={
            "values": {
                measurement["id"]: {"value": 98.6, "unit": "°F"},
            },
        },
    )
    assert correction.status_code == 200
    corrected = correction.json()["extracted_data"]["measurements"][0]
    assert corrected["original_value"] == pytest.approx(98.6)
    assert corrected["normalized_value"] == pytest.approx(37.0)
    assert corrected["unit"] == "°C"
    assert corrected["confidence"] == 1


def test_report_upload_rejects_mismatched_file_content(client):
    test_client, test_session, auth_headers = client
    patient_id = _create_report_test_patient(test_session)
    response = test_client.post(
        f"/api/patients/{patient_id}/reports",
        headers=auth_headers,
        files={"file": ("malformed.pdf", b"not a PDF file", "application/pdf")},
    )
    assert response.status_code == 415
    malformed_pdf = test_client.post(
        f"/api/patients/{patient_id}/reports",
        headers=auth_headers,
        files={"file": ("malformed.pdf", b"%PDF-not-a-real-document", "application/pdf")},
    )
    assert malformed_pdf.status_code == 422


def test_report_records_are_private_to_assigned_care_team_and_admin(client):
    test_client, test_session, admin_headers = client
    patient_id = _create_report_test_patient(test_session)
    uploaded = test_client.post(
        f"/api/patients/{patient_id}/reports",
        headers=admin_headers,
        files={"file": ("values.csv", b"Test,Value,Unit\nHeart Rate,80,bpm\n", "text/csv")},
    )
    assert uploaded.status_code == 200
    with test_session() as db:
        clinician = models.User(
            name="Other Clinician",
            email="other@example.test",
            password_hash=hash_password("another-long-password"),
            role="doctor",
        )
        db.add(clinician)
        db.commit()
        db.refresh(clinician)
        clinician_headers = {
            "Authorization": f"Bearer {create_access_token(clinician)}",
        }

    report_id = uploaded.json()["id"]
    assert test_client.get(
        f"/api/reports/{report_id}/file",
        headers=clinician_headers,
    ).status_code == 404
    assert test_client.post(
        f"/api/reports/{report_id}/analyze",
        headers=clinician_headers,
    ).status_code == 404
    report_list = test_client.get(
        f"/api/patients/{patient_id}/reports",
        headers=clinician_headers,
    )
    assert report_list.status_code == 404


def test_patient_email_links_one_patient_and_enforces_care_team_access(client):
    test_client, test_session, admin_headers = client
    patient_id = _create_report_test_patient(test_session)
    other_patient_id = _create_report_test_patient(test_session, "REPORT-002")
    with test_session() as db:
        clinician = models.User(
            name="Assigned Clinician",
            email="assigned@example.test",
            password_hash=hash_password("another-long-password"),
            role="doctor",
        )
        admin_id = db.query(models.User.id).filter_by(email="admin@example.test").scalar()
        db.add(clinician)
        db.commit()
        db.refresh(clinician)

    assigned = test_client.post(
        f"/api/patients/{patient_id}/care-team",
        headers=admin_headers,
        json={"user_id": clinician.id},
    )
    assert assigned.status_code == 200
    clinician_login = test_client.post(
        "/api/auth/login",
        json={"email": "assigned@example.test", "password": "another-long-password"},
    )
    assert clinician_login.status_code == 200
    clinician_headers = {"Authorization": f"Bearer {clinician_login.json()['token']}"}
    assigned_patient = test_client.get(
        f"/api/patients/{patient_id}",
        headers=clinician_headers,
    )
    assert assigned_patient.status_code == 200, assigned_patient.json()
    clinician_summary = test_client.get("/api/dashboard/summary", headers=clinician_headers)
    assert clinician_summary.status_code == 200
    assert clinician_summary.json()["total_patients"] == 1
    assert test_client.get(
        f"/api/patients/{other_patient_id}",
        headers=clinician_headers,
    ).status_code == 404

    assignment = test_client.put(f"/api/patients/{patient_id}/portal-email", headers=clinician_headers,
                                 json={"email": "Linked-Patient@example.test"})
    assert assignment.status_code == 200
    registration = {
        "name": "Linked Patient",
        "email": "linked-patient@example.test",
        "password": "patient-password-long",
    }
    patient_registered = test_client.post("/api/auth/patient-register", json=registration)
    assert patient_registered.status_code == 200
    assert patient_registered.json()["role"] == "patient"
    patient_login = test_client.post(
        "/api/auth/login",
        json={"email": registration["email"], "password": registration["password"]},
    )
    assert patient_login.status_code == 200
    patient_headers = {"Authorization": f"Bearer {patient_login.json()['token']}"}
    assert test_client.get("/api/patient/me", headers=patient_headers).status_code == 404
    with test_session() as db:
        main.match_email(db, registration["email"], verified_user_id=patient_login.json()["id"])
        db.commit()
    assert test_client.get("/api/patient/me", headers=patient_headers).json()["id"] == patient_id
    overview = test_client.get("/api/patient/overview", headers=patient_headers)
    assert overview.status_code == 200
    assert test_client.put("/api/patient/profile", headers=patient_headers, json={"display_name":"Alex"}).status_code == 200
    assert test_client.get("/api/patient/overview", headers=patient_headers).json()["display_name"] == "Alex"
    assert test_client.get("/api/admin/overview", headers=patient_headers).status_code == 403
    assert [member["name"] for member in overview.json()["team"]] == ["Assigned Clinician"]
    assert test_client.get("/api/patient/overview", headers=clinician_headers).status_code == 403
    notes_path = f"/api/patients/{patient_id}/notes"
    assert test_client.get(notes_path, headers=patient_headers).status_code == 403
    assert test_client.get(f"/api/patients/{other_patient_id}/notes", headers=clinician_headers).status_code == 404
    note = test_client.post(notes_path, headers=clinician_headers, json={"note": "Test note"})
    assert note.status_code == 200
    edited = test_client.put(notes_path + "/" + note.json()["id"], headers=clinician_headers, json={"note": "Edited"})
    assert edited.status_code == 200
    assert test_client.get(notes_path, headers=clinician_headers).json()[0]["note"] == "Edited"
    assert test_client.get("/api/tasks", headers=patient_headers).status_code == 403
    own_patients = test_client.get("/api/patients", headers=patient_headers)
    assert own_patients.status_code == 200
    assert [patient["id"] for patient in own_patients.json()] == [patient_id]
    assert own_patients.json()[0]["current_risk_score"] is None
    assert test_client.get(
        f"/api/patients/{other_patient_id}",
        headers=patient_headers,
    ).status_code == 404
    assert test_client.get("/api/dashboard/summary", headers=patient_headers).status_code == 403
    assert test_client.get(
        f"/api/patients/{patient_id}/history",
        headers=patient_headers,
    ).status_code == 403
    symptom_review = test_client.post(
        f"/api/patients/{patient_id}/symptom-assessments",
        headers=patient_headers,
        json={
            "symptoms": ["shortness_of_breath", "fever_or_shivering"],
            "onset": "Symptoms started today",
            "clinical_context": "No diagnosis entered",
            "medication_context": "None reported",
        },
    )
    assert symptom_review.status_code == 200
    symptom_result = symptom_review.json()["result"]
    assert symptom_result["sepsis_stage"] is None
    assert "emergency" in symptom_result["consultation_recommendation"].lower()
    assert "No medication" in symptom_result["medication_recommendation"]
    assert test_client.get(
        f"/api/patients/{patient_id}/symptom-assessments",
        headers=clinician_headers,
    ).json()[0]["symptoms"] == ["shortness_of_breath", "fever_or_shivering"]
    all_supported_symptoms = test_client.post(
        f"/api/patients/{patient_id}/symptom-assessments",
        headers=patient_headers,
        json={
            "symptoms": [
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
            ],
            "onset": "2 day(s) ago",
            "clinical_context": "Other symptom described: dizziness",
        },
    )
    assert all_supported_symptoms.status_code == 200
    assert all_supported_symptoms.json()["result"]["test_recommendation"]
    assert len(all_supported_symptoms.json()["symptoms"]) == 13
    unsupported_symptom = test_client.post(
        f"/api/patients/{patient_id}/symptom-assessments",
        headers=patient_headers,
        json={"symptoms": ["invented_symptom"]},
    )
    assert unsupported_symptom.status_code == 422

    uploaded = test_client.post(
        f"/api/patients/{patient_id}/reports",
        headers=clinician_headers,
        files={"file": ("values.csv", b"Test,Value,Unit\nHeart Rate,80,bpm\n", "text/csv")},
    )
    assert uploaded.status_code == 200
    report_id = uploaded.json()["id"]
    patient_reports = test_client.get(
        f"/api/patients/{patient_id}/reports",
        headers=patient_headers,
    )
    assert patient_reports.status_code == 200
    assert [report["id"] for report in patient_reports.json()] == [report_id]
    assert test_client.get(
        f"/api/reports/{report_id}/file",
        headers=patient_headers,
    ).status_code == 200
    assert test_client.post(
        f"/api/reports/{report_id}/analyze",
        headers=patient_headers,
    ).status_code == 403

    assert test_client.post("/api/auth/patient-register", json=registration).status_code == 409
    assert test_client.put(f"/api/patients/{patient_id}/portal-email", headers=clinician_headers,
                           json={"email":"other@example.test"}).status_code == 409

    removed = test_client.delete(
        f"/api/patients/{patient_id}/care-team/{clinician.id}",
        headers=admin_headers,
    )
    assert removed.status_code == 200
    assert test_client.get(
        f"/api/patients/{patient_id}",
        headers=clinician_headers,
    ).status_code == 404


def test_text_pdf_extracts_only_explicitly_printed_values(client):
    import pymupdf

    test_client, test_session, auth_headers = client
    patient_id = _create_report_test_patient(test_session)
    document = pymupdf.open()
    page = document.new_page()
    page.insert_text((72, 72), "Heart Rate (bpm): 82\nTemperature (C): 37.2")
    content = document.tobytes()
    document.close()

    response = test_client.post(
        f"/api/patients/{patient_id}/reports",
        headers=auth_headers,
        files={"file": ("text-report.pdf", content, "application/pdf")},
    )
    assert response.status_code == 200
    measurements = response.json()["extracted_data"]["measurements"]
    assert [(item["key"], item["original_value"]) for item in measurements] == [
        ("hr", 82.0),
        ("temp", 37.2),
    ]
    assert all(item["confidence"] < 1 for item in measurements)


def test_scanned_pdf_and_image_report_ocr_unavailable_is_reported(client, monkeypatch):
    import io
    import pymupdf
    import pytesseract
    from PIL import Image

    def fail_ocr(_image):
        raise pytesseract.TesseractNotFoundError()

    monkeypatch.setattr(pytesseract, "image_to_string", fail_ocr)
    test_client, test_session, auth_headers = client
    patient_id = _create_report_test_patient(test_session)
    image_buffer = io.BytesIO()
    Image.new("RGB", (20, 20), color="white").save(image_buffer, format="PNG")

    document = pymupdf.open()
    page = document.new_page()
    page.insert_image(page.rect, stream=image_buffer.getvalue())
    scanned_pdf = document.tobytes()
    document.close()

    pdf_response = test_client.post(
        f"/api/patients/{patient_id}/reports",
        headers=auth_headers,
        files={"file": ("scanned.pdf", scanned_pdf, "application/pdf")},
    )
    image_response = test_client.post(
        f"/api/patients/{patient_id}/reports",
        headers=auth_headers,
        files={"file": ("scan.png", image_buffer.getvalue(), "image/png")},
    )
    assert pdf_response.status_code == image_response.status_code == 200
    for response in (pdf_response, image_response):
        assert response.json()["extraction_status"] == "ocr_unavailable"
        assert any("Tesseract" in warning for warning in response.json()["extraction_warnings"])


def test_registration_and_login_issue_real_tokens(client):
    test_client, _, _ = client
    invalid_email = test_client.post(
        "/api/auth/register",
        json={
            "name": "Invalid Email",
            "email": "not-an-email",
            "password": "another-long-password",
        },
    )
    assert invalid_email.status_code == 422
    registered = test_client.post(
        "/api/auth/register",
        json={
            "name": "Clinician",
            "email": "clinician@example.test",
            "password": "another-long-password",
        },
    )
    assert registered.status_code == 200
    assert registered.json()["token"]
    assert registered.json()["role"] == "doctor"
    assert registered.json()["department"] == "MICU / Critical Care"
    nurse_registered = test_client.post(
        "/api/auth/register",
        json={
            "name": "Nurse Clinician",
            "email": "nurse@example.test",
            "password": "nurse-long-password",
            "role": "nurse",
        },
    )
    assert nurse_registered.status_code == 200
    assert nurse_registered.json()["role"] == "nurse"
    assert nurse_registered.json()["department"] == "ICU Nursing Care"
    duplicate = test_client.post(
        "/api/auth/register",
        json={
            "name": "Another Clinician",
            "email": "clinician@example.test",
            "password": "another-long-password",
            "role": "doctor",
        },
    )
    assert duplicate.status_code == 409
    case_insensitive_duplicate = test_client.post(
        "/api/auth/register",
        json={
            "name": "Duplicate Clinician",
            "email": "CLINICIAN@EXAMPLE.TEST",
            "password": "another-long-password",
        },
    )
    assert case_insensitive_duplicate.status_code == 409
    login = test_client.post(
        "/api/auth/login",
        json={"email": "CLINICIAN@EXAMPLE.TEST", "password": "another-long-password"},
    )
    assert login.status_code == 200
    assert login.json()["token"]
    invalid_login = test_client.post(
        "/api/auth/login",
        json={"email": "clinician@example.test", "password": "wrong-password"},
    )
    assert invalid_login.status_code == 401


def test_admin_routes_require_admin_role(client):
    test_client, test_session, _ = client
    with test_session() as db:
        clinician = models.User(
            name="Clinician",
            email="clinician@example.test",
            password_hash=hash_password("clinician-password"),
            role="doctor",
        )
        db.add(clinician)
        db.flush()
        headers = {"Authorization": f"Bearer {create_access_token(clinician)}"}
        db.commit()
    response = test_client.get("/api/admin/doctors", headers=headers)
    assert response.status_code == 403


def test_cloud_signup_checks_identity_and_keeps_existing_staff(client, monkeypatch):
    test_client, sessions, _ = client
    monkeypatch.setattr(main.cloud, "enabled", True)
    accounts = {"one@example.test": "first-id", "two@example.test": "second-id"}

    def authenticate(email, password, *, signup=False):
        return accounts[email], not signup

    monkeypatch.setattr(main.cloud, "authenticate", authenticate)
    for email in accounts:
        registration = test_client.post("/api/auth/register", json={
            "name": "Staff", "role": "nurse", "email": email, "password": "example-password",
        })
        assert registration.status_code == 200
        assert registration.json()["token"] is None
    with sessions() as db:
        assert db.query(models.User).filter_by(role="nurse", is_active=True).count() == 2
    credentials = {"email": "one@example.test", "password": "example-password"}
    assert test_client.post("/api/auth/login", json=credentials).json()["token"]
    staff = []
    for email in accounts:
        token = test_client.post("/api/auth/login", json=dict(credentials, email=email)).json()["token"]
        staff.append({"Authorization": "Bearer " + token})
    record = {"patient_code": "TEAM01", "name": "Private record", "age": 42, "gender": "Female"}
    created = test_client.post("/api/patients", headers=staff[0], json=record)
    assert created.status_code == 200
    assert test_client.get("/api/patients", headers=staff[1]).json() == []
    assert test_client.get("/api/patients/" + created.json()["id"], headers=staff[1]).status_code == 404
    accounts["one@example.test"] = "different-id"
    assert test_client.post("/api/auth/login", json=credentials).status_code == 401


def test_cloud_report_access_and_integrity(client, monkeypatch):
    test_client, sessions, headers = client
    patient_id = _create_report_test_patient(sessions)
    objects = {}
    monkeypatch.setattr(main.cloud, "enabled", True)
    monkeypatch.setattr(main.cloud, "upload", lambda name, content, mime: objects.update({name: content}))
    monkeypatch.setattr(main.cloud, "object_request", lambda method, name: objects[name])
    content = b"Test,Value,Unit\nHeart Rate,80,bpm\n"
    response = test_client.post(
        f"/api/patients/{patient_id}/reports", headers=headers,
        files={"file": ("report.csv", content, "text/csv")},
    )
    assert response.status_code == 200
    url = response.json()["download_url"]
    assert test_client.get(url).status_code == 401
    assert test_client.get(url, headers=headers).content == content
    objects[next(iter(objects))] = b"changed"
    assert test_client.get(url, headers=headers).status_code == 502

def test_task_assignment_and_completion(client):
    api, sessions, headers = client
    patient_id = _create_report_test_patient(sessions)
    nurse = api.post("/api/auth/register", json={
        "name": "Nurse", "role": "nurse", "email": "tasks@example.test", "password": "for-testing",
    }).json()
    auth = {"Authorization": "Bearer " + nurse["token"]}
    task = dict(patient_id=patient_id, task="Review notes", due_time="10:00", priority="normal")
    assert api.post("/api/tasks", json=task, headers=auth).status_code == 404
    api.post(f"/api/patients/{patient_id}/care-team", json={"user_id": nurse["id"]}, headers=headers)
    handovers = f"/api/patients/{patient_id}/handovers"
    assert api.post(handovers, json={"note":"Test handover"}, headers=auth).status_code == 200
    assert api.get(handovers, headers=auth).json()[0]["note"] == "Test handover"
    task_id = api.post("/api/tasks", headers=auth, json=task).json()["id"]
    assert api.get("/api/tasks", headers=auth).json()[0]["status"] == "pending"
    path = "/api/tasks/" + task_id + "/complete"
    completed = api.post(path, headers=auth).json()[0]
    assert completed["completed_by"] == "Nurse"
    assert api.post(path, headers=auth).json()[0] == completed
    assert api.get("/api/admin/overview", headers=headers).json()["events"]
    assert api.put("/api/admin/accounts/" + nurse["id"], json={"active":False}, headers=headers).status_code == 200
    assert api.get("/api/tasks", headers=auth).status_code == 401


def test_signup_before_nurse_record(client, monkeypatch):
    api, sessions, admin = client
    account = api.post('/api/auth/patient-register', json={'email':'person@example.test','password':'example-password'})
    assert account.status_code == 200
    patient = account.json()
    headers = {'Authorization':'Bearer ' + patient['token']}
    assert len(api.get('/api/patient/link-status', headers=headers).json()['portal_id']) == 12
    with sessions() as db:
        db.get(models.User, patient['id']).password_hash = 'supabase'
        db.commit()
    import httpx
    identity = dict(email=patient['email'], id='other', email_confirmed_at='2026-01-01')
    monkeypatch.setattr(main.cloud, 'request', lambda *args, **kwargs: httpx.Response(200,json={'user':identity}))
    proof = {'code':'verification', 'verifier':'a'*48}
    assert api.post('/api/patient/verify-email', headers=headers, json=proof).status_code == 403
    identity['id'] = patient['id']
    assert api.post('/api/patient/verify-email', headers=headers, json=proof).status_code == 200
    assert api.get('/api/patient/link-status', headers=headers).json() == {'linked':False,'verified':True}
    nurse = api.post('/api/auth/register', json={'role':'nurse','name':'Nurse','email':'nurse@example.test','password':'example-password'}).json()
    staff = {'Authorization':'Bearer '+nurse['token']}
    record = dict(name='Person',patient_code='ID01',age=25,gender='Other',portal_email='Person@example.test')
    result = api.post('/api/patients',headers=staff,json=record)
    assert result.status_code == 200
    assert api.get('/api/patient/me',headers=headers).json()['id'] == result.json()['id']
    assert api.post('/api/patients',headers=staff,json={**record,'patient_code':'ID02'}).status_code == 409
    assert len(api.get('/api/patients',headers=staff).json()) == 1


@pytest.mark.parametrize("role", ["doctor", "nurse"])
def test_staff_login_without_registration_key(client, monkeypatch, role):
    api, sessions, _ = client
    monkeypatch.setenv("STAFF_ACCESS_KEY", "private-registration-key")
    credentials = {"email": f"{role}@example.test", "password": "unique-test-password"}
    signup = api.post("/api/auth/register", json=dict(credentials, name="Test", role=role))
    assert signup.status_code == 200
    assert signup.json()["token"]
    response = api.post("/api/auth/login", json=credentials)
    assert response.status_code == 200 and response.json()["token"]
    assert api.post("/api/auth/login", json=dict(credentials, password="wrong")).status_code == 401
    with sessions() as db:
        db.query(models.User).filter_by(role=role).one().password_hash = hash_password(role + "123")
        db.commit()
    assert api.post("/api/auth/login", json=dict(credentials, password=role + "123")).status_code == 403


def test_portal_link_without_email_round_trip(client):
    api, _, _ = client
    email = "person@example.test"
    patient = api.post("/api/auth/patient-register", json=dict(email=email, password="example-password")).json()
    headers = {"Authorization": "Bearer " + patient["token"]}
    identifier = api.get("/api/patient/link-status", headers=headers).json()["portal_id"]
    nurse = api.post("/api/auth/register", json=dict(role="nurse", name="Nurse", email="staff@example.test", password="example-password")).json()
    staff = {"Authorization": "Bearer " + nurse["token"]}
    record = dict(name="Person", patient_code="ID03", age=25, gender="Other", portal_email=email)
    result = api.post("/api/patients", headers=staff, json=record)
    assert result.status_code == 200
    path = "/api/patients/" + result.json()["id"] + "/portal-email"
    assert api.put(path, headers=staff, json=dict(email=email, portal_id="ABCD"*3)).status_code == 422
    assert not api.get("/api/patient/link-status", headers=headers).json()["linked"]
    assert api.put(path, headers=staff, json=dict(email=email, portal_id=identifier.lower())).status_code == 200
    assert api.get("/api/patient/me", headers=headers).json()["id"] == result.json()["id"]
