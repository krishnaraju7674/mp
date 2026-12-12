"""Stage only deployable assets in a fresh directory outside the repository."""
import json
import shutil
import sys
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "backend"))
from predict_service import predictor_instance as predictor

target = Path(tempfile.mkdtemp(prefix="cdss-cloud-"))
api = target / "api"
backend = target / "backend"
api.mkdir()
backend.mkdir()
for name in "database main models schemas report_processing security supabase_gateway shap_explainer".split():
    shutil.copy(root / "backend" / (name + ".py"), backend)
shutil.copy(root / "deploy/portable.py", backend / "predict_service.py")
artifact = predictor.artifact
steps = artifact["pipeline"].named_steps
classifier = steps["classifier"]
coef = classifier.coef_[0]
background = artifact["background"]
assert len(background) <= 100 and list(classifier.classes_) == [0, 1]
reference = background.mean(axis=0)
status = predictor.model_status()
status.pop("artifact_path", None)
model = dict(status=status, threshold=artifact["metadata"]["threshold"],
             intercept=float(classifier.intercept_[0]),
             base=float(classifier.intercept_[0] + coef @ reference),
             features=dict(zip(status["feature_names"], zip(
                 steps["imputer"].statistics_, steps["scaler"].mean_, steps["scaler"].scale_, coef, reference))))
(backend / "weights.json").write_text(json.dumps(model, allow_nan=False))
(api / "index.py").write_text("""import os, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
for key in ('DATABASE_URL', 'AUTH_SECRET_KEY', 'STAFF_ACCESS_KEY', 'SUPABASE_SERVICE_ROLE_KEY',
            'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'):
    if not os.environ.get(key):
        raise RuntimeError('Missing production configuration for ' + key)
os.environ['VERCEL'] = '1'
from main import app
""")
(target / "requirements.txt").write_text("""fastapi>=0.115,<1
pydantic>=2.4,<3
sqlalchemy>=2,<3
pyjwt>=2.8,<3
python-multipart>=0.0.20
PyMuPDF>=1.24
pytesseract>=0.3.10
Pillow>=10
httpx>=0.27,<1
python-dotenv>=1
psycopg[binary]>=3.2
""")
(target / "vercel.json").write_text(json.dumps({
    "framework": None, "buildCommand": "", "outputDirectory": "public", "regions": ["hnd1"],
    "functions": {"api/index.py": {"includeFiles": "backend/**", "maxDuration": 60}},
    "rewrites": [{"source": "/api/(.*)", "destination": "/api/index"}]
}))
shutil.copytree(root / "dist", target / "public")
print(target, flush=True)

# Check model parity without uploading training records or Python pickle files.
import runpy
import math
cloud = runpy.run_path(str(backend / "predict_service.py"))["predictor_instance"]
for values, age in [({}, 42), (dict.fromkeys(status["feature_names"], 72.0), 69)]:
    assert math.isclose(predictor.predict(values, age)["probability"], cloud.predict(values, age)["probability"], abs_tol=1e-12)
    original, hosted = predictor.explain(values, age), cloud.explain(values, age)
    for key in ("base_value", "model_output"):
        assert math.isclose(original[key], hosted[key], abs_tol=1e-12)
    for a, b in zip(original["factors"], hosted["factors"], strict=True):
        assert a["factor"] == b["factor"] and math.isclose(a["contribution"], b["contribution"], abs_tol=1e-12)
print("Model parity checks passed")
