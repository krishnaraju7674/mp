from io import BytesIO
from pathlib import Path

import pymupdf
import pytesseract
from PIL import Image

from report_processing import _canonicalize, _feature_for_name, _measurement, extract_report


SAMPLE_REPORT = Path(__file__).parent / "fixtures" / "sample_sepsis_screening_report.pdf"


def test_sample_sepsis_screening_pdf_extracts_table_values_and_visit_time():
    result = extract_report(
        SAMPLE_REPORT.name,
        SAMPLE_REPORT.read_bytes(),
        "application/pdf",
    )

    measurements = {item["key"]: item for item in result["measurements"]}
    assert result["status"] == "review_required"
    assert result["report_date"] == "2026-10-31"
    assert result["ocr_used"] is False
    assert set(measurements) == {
        "hr", "spo2", "temp", "sbp", "map", "dbp", "resp_rate",
        "wbc", "lactate", "platelets", "creatinine", "bilirubin",
    }
    assert {
        key: item["normalized_value"]
        for key, item in measurements.items()
    } == {
        "hr": 108,
        "spo2": 94,
        "temp": 38.4,
        "sbp": 102,
        "map": 72,
        "dbp": 58,
        "resp_rate": 24,
        "wbc": 14.2,
        "lactate": 2.8,
        "platelets": 145,
        "creatinine": 1.3,
        "bilirubin": 1.1,
    }
    assert measurements["hr"]["unit"] == "bpm"
    assert measurements["wbc"]["unit"] == "10^3/µL"
    assert measurements["hr"]["timestamp"] == "2026-10-31 09:00"
    assert measurements["lactate"]["timestamp"] == "2026-10-31"
    assert all(item["normalized_value"] is not None for item in measurements.values())
    assert result["warnings"] == []
    assert "Fictional example for testing" in result["original_text"]


def test_image_ocr_extracts_supported_values_and_marks_them_for_review(monkeypatch):
    image_buffer = BytesIO()
    Image.new("RGB", (20, 20), "white").save(image_buffer, format="PNG")
    monkeypatch.setattr(
        pytesseract,
        "image_to_string",
        lambda image: "HR 82 bpm\nSpO2 97 %\nTemperature 38.2 °C",
    )

    result = extract_report("scan.png", image_buffer.getvalue(), "image/png")
    measurements = {item["key"]: item for item in result["measurements"]}

    assert result["ocr_used"] is True
    assert measurements["hr"]["normalized_value"] == 82
    assert measurements["spo2"]["normalized_value"] == 97
    assert measurements["temp"]["normalized_value"] == 38.2
    assert all(item["confidence"] == 0.55 for item in measurements.values())
    assert any("clinician review" in warning for warning in result["warnings"])
    assert "HR 82 bpm" in result["original_text"]


def test_scanned_pdf_ocr_extracts_text_when_tesseract_is_available(monkeypatch):
    document = pymupdf.open()
    document.new_page()
    pdf_content = document.tobytes()
    document.close()
    monkeypatch.setattr(
        pytesseract,
        "image_to_string",
        lambda image: "Heart rate 88 beats/min\nLactate 2.1 mmol/L",
    )

    result = extract_report("scanned.pdf", pdf_content, "application/pdf")
    measurements = {item["key"]: item for item in result["measurements"]}

    assert result["ocr_used"] is True
    assert measurements["hr"]["normalized_value"] == 88
    assert measurements["lactate"]["normalized_value"] == 2.1
    assert all(item["confidence"] == 0.55 for item in measurements.values())


def test_missing_or_unsupported_units_are_not_treated_as_zero():
    document = pymupdf.open()
    page = document.new_page()
    page.insert_text((72, 72), "Heart rate: 80")
    pdf_content = document.tobytes()
    document.close()

    result = extract_report("partial.pdf", pdf_content, "application/pdf")
    heart_rate = next(item for item in result["measurements"] if item["key"] == "hr")

    assert heart_rate["original_value"] == 80
    assert heart_rate["normalized_value"] is None
    assert any("unit is missing or unsupported" in warning for warning in result["warnings"])
    assert any("Missing required model measurements" in warning for warning in result["warnings"])


def test_censored_and_range_results_are_not_reduced_to_a_single_value():
    assert _measurement("lactate", "<2.0", "mmol/L", None, None, 1, "test") is None
    assert _measurement("sbp", "120/80", "mmHg", None, None, 1, "test") is None
    assert _measurement("wbc", "4.0-10.0", "10^3/µL", None, None, 1, "test") is None


def test_paragraph_pdf_extracts_bp_lactate_and_lab_units_without_guessing():
    document = pymupdf.open()
    page = document.new_page()
    page.insert_textbox(
        pymupdf.Rect(60, 60, 540, 300),
        "\n".join([
            "SBP: 102 mmHg",
            "Systolic BP 102 mmHg",
            "DBP: 58 mmHg",
            "Diastolic BP 58 mmHg",
            "Serum lactate: 2.8 mmol/L",
            "WBC: 14.2 ×10³/µL",
            "Platelet count: 145 K/µL",
        ]),
        fontsize=12,
    )
    pdf_content = document.tobytes()
    document.close()

    result = extract_report("paragraph-results.pdf", pdf_content, "application/pdf")
    measurements = {item["key"]: item for item in result["measurements"]}

    assert {
        key: measurements[key]["normalized_value"]
        for key in ("sbp", "dbp", "lactate", "wbc", "platelets")
    } == {
        "sbp": 102,
        "dbp": 58,
        "lactate": 2.8,
        "wbc": 14.2,
        "platelets": 145,
    }
    assert measurements["wbc"]["original_unit"] == "×10³/µL"
    assert measurements["wbc"]["unit"] == "10^3/µL"
    assert measurements["platelets"]["original_unit"] == "K/µL"
    assert measurements["platelets"]["unit"] == "10^3/µL"
    assert all(measurements[key]["confidence"] >= 0.7 for key in measurements)


def test_supported_wbc_and_platelet_unit_spellings_normalize_to_model_units():
    for unit in ("10^3/µL", "×10³/µL", "K/µL", "10^9/L"):
        assert _canonicalize("wbc", 14.2, unit) == (14.2, "10^3/µL")
        assert _canonicalize("platelets", 145, unit) == (145, "10^3/µL")
    assert _feature_for_name("PLT") == "platelets"
    assert _feature_for_name("systolic BP") == "sbp"
    assert _feature_for_name("diastolic BP") == "dbp"
    assert _feature_for_name("serum lactate") == "lactate"


def test_unknown_lab_units_remain_unusable_for_prediction():
    assert _canonicalize("wbc", 14.2, "cells/µL") == (None, None)


def test_current_report_paragraph_extracts_all_model_features_and_visit_datetime():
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

    result = extract_report("current-report.pdf", pdf_content, "application/pdf")
    measurements = {item["key"]: item for item in result["measurements"]}

    assert result["report_date"] == "2026-10-31T14:30:00"
    assert set(measurements) == {
        "age", "hr", "spo2", "temp", "sbp", "map", "dbp", "resp_rate",
        "wbc", "lactate", "platelets", "creatinine", "bilirubin",
    }
    assert {
        key: item["normalized_value"]
        for key, item in measurements.items()
    } == {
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
    assert measurements["creatinine"]["unit"] == "mg/dL"
    assert result["symptoms"] == []
    assert not any(item["name"].lower() in {"date", "time"} for item in result["other_findings"])


def test_report_symptoms_only_include_explicit_symptom_text():
    document = pymupdf.open()
    page = document.new_page()
    page.insert_textbox(
        pymupdf.Rect(60, 60, 540, 160),
        "HR: 132 bpm\nSymptoms: fever and shivering",
        fontsize=12,
    )
    pdf_content = document.tobytes()
    document.close()

    result = extract_report("symptom-report.pdf", pdf_content, "application/pdf")

    assert result["symptoms"] == [{
        "text": "fever and shivering",
        "source": "Document line 2",
    }]
