# Early Sepsis CDSS

Existing React/TypeScript + Vite frontend and FastAPI/SQLAlchemy backend for patient records, clinician-entered observations, research-model experimentation, and reporting.

## PhysioNet Challenge 2019 model pipeline

The backend accepts locally downloaded `.psv` patient files from the official [PhysioNet/Computing in Cardiology Challenge 2019 dataset](https://physionet.org/content/challenge-2019/1.0.0/). Cite Reyna et al. (2019), version 1.0.0, DOI `10.13026/v64v-d857`. Follow the access and reuse terms displayed on the official PhysioNet project page. The application does not download data or create substitute patients. This working checkout currently contains the `physionet2019-logistic-v1` artifact under `backend/model_artifacts/physionet2019`; model artifacts are ignored by Git, so a fresh clone may not include it. If the artifact is absent, predictions remain unavailable until an authorized artifact is installed or training completes.

Each `.psv` contains one patient with hourly rows. Training uses the official `SepsisLabel` values exactly as provided; labels are not regenerated or shifted a second time. The challenge frames early prediction six hours before clinical sepsis prediction. This is a benchmark label-classification task, not retrospective diagnosis and not a clinically validated risk estimate. An explicit calendar timestamp is not present in the hourly files, so the source row order is preserved as the within-patient hour order.

The reproducible baseline is class-weighted scikit-learn Logistic Regression with a median imputer and standard scaler. The patient-level split is stratified by whether each patient has any positive label; all rows from a patient remain in the same 70/15/15 train/validation/test partition. Imputation is fitted on training rows only. The fixed classification threshold is 0.5. The selected feature subset maps to existing app inputs:

```text
HR,O2Sat,Temp,SBP,MAP,DBP,Resp,WBC,Lactate,Platelets,Creatinine,Bilirubin_total,Age,SepsisLabel
```

Challenge Lactate values are converted from mg/dL to mmol/L to match the existing clinical-entry API. Other challenge fields not collected by the app are not used. Unsupported app inputs such as urine output and additional labs do not influence this model. Blank feature values are imputed using training-partition medians. Invalid non-numeric values, non-binary labels, missing required columns, schema-inconsistent files, and directories without patient files cause actionable errors. Exact duplicate hourly rows are counted in the quality summary but retained because the source has no explicit timestamps to distinguish repeated observations from accidental duplication. All-feature-missing rows are excluded and counted; row order remains intact for retained observations.

Metrics on validation and held-out test patients include AUROC, PR-AUC, sensitivity, specificity, precision, recall, F1, accuracy, Brier score, log loss, and confusion counts. Undefined AUROC/PR-AUC values are reported as unavailable with warnings. Brier score and log loss are calibration-sensitive metrics, not a claim that probabilities are clinically calibrated. Positive-class SHAP contributions are expressed in log-odds and checked for additivity; they are model explanations, not clinical effects.

Training is performed on the backend host's configured data directory. Generated model artifacts and local dataset files are ignored by Git.

## Local setup

### Supabase Auth and report storage

FastAPI reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the root `.env` or process environment. Set `SUPABASE_SERVICE_ROLE_KEY` server-side and create a **private** bucket named `cdss-private-reports`. Restart FastAPI and Vite after changes. The legacy `supabase/migration.sql` is unnecessary for this setup and grants broad table access.

New users register through FastAPI with Supabase Auth. The app stores the Supabase UUID as the local profile ID, keeps roles and patient links in SQLAlchemy, and issues its own 30-minute session after authentication. Email confirmation follows the Supabase project setting. Allow the frontend origin in the project's Auth redirect URLs for recovery links. Existing local users continue using local credentials. Supabase recovery applies only to cloud accounts.

New report files go to the private bucket. Existing files remain readable from disk. Report metadata, clinical records, and permissions still require the original application database. Back up both the database and local report directory. The health endpoint shows the selected providers. For a fully local development instance set `CDSS_SUPABASE=off` in the FastAPI environment.

### Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt

$env:DATASET_UPLOAD_TOKEN = python -c "import secrets; print(secrets.token_urlsafe(32))"

# Create the first administrator interactively (password is not echoed).
python create_admin.py

uvicorn main:app --reload --port 8000
```

For the Supabase session pooler, set `DATABASE_URL` in `backend/.env` with a percent-encoded password. A process environment value takes precedence. The application uses the private `cdss` schema over TLS. To initialize a new empty target from SQLite, stop writes and run `python migrate_sqlite.py` from `backend` before starting the API. This creates a local backup, hashes legacy plaintext passwords and verifies the copied rows before committing. Existing report files stay at their stored paths.

Without a database URL the backend uses `backend/sepsis_cdss.db`, regardless of the working directory. `DATABASE_URL` can be set to a SQLite or PostgreSQL SQLAlchemy URL. Authentication works without a signing-key setup step: the backend creates a random key in `backend/.auth_secret_key` on first use and reuses it across restarts. Keep this file private and persistent; deleting it invalidates active sessions. For multi-instance deployments, configure the same `AUTH_SECRET_KEY` (at least 32 characters) on every instance. Clinician registration does not require a separate registration token, but in local-only mode only one active doctor and one active nurse account can exist at a time; disabled historical accounts cannot log in. Dataset training uploads require `DATASET_UPLOAD_TOKEN`. Access tokens are issued for 30 minutes. `FRONTEND_ORIGINS` may be set to a comma-separated allowlist; local Vite origins are the development default. Do not expose the development server or secrets on a public network.

Set `PHYSIONET_2019_DATA_DIR` to the extracted official training folder. The default is `backend/data/physionet2019`. Set `SEPSIS_MODEL_DIR` to change the generated artifact directory; the default is `backend/model_artifacts/physionet2019`. `SEPSIS_MODEL_PATH` optionally selects one explicit artifact path for loading/training.

The frontend stores its access token in browser `localStorage`. This is not suitable production protection for PHI; use an appropriately secured deployment and session design before handling real patient data. The application has not undergone security or privacy certification.

Patients can register with email and password before or after staff create their record. Staff enter a unique patient portal email at creation or in Clinical Reports. New patients verify their mailbox using the Supabase email link in the same browser. Set PATIENT_PORTAL_URL to the frontend origin (default http://localhost:3000/) and allow it in Supabase Auth redirects. Configure email delivery for patient addresses. Each verified account can link to only one record. Existing links are preserved. Administrators assign doctors and nurses to each patient from Administration → Patient care-team assignments; creating a patient while signed in as a doctor or nurse assigns that creator automatically. Older patient records are not automatically exposed to clinicians and must be assigned by an administrator. Patient and clinician access is enforced by the API, not only by frontend navigation.

### Medical report upload and analysis

Doctors and nurses can open **Symptom Analysis** and **Clinical Reports** as separate sidebar destinations; both use the selected patient and can also be opened from patient details. The authenticated API accepts PDF, JPG, PNG, and UTF-8 CSV reports up to 20 MB:

- `POST /api/patients/{patient_id}/reports` uploads and extracts supported values.
- `GET /api/patients/{patient_id}/reports` lists reports for an assigned patient; linked patients can view their own, and administrators can access all.
- `PUT /api/reports/{report_id}/measurements` records reviewed values with explicit units.
- `POST /api/reports/{report_id}/analyze` checks required model inputs and, when eligible, calls the persisted model and its genuine SHAP explainer.
- `GET /api/reports/{report_id}/file` downloads the source file after authorization.

Structured CSV and text-based PDFs, including table layouts, are parsed for explicitly named supported measurements. The extractor recognizes common vital-sign and laboratory labels, normalizes compatible units to the existing model inputs, records report/visit dates and measurement times when present, and retains the extracted source text for review. Missing or unsupported units and missing model inputs are reported explicitly; values are never filled with zero. Scanned PDFs and image reports use Tesseract OCR if the executable is installed on the backend host and available on `PATH`; install the Tesseract system executable in addition to the Python `pytesseract` package. If it is unavailable, the upload is retained with an OCR warning and no OCR-derived measurements are fabricated. OCR values are marked for human review. Extraction handles model measurements, not reliable patient identity matching, symptoms, diagnoses, prescriptions, or medication histories. The patient's age is taken from the existing patient record. Only compatible normalized units are used in the basic latest-two-report comparison.

The separate symptom section records selected symptoms, an optional free-text symptom, and days since onset. It provides rule-based urgency and service guidance, not an AI diagnosis, model score, sepsis stage, or determination that a patient is safe. It cannot determine which tests are needed; a clinician decides after assessment. The clinical report section has its own upload and **Analyze report** workflow. It retains additional unclassified test results separately for clinician review; those values are not fed to the model. The installed PhysioNet artifact applies learned benchmark patterns to review-confirmed measurements; it does not search individual dataset records or train on an uploaded report. Clinicians and linked patients can download a generated summary PDF with model limitations, SHAP factors, available visit comparisons, and the latest symptom review. No medication or treatment is prescribed; clinical treatment decisions remain with the treating clinician.

In local-only mode uploaded documents are stored locally under `backend/secure_reports/`, excluded from Git, and served only through authenticated API routes. The files are **not encrypted at rest**. Assigned clinical staff and the linked patient can access a patient's reports; administrators can access all reports. The patient portal is read-only and does not expose clinical prediction history or staff-only tools. This local storage/authentication design is not suitable for real PHI or production deployment.

### Frontend

```powershell
# From the repository root
npm ci
npm run dev
```

The frontend expects the backend at the same origin (Vite proxy configuration). `npm run build` type-checks and creates a production bundle.

### Dataset setup and model training

Download and extract the official challenge training files yourself, in accordance with PhysioNet terms. Do not put downloaded files in source control. Then, from the backend directory:

```powershell
$env:PHYSIONET_2019_DATA_DIR = "D:\datasets\physionet-challenge-2019"
$env:SEPSIS_MODEL_DIR = "C:\secure-models\physionet2019"
$env:DATASET_UPLOAD_TOKEN = "<configured-strong-token>"
python train_physionet2019.py
```

The trainer refuses an empty/invalid directory and writes a versioned artifact such as `backend/model_artifacts/physionet2019/physionet2019-logistic-v1.joblib`. It prints actual split metrics only after successful training. The admin Dataset screen invokes the same configured local training path; it does not accept/upload data files. The legacy CSV training endpoint returns HTTP 410 rather than training on an arbitrary CSV.

Start the backend from `backend` with `uvicorn main:app --reload --port 8000`. Start the existing frontend from the repository root with `npm run dev`.

## Tests

```powershell
cd backend
python -m pytest -q tests
```

The tests use small generated fixtures only to exercise parser/training mechanics. They are not substitutes for the official dataset and their metrics are not clinical results. No model is trained automatically by tests or application startup.

## Current implementation and limitations

- **Implemented and testable:** PhysioNet `.psv` validation, source-order preservation, six-hour challenge-label passthrough, patient-level stratified splitting, training-only preprocessing, Logistic Regression training/evaluation, versioned artifact reload, inference, and positive-class log-odds SHAP additivity.
- **Available in this working checkout:** the trained `physionet2019-logistic-v1` model artifact; local official `.psv` challenge files are not included. Do not interpret existing benchmark metrics as clinical validation.
- **Implemented and testable authentication:** PBKDF2 password hashes, short-lived JWT authentication for clinical API routes, clinician self-registration, verified patient email matching, patient portal accounts, assigned care-team access, and administrator-only account/dataset operations. This is prototype security, not a production security assessment.
- **Implemented first-stage report workflow:** authenticated local PDF/image/CSV upload, table-aware PDF extraction, OCR support when Tesseract is installed, retained source text, normalized supported measurements, explicit missing/unsupported-value warnings, separate unclassified numeric lab findings for clinician review, source download, explicit unit review/correction, missing/conflicting input checks, actual model inference, genuine SHAP contributions when available, descriptive comparison/trends for compatible results across uploaded reports, separate persisted symptom-review/safety prompts, and a generated summary PDF. Tests cover the supplied synthetic screening PDF, representative OCR and incomplete-value cases, CSV, access control, and artifact-backed analysis.
- **Not implemented:** automatic patient identity matching from documents; scanned-document OCR unless Tesseract is installed on the backend host; reliable extraction/interpretation of diagnoses, symptoms, or medications from arbitrary narrative reports; sepsis staging; patient-specific medication or treatment recommendations; a report-triggered alert workflow; or a comprehensive server-generated PDF containing uploaded-report analysis. These features must not be presented as complete.
- **Remaining security limitations:** browser tokens use `localStorage`; local uploaded files are not encrypted at rest; legacy clinician notes and nurse tasks may remain browser-local; and comprehensive tenant/hospital-level authorization and production PHI controls have not been implemented or assessed. Do not use real patient data or deploy as a clinical system.
- **Not clinically validated:** benchmark transferability, model thresholds, probability calibration, urgency routing, and any summary or risk classification. Model output is research decision support only, not a sepsis diagnosis/stage or individualized treatment recommendation.
- **Database:** `medical_reports` is added via SQLAlchemy `create_all` on startup. Existing records are not rewritten; no destructive migration is required.

## Android test build

The Capacitor app uses the bundled UI and the same FastAPI service as the website. From the project folder, run `npm run build`, then `npx cap sync android`, then `android\gradlew.bat -p android assembleDebug` with Android SDK 36 and JDK 21. Install `android/app/build/outputs/apk/debug/app-debug.apk` on the test phone.

For a local demo, start FastAPI on 127.0.0.1 port 8000. Connect one Android phone with USB debugging enabled, authorize the computer and run `.\Connect-Android.ps1` in PowerShell. Keep USB connected. Repeat after disconnecting. The APK targets http://localhost:8000 via ADB reverse. For independent mobile use, configure VITE_API_URL to the deployed HTTPS FastAPI origin and rebuild. Use the same patient email as the nurse.

The app periodically refreshes alerts, tasks, shift handovers and patient updates while open. Existing browser-only notes and tasks remain on their originating device. Newly saved entries use the application's private database. The activity log records staff notes, tasks, handovers, report uploads and account state changes.
