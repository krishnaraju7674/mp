import os

# Never contact a configured cloud project from the test suite.
os.environ["CDSS_SUPABASE"] = "off"
os.environ["DATABASE_URL"] = "sqlite://"
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
