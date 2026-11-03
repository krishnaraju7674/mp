import csv
import io
import re
import unicodedata
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple


FEATURE_ALIASES = {
    "hr": ("hr", "heartrate", "heart rate", "pulse", "pulse rate"),
    "spo2": ("spo2", "o2sat", "oxygensaturation", "oxygen saturation"),
    "temp": ("temp", "temperature", "body temperature"),
    "sbp": ("sbp", "systolicbp", "systolic bp", "systolic blood pressure"),
    "map": ("map", "meanarterialpressure", "mean arterial pressure"),
    "dbp": ("dbp", "diastolicbp", "diastolic bp", "diastolic blood pressure"),
    "resp_rate": ("resp", "rr", "resprate", "respiratoryrate", "respiratory rate"),
    "wbc": ("wbc", "whitebloodcellcount", "white blood cell count", "leukocytes"),
    "lactate": ("lactate", "serum lactate", "lacticacid", "lactic acid"),
    "platelets": ("platelets", "plateletcount", "platelet count", "plt", "platelet"),
    "creatinine": (
        "creatinine", "creat", "serum creatinine", "creatinine serum",
        "creatinine level", "serum creat",
    ),
    "bilirubin": ("bilirubin", "bilirubintotal", "total bilirubin", "bilirubin total"),
    "age": ("age", "patientage", "patient age"),
}
LABELS = {
    "hr": "Heart rate",
    "spo2": "Oxygen saturation",
    "temp": "Temperature",
    "sbp": "Systolic blood pressure",
    "map": "Mean arterial pressure",
    "dbp": "Diastolic blood pressure",
    "resp_rate": "Respiratory rate",
    "wbc": "White blood cell count",
    "lactate": "Lactate",
    "platelets": "Platelets",
    "creatinine": "Creatinine",
    "bilirubin": "Total bilirubin",
    "age": "Age",
}
CANONICAL_UNITS = {
    "hr": "bpm",
    "spo2": "%",
    "temp": "°C",
    "sbp": "mmHg",
    "map": "mmHg",
    "dbp": "mmHg",
    "resp_rate": "breaths/min",
    "wbc": "10^3/µL",
    "lactate": "mmol/L",
    "platelets": "10^3/µL",
    "creatinine": "mg/dL",
    "bilirubin": "mg/dL",
    "age": "years",
}
NUMBER_PATTERN = re.compile(r"[-+]?(?:\d+(?:\.\d*)?|\.\d+)")
UNIT_IN_HEADER = re.compile(r"\(([^)]{1,32})\)")
REPORT_DATE_VALUE = (
    r"\d{4}-\d{1,2}-\d{1,2}"
    r"|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}"
    r"|\d{1,2}[-/ ][A-Za-z]{3,9}[-/ ]\d{4}"
    r"|\d{1,2}[/-]\d{1,2}[/-]\d{4}"
)
REPORT_DATE_PATTERN = re.compile(
    rf"^\s*(?:report\s+date|visit\s+date|date\s+of\s+visit|collection\s+date|service\s+date|date)\s*:?\s*"
    rf"(?P<date>{REPORT_DATE_VALUE})(?:\s+(?P<time>\d{{1,2}}:\d{{2}}(?:\s*:\s*\d{{2}})?\s*[AP]M?))?\b",
    re.IGNORECASE | re.MULTILINE,
)
REPORT_TIME_PATTERN = re.compile(
    r"^\s*(?:report\s+time|visit\s+time|collection\s+time|time)\s*:?\s*"
    r"(?P<time>\d{1,2}:\d{2}(?:\s*:\s*\d{2})?\s*[AP]M?)\s*$",
    re.IGNORECASE | re.MULTILINE,
)
SYMPTOM_LINE_PATTERN = re.compile(
    r"^\s*(?:symptoms?|presenting\s+complaint|chief\s+complaint|reported\s+symptoms?)\s*:?\s*(.+?)\s*$",
    re.IGNORECASE,
)
TEXT_RESULT_PATTERN = re.compile(
    r"^\s*([A-Za-z][A-Za-z0-9 /_-]{1,60}?)\s*(?:\(([^)]{1,32})\))?\s*[:=]\s*"
    r"([-+]?(?:\d+(?:\.\d*)?|\.\d+))\s*([A-Za-z%µμ°�×³⁹/^0-9._-]*)",
    re.IGNORECASE,
)


def _key(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", value.lower())


_ALIAS_LOOKUP = {
    _key(alias): feature
    for feature, aliases in FEATURE_ALIASES.items()
    for alias in aliases
}


def _feature_for_name(value: str) -> Optional[str]:
    name = value.strip()
    name = UNIT_IN_HEADER.sub("", name).strip()
    exact_match = _ALIAS_LOOKUP.get(_key(name))
    if exact_match:
        return exact_match
    for parenthetical in re.findall(r"\(([^)]{1,40})\)", name):
        parenthetical_match = _ALIAS_LOOKUP.get(_key(parenthetical))
        if parenthetical_match:
            return parenthetical_match
    return None


def _canonicalize(feature: str, value: float, unit: Optional[str]) -> Tuple[Optional[float], Optional[str]]:
    if not unit:
        return None, None
    normalized_unit = unit.strip().lower().replace("³", "^3").replace("⁹", "^9")
    normalized_unit = unicodedata.normalize("NFKC", normalized_unit)
    normalized_unit = (
        normalized_unit.replace("×", "x")
        .replace("μ", "µ")
        .replace("�", "µ")
    )
    normalized_unit = re.sub(r"\s+", "", normalized_unit)
    if feature == "temp":
        if normalized_unit in {"c", "°c", "celsius", "degc", "µc"}:
            return value, "°C"
        if normalized_unit in {"f", "°f", "fahrenheit", "degf"}:
            return (value - 32) * 5 / 9, "°C"
    elif feature in {"sbp", "map", "dbp"} and normalized_unit in {"mmhg", "mm[Hg]".lower()}:
        return value, "mmHg"
    elif feature == "hr" and normalized_unit in {"bpm", "beat/min", "beats/min", "b/min"}:
        return value, "bpm"
    elif feature == "spo2" and normalized_unit in {"%", "percent", "pct"}:
        return value, "%"
    elif feature == "resp_rate" and normalized_unit in {"breaths/min", "breath/min", "br/min", "rpm"}:
        return value, "breaths/min"
    elif feature in {"wbc", "platelets"}:
        normalized_unit = re.sub(r"^x(?=10\^)", "", normalized_unit)
        if normalized_unit in {"10^3/µl", "10^3/ul", "10^9/l", "k/µl", "k/ul"}:
            return value, CANONICAL_UNITS[feature]
    elif feature == "lactate":
        if normalized_unit in {"mmol/l", "mmolperliter"}:
            return value, "mmol/L"
        if normalized_unit in {"mg/dl", "mgperdl"}:
            return value * 0.111, "mmol/L"
    elif feature == "creatinine":
        if normalized_unit in {"mg/dl", "mgperdl"}:
            return value, "mg/dL"
        if normalized_unit in {"µmol/l", "umol/l", "micromol/l"}:
            return value / 88.4, "mg/dL"
    elif feature == "bilirubin":
        if normalized_unit in {"mg/dl", "mgperdl"}:
            return value, "mg/dL"
        if normalized_unit in {"µmol/l", "umol/l", "micromol/l"}:
            return value / 17.1, "mg/dL"
    elif feature == "age" and normalized_unit in {"y", "yr", "yrs", "year", "years"}:
        return value, "years"
    return None, None


def _measurement(
    feature: str,
    raw_value: str,
    unit: Optional[str],
    reference_range: Optional[str],
    collection_date: Optional[str],
    confidence: float,
    source: str,
    timestamp: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    if re.search(r"(?:[<>≤≥~]\s*[-+]?\d|[-+]?\d+(?:\.\d+)?\s*(?:-|/|to)\s*[-+]?\d)", raw_value, re.IGNORECASE):
        return None
    match = NUMBER_PATTERN.search(raw_value)
    if not match:
        return None
    original_value = float(match.group(0))
    normalized_value, normalized_unit = _canonicalize(feature, original_value, unit)
    return {
        "id": f"{feature}:{source}",
        "key": feature,
        "label": LABELS[feature],
        "original_value": original_value,
        "normalized_value": normalized_value,
        "original_unit": unit.strip() if unit else None,
        "unit": normalized_unit or (unit.strip() if unit else None),
        "reference_range": reference_range.strip() if reference_range else None,
        "collection_date": collection_date.strip() if collection_date else None,
        "confidence": confidence,
        "source": source,
        "timestamp": timestamp.strip() if timestamp else None,
    }


def _csv_measurements(content: bytes) -> List[Dict[str, Any]]:
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ValueError("CSV reports must use UTF-8 text encoding.") from exc
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise ValueError("The CSV report must include a header row.")
    headers = [header.strip() if header else "" for header in reader.fieldnames]
    lower_headers = {_key(header): header for header in headers}
    value_header = next(
        (lower_headers[name] for name in ("value", "result", "measurement", "reading") if name in lower_headers),
        None,
    )
    name_header = next(
        (lower_headers[name] for name in ("test", "analyte", "name", "parameter", "measurementname") if name in lower_headers),
        None,
    )
    unit_header = next(
        (lower_headers[name] for name in ("unit", "units") if name in lower_headers),
        None,
    )
    reference_header = next(
        (lower_headers[name] for name in ("referencerange", "range", "normalrange") if name in lower_headers),
        None,
    )
    date_header = next(
        (lower_headers[name] for name in ("collectiondate", "date", "timestamp", "reportdate") if name in lower_headers),
        None,
    )

    extracted: List[Dict[str, Any]] = []
    for row in reader:
        if value_header and name_header:
            feature = _feature_for_name(row.get(name_header, ""))
            if not feature:
                continue
            measurement = _measurement(
                feature,
                row.get(value_header, ""),
                row.get(unit_header, "") if unit_header else None,
                row.get(reference_header, "") if reference_header else None,
                row.get(date_header, "") if date_header else None,
                1.0,
                f"CSV row {reader.line_num}",
            )
            if measurement:
                extracted.append(measurement)
            continue

        for header in headers:
            feature = _feature_for_name(header)
            if not feature:
                continue
            unit_match = UNIT_IN_HEADER.search(header)
            unit = unit_match.group(1) if unit_match else (
                row.get(unit_header, "") if unit_header else None
            )
            measurement = _measurement(
                feature,
                row.get(header, ""),
                unit,
                row.get(reference_header, "") if reference_header else None,
                row.get(date_header, "") if date_header else None,
                1.0,
                f"CSV row {reader.line_num}",
            )
            if measurement:
                extracted.append(measurement)
    return extracted


def _csv_other_findings(content: bytes) -> List[Dict[str, Optional[str]]]:
    reader = csv.DictReader(io.StringIO(content.decode("utf-8-sig")))
    if not reader.fieldnames:
        return []
    headers = [header.strip() if header else "" for header in reader.fieldnames]
    normalized_headers = {_key(header): header for header in headers}
    name_header = next(
        (normalized_headers[name] for name in ("test", "analyte", "name", "parameter", "measurementname") if name in normalized_headers),
        None,
    )
    value_header = next(
        (normalized_headers[name] for name in ("value", "result", "measurement", "reading") if name in normalized_headers),
        None,
    )
    unit_header = next(
        (normalized_headers[name] for name in ("unit", "units") if name in normalized_headers),
        None,
    )
    reference_header = next(
        (normalized_headers[name] for name in ("referencerange", "range", "normalrange") if name in normalized_headers),
        None,
    )
    date_header = next(
        (normalized_headers[name] for name in ("collectiondate", "date", "timestamp", "reportdate") if name in normalized_headers),
        None,
    )

    findings: List[Dict[str, Optional[str]]] = []
    for row_number, row in enumerate(reader, start=2):
        if name_header and value_header:
            name = (row.get(name_header) or "").strip()
            raw_value = (row.get(value_header) or "").strip()
            if name and raw_value and not _feature_for_name(name):
                findings.append({
                    "name": name[:120],
                    "value": raw_value[:120],
                    "unit": ((row.get(unit_header) or "").strip() or None) if unit_header else None,
                    "reference_range": ((row.get(reference_header) or "").strip() or None) if reference_header else None,
                    "collection_date": ((row.get(date_header) or "").strip() or None) if date_header else None,
                    "source": f"CSV row {row_number}",
                })
        elif not name_header and not value_header:
            for header in headers:
                if not header or _feature_for_name(header):
                    continue
                raw_value = (row.get(header) or "").strip()
                if raw_value and NUMBER_PATTERN.search(raw_value):
                    unit_match = UNIT_IN_HEADER.search(header)
                    findings.append({
                        "name": UNIT_IN_HEADER.sub("", header).strip()[:120],
                        "value": raw_value[:120],
                        "unit": unit_match.group(1) if unit_match else None,
                        "reference_range": None,
                        "collection_date": None,
                        "source": f"CSV row {row_number}",
                    })
                if len(findings) >= 200:
                    return findings
        if len(findings) >= 200:
            return findings
    return findings


def _text_other_findings(text: str) -> List[Dict[str, Optional[str]]]:
    findings: List[Dict[str, Optional[str]]] = []
    for line_number, line in enumerate(text.splitlines(), start=1):
        match = TEXT_RESULT_PATTERN.match(line)
        if not match or _feature_for_name(match.group(1)):
            continue
        if _key(match.group(1)) in {
            "date", "dateofvisit", "visitdate", "reportdate", "collectiondate",
            "servicedate", "time", "timeofday", "visittime", "collectiontime",
            "symptom", "symptoms", "presentingcomplaint", "chiefcomplaint",
            "reportedsymptoms",
        }:
            continue
        findings.append({
            "name": match.group(1).strip()[:120],
            "value": match.group(3).strip()[:120],
            "unit": (match.group(4) or match.group(2) or "").strip() or None,
            "reference_range": None,
            "collection_date": None,
            "source": f"Document line {line_number}",
        })
        if len(findings) >= 200:
            break
    return findings


def _parse_report_date(value: str) -> Optional[str]:
    cleaned = re.sub(r"\s+", " ", value.strip()).strip(" .,:;")
    for pattern in (
        "%Y-%m-%d",
        "%d %b %Y",
        "%d %B %Y",
        "%d-%b-%Y",
        "%d-%B-%Y",
        "%d/%m/%Y",
        "%d-%m-%Y",
        "%m/%d/%Y",
    ):
        try:
            return datetime.strptime(cleaned, pattern).date().isoformat()
        except ValueError:
            continue
    return None


def _report_datetime(text: str) -> Optional[str]:
    date_match = REPORT_DATE_PATTERN.search(text)
    if not date_match:
        return None
    parsed_date = _parse_report_date(date_match.group("date"))
    if not parsed_date:
        return None
    time_value = date_match.group("time")
    if not time_value:
        time_match = REPORT_TIME_PATTERN.search(text)
        time_value = time_match.group("time") if time_match else None
    if not time_value:
        return parsed_date
    cleaned_time = re.sub(r"\s+", " ", time_value.strip()).upper()
    parsed_time = None
    for pattern in ("%I:%M %p", "%I:%M:%S %p", "%H:%M", "%H:%M:%S"):
        try:
            parsed_time = datetime.strptime(cleaned_time, pattern).time()
            break
        except ValueError:
            continue
    if not parsed_time:
        return parsed_date
    return datetime.combine(datetime.fromisoformat(parsed_date).date(), parsed_time).isoformat(timespec="seconds")


def _text_symptoms(text: str) -> List[Dict[str, str]]:
    symptoms: List[Dict[str, str]] = []
    for line_number, line in enumerate(text.splitlines(), start=1):
        match = SYMPTOM_LINE_PATTERN.match(line)
        if not match:
            continue
        documented_text = match.group(1).strip().rstrip(" .;")
        if not documented_text or re.fullmatch(
            r"(?:none|none documented|nil|n/?a|no symptoms?(?: reported| documented)?|not documented)",
            documented_text,
            re.IGNORECASE,
        ):
            continue
        symptoms.append({
            "text": documented_text[:500],
            "source": f"Document line {line_number}",
        })
    return symptoms[:50]


def _table_measurements(document: Any, confidence: float) -> Tuple[List[Dict[str, Any]], List[Dict[str, Optional[str]]], List[str]]:
    measurements: List[Dict[str, Any]] = []
    other_findings: List[Dict[str, Optional[str]]] = []
    warnings: List[str] = []

    try:
        import pymupdf
    except ImportError as exc:
        raise RuntimeError("PDF table extraction requires PyMuPDF.") from exc

    for page_number, page in enumerate(document, start=1):
        try:
            tables = page.find_tables().tables
        except (AttributeError, RuntimeError) as exc:
            warnings.append(f"Could not inspect tables on PDF page {page_number}: {exc}")
            continue
        for table_number, table in enumerate(tables, start=1):
            rows = table.rows
            if not rows:
                continue
            text_rows = [
                [
                    page.get_text("text", clip=pymupdf.Rect(cell), sort=True).strip()
                    if cell else ""
                    for cell in row.cells
                ]
                for row in rows
            ]
            header_row_index = None
            columns: Dict[str, int] = {}
            for row_index, row in enumerate(text_rows[:3]):
                normalized = [_key(cell) for cell in row]
                label_column = next(
                    (i for i, value in enumerate(normalized)
                     if value in {"measurement", "test", "analyte", "name", "parameter", "observation"}),
                    None,
                )
                value_column = next(
                    (i for i, value in enumerate(normalized)
                     if value in {"result", "value", "reading", "measurementvalue"}),
                    None,
                )
                if label_column is None or value_column is None:
                    continue
                columns = {"label": label_column, "value": value_column}
                for key, aliases in {
                    "unit": {"unit", "units"},
                    "date": {"date", "collectiondate", "reportdate", "visitdate"},
                    "time": {"time", "collectiontime", "timestamp", "datetime"},
                    "reference": {"referencerange", "normalrange", "range"},
                }.items():
                    column = next((i for i, value in enumerate(normalized) if value in aliases), None)
                    if column is not None:
                        columns[key] = column
                header_row_index = row_index
                break

            if header_row_index is None:
                continue
            for row_index, row in enumerate(text_rows[header_row_index + 1:], start=header_row_index + 2):
                def cell_value(column_name: str) -> str:
                    column = columns.get(column_name)
                    return row[column].strip() if column is not None and column < len(row) else ""

                label = cell_value("label")
                raw_value = cell_value("value")
                if not label or not raw_value:
                    continue
                unit = cell_value("unit")
                row_date = cell_value("date")
                row_time = cell_value("time")
                feature = _feature_for_name(label)
                source = f"PDF page {page_number}, table {table_number}, row {row_index}"
                if not feature:
                    if NUMBER_PATTERN.search(raw_value):
                        other_findings.append({
                            "name": label[:120],
                            "value": raw_value[:120],
                            "unit": unit or None,
                            "reference_range": cell_value("reference") or None,
                            "collection_date": row_date or None,
                            "source": source,
                        })
                    continue
                measurement = _measurement(
                    feature,
                    raw_value,
                    unit or None,
                    cell_value("reference") or None,
                    row_date or None,
                    confidence,
                    source,
                    row_time or None,
                )
                if measurement:
                    measurements.append(measurement)
                else:
                    warnings.append(f"{source}: no unambiguous numeric value was extracted for {LABELS[feature]}.")
    return measurements, other_findings, warnings


def _report_date(text: str, measurements: List[Dict[str, Any]]) -> Optional[str]:
    explicit_date = _report_datetime(text)
    if explicit_date:
        return explicit_date
    dates = {
        parsed
        for item in measurements
        if item.get("collection_date")
        if (parsed := _parse_report_date(item["collection_date"]))
    }
    return next(iter(dates)) if len(dates) == 1 else None


def _document_text(content: bytes, content_type: str) -> Tuple[str, bool, List[str]]:
    warnings: List[str] = []
    try:
        import pymupdf
        from PIL import Image
        import pytesseract
    except ImportError as exc:
        raise RuntimeError(
            "PDF and image extraction dependencies are unavailable. Install the backend requirements."
        ) from exc

    if content_type == "application/pdf":
        try:
            document = pymupdf.open(stream=content, filetype="pdf")
        except pymupdf.FileDataError as exc:
            raise ValueError("The PDF file is malformed or unreadable.") from exc
        text_parts = []
        ocr_used = False
        for page_number, page in enumerate(document, start=1):
            page_text = page.get_text("text", sort=True).strip()
            text_parts.append(page_text)
            needs_ocr = not page_text or (
                bool(page.get_images(full=True)) and len(page_text) < 80
            )
            if not needs_ocr:
                continue
            ocr_used = True
            pixmap = page.get_pixmap(dpi=250, alpha=False)
            image = Image.open(io.BytesIO(pixmap.tobytes("png"))).convert("RGB")
            try:
                ocr_text = pytesseract.image_to_string(image)
            except pytesseract.TesseractNotFoundError:
                warnings.append(
                    f"OCR is unavailable on PDF page {page_number} because the Tesseract executable is not installed."
                )
                continue
            except pytesseract.TesseractError as exc:
                warnings.append(f"OCR failed on PDF page {page_number}: {exc}")
                continue
            if ocr_text.strip():
                text_parts.append(ocr_text.strip())
            else:
                warnings.append(f"OCR did not extract readable text from PDF page {page_number}.")
        return "\n".join(part for part in text_parts if part), ocr_used, warnings

    try:
        image = Image.open(io.BytesIO(content))
    except OSError as exc:
        raise ValueError("The image file is malformed or unreadable.") from exc
    try:
        text = pytesseract.image_to_string(image.convert("RGB"))
    except pytesseract.TesseractNotFoundError:
        return "", True, ["OCR is unavailable because the Tesseract executable is not installed."]
    except pytesseract.TesseractError as exc:
        return "", True, [f"OCR failed for the image: {exc}"]
    if not text.strip():
        warnings.append("OCR did not extract readable text from the image.")
    return text, True, warnings


def _text_measurements(text: str, confidence: float) -> List[Dict[str, Any]]:
    extracted: List[Dict[str, Any]] = []
    for line_number, line in enumerate(text.splitlines(), start=1):
        match = TEXT_RESULT_PATTERN.match(line)
        if match:
            feature = _feature_for_name(match.group(1))
            raw_value = match.group(3)
            unit = match.group(4) or match.group(2)
        else:
            feature = None
            raw_value = ""
            unit = None
            for candidate, aliases in FEATURE_ALIASES.items():
                for alias in sorted(aliases, key=len, reverse=True):
                    alias_pattern = r"[\s/_-]*".join(
                        re.escape(part) for part in re.split(r"[\s/_-]+", alias.strip())
                    )
                    result_match = re.match(
                        rf"^\s*{alias_pattern}(?:\s*\([^)]*\))?\s*(?:[:=]\s*|\s+)"
                        r"([-+]?(?:\d+(?:\.\d*)?|\.\d+))\s*"
                        r"([A-Za-z%µμ°�×³⁹/^0-9._-]*)",
                        line,
                        re.IGNORECASE,
                    )
                    if result_match:
                        feature = candidate
                        raw_value = result_match.group(1)
                        unit = result_match.group(2) or None
                        break
                if feature:
                    break
        if not feature:
            continue
        time_match = re.search(r"\b(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?\b", line)
        measurement = _measurement(
            feature,
            raw_value,
            unit,
            None,
            None,
            confidence,
            f"Document line {line_number}",
            time_match.group(0) if time_match else None,
        )
        if measurement:
            extracted.append(measurement)
    return extracted


def _result_warnings(measurements: List[Dict[str, Any]]) -> List[str]:
    grouped: Dict[str, List[Dict[str, Any]]] = {}
    for measurement in measurements:
        grouped.setdefault(measurement["key"], []).append(measurement)
    warnings = []
    for feature, results in grouped.items():
        if len(results) < 2:
            continue
        values = {
            (item.get("normalized_value"), item.get("unit"), item.get("collection_date"))
            for item in results
        }
        if len(values) == 1:
            warnings.append(f"Repeated {LABELS[feature]} results were found; review for duplicate entries.")
        elif len({(value, unit) for value, unit, _ in values}) > 1:
            warnings.append(f"Conflicting {LABELS[feature]} results were found; review their dates and units.")
    return warnings


def _deduplicate_measurements(measurements: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    unique: Dict[Tuple[Any, ...], Dict[str, Any]] = {}
    for measurement in measurements:
        key = (
            measurement["key"],
            measurement["original_value"],
            measurement["collection_date"],
            measurement.get("timestamp"),
        )
        current = unique.get(key)
        if current is None or (
            measurement["normalized_value"] is not None,
            measurement["confidence"],
        ) > (
            current["normalized_value"] is not None,
            current["confidence"],
        ):
            unique[key] = measurement
    return list(unique.values())


def _date_stamp_measurements(measurements: List[Dict[str, Any]], report_date: Optional[str]) -> None:
    report_date_only = report_date[:10] if report_date else None
    has_report_time = bool(report_date and len(report_date) > 10)
    for measurement in measurements:
        if not measurement.get("collection_date") and report_date_only:
            measurement["collection_date"] = report_date_only
        measurement_date = measurement.get("collection_date")
        timestamp = measurement.get("timestamp")
        if timestamp and measurement_date and not re.search(r"\d{4}-\d{2}-\d{2}", timestamp):
            measurement["timestamp"] = (
                report_date if has_report_time else f"{measurement_date} {timestamp}"
            )
        elif not timestamp and measurement_date:
            measurement["timestamp"] = report_date if has_report_time else measurement_date


def _measurement_quality_warnings(
    measurements: List[Dict[str, Any]],
    prior_warnings: List[str],
) -> List[str]:
    warnings = list(prior_warnings)
    warnings.extend(_result_warnings(measurements))
    for measurement in measurements:
        if measurement["normalized_value"] is None:
            warnings.append(
                f"{measurement['label']} was extracted as {measurement['original_value']} "
                f"{measurement['original_unit'] or '(unit not stated)'} but its unit is missing "
                "or unsupported; it cannot be used for model analysis until reviewed."
            )
        if "�" in (measurement.get("original_unit") or ""):
            warnings.append(
                f"{measurement['label']} unit contains an unreadable PDF character; verify the source unit "
                "even though a compatible unit was inferred."
            )
        if measurement["confidence"] < 0.7:
            warnings.append(
                f"{measurement['label']} has uncertain OCR/text extraction and requires clinician confirmation."
            )

    required_features = (
        "hr", "spo2", "temp", "sbp", "map", "dbp", "resp_rate", "wbc",
        "lactate", "platelets", "creatinine", "bilirubin",
    )
    normalized_features = {
        measurement["key"]
        for measurement in measurements
        if measurement["normalized_value"] is not None
        and measurement["unit"] == CANONICAL_UNITS.get(measurement["key"])
    }
    missing = [LABELS[feature] for feature in required_features if feature not in normalized_features]
    if missing:
        warnings.append(
            "Missing required model measurements: "
            + ", ".join(missing)
            + ". No prediction will be generated from missing values."
        )
    return list(dict.fromkeys(warnings))


def extract_report(
    filename: str,
    content: bytes,
    content_type: str,
) -> Dict[str, Any]:
    extension = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""
    if extension == "csv" and content_type == "text/csv":
        measurements = _csv_measurements(content)
        other_findings = _csv_other_findings(content)
        report_date = _report_date("", measurements)
        _date_stamp_measurements(measurements, report_date)
        collection_dates = {item["collection_date"] for item in measurements if item.get("collection_date")}
        warnings = _result_warnings(measurements)
        if len(collection_dates) > 1:
            warnings.append("Multiple collection dates were found; no single visit date was assigned.")
        if other_findings:
            warnings.append(
                "Additional unclassified test results were extracted; they are not model inputs and require clinician review."
            )
        warnings = _measurement_quality_warnings(measurements, warnings)
        return {
            "measurements": measurements,
            "other_findings": other_findings,
            "symptoms": [],
            "status": "review_required" if measurements else "no_supported_values",
            "warnings": warnings if measurements else warnings + ["No supported clinical measurements were found in the CSV."],
            "ocr_used": False,
            "report_date": report_date,
            "original_text": content.decode("utf-8-sig"),
        }

    text, ocr_used, warnings = _document_text(content, content_type)
    table_measurements: List[Dict[str, Any]] = []
    table_findings: List[Dict[str, Optional[str]]] = []
    if extension == "pdf":
        try:
            import pymupdf
            document = pymupdf.open(stream=content, filetype="pdf")
            table_measurements, table_findings, table_warnings = _table_measurements(
                document,
                0.55 if ocr_used else 0.9,
            )
            document.close()
            warnings.extend(table_warnings)
        except pymupdf.FileDataError as exc:
            raise ValueError("The PDF file is malformed or unreadable.") from exc
    line_measurements = _text_measurements(text, 0.55 if ocr_used else 0.8)
    measurements = _deduplicate_measurements(table_measurements + line_measurements)
    other_findings = table_findings + _text_other_findings(text)
    symptoms = _text_symptoms(text)
    if other_findings:
        warnings.append(
            "Additional unclassified test results were extracted; they are not model inputs and require clinician review."
        )
    report_date = _report_date(text, measurements)
    _date_stamp_measurements(measurements, report_date)
    if ocr_used:
        warnings.append("OCR-extracted values require clinician review before analysis.")
    warnings = _measurement_quality_warnings(measurements, warnings)
    if not text:
        warnings.append("No PDF text could be extracted; OCR may be unavailable or unreadable.")
    if len(text) > 100_000:
        text = text[:100_000]
        warnings.append("Extracted text was truncated at 100,000 characters for safe display.")
    return {
        "measurements": measurements,
        "other_findings": other_findings,
        "symptoms": symptoms,
        "status": "review_required" if measurements else (
            "ocr_unavailable" if not text and warnings else "no_supported_values"
        ),
        "warnings": warnings if measurements else warnings + ["No supported clinical measurements were extracted."],
        "ocr_used": ocr_used,
        "report_date": report_date,
        "original_text": text,
    }
