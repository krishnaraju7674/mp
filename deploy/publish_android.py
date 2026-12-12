"""Publish a subsequent signed build after testing. Run with APK path and release notes."""
import hashlib
import os
import re
import subprocess
import sys
import time
from pathlib import Path
import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import supabase_gateway as cloud

if len(sys.argv) != 3 or not sys.argv[2].strip():
    sys.exit('Usage: python deploy/publish_android.py app.apk "Release notes"')
apk = Path(sys.argv[1]).resolve()
sdk = Path(os.environ["LOCALAPPDATA"]) / "Android/sdk/build-tools/36.0.0"
signer = subprocess.check_output(["java", "-jar", sdk / "lib/apksigner.jar", "verify",
                                  "--print-certs", apk], text=True)
if "Signer #1 certificate SHA-256 digest: 8f9e7bb738dac46fa39714548864ed19de696827d3bba872aa3c024e48835eb3" not in signer:
    sys.exit("Signing certificate mismatch")
info = subprocess.check_output([sdk / "aapt.exe", "dump", "badging", apk]).decode(errors="replace")
match = re.match(r"package: name='org[.]sepsiscdss[.]portal' versionCode='([0-9]+)' versionName='([^']+)'", info)
if not match:
    sys.exit("Wrong app or missing version")
code = int(match[1])
path = "/storage/v1/object/cdss-android/"
public = cloud.url + "/storage/v1/object/public/cdss-android/"
def read(name):
    return httpx.get(public + name, params={"t": time.time_ns()}, timeout=60).raise_for_status()

previous = read("latest.json").json()
if code <= previous["versionCode"]:
    sys.exit("Increase versionCode before publishing")
data = apk.read_bytes()
digest = hashlib.sha256(data).hexdigest()
name = f"SepsisCDSS-{code}.apk"
upload = cloud.request("POST", path + name, storage=True, content=data,
                       content_type="application/vnd.android.package-archive")
if not upload.is_success and upload.status_code not in (400, 409):
    sys.exit("APK upload failed")
if hashlib.sha256(read(name).content).hexdigest() != digest:
    sys.exit("Public APK verification failed")
release = dict(versionCode=code, versionName=match[2], notes=sys.argv[2], sha256=digest)
if read("latest.json").json() != previous:
    sys.exit("A release was published concurrently")
cloud.request("PUT", path + "latest.json", storage=True, json=release).raise_for_status()
if read("latest.json").json() != release:
    sys.exit("Check release manifest before announcing this version")
print("Published", public + name)
