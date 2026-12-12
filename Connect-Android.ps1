# Connect an authorized USB Android phone to this computer's local FastAPI service.
$ErrorActionPreference = 'Stop'
$adb = Join-Path $env:LOCALAPPDATA 'Android\sdk\platform-tools\adb.exe'
if (!(Test-Path $adb)) { $adb = (Get-Command adb.exe).Source }
$api = Invoke-RestMethod -Uri 'http://127.0.0.1:8000/api/health' -TimeoutSec 10
if ($api.status -ne 'online') { throw 'The SepsisCDSS backend must be running first.' }
& $adb -d reverse tcp:8000 tcp:8000
if ($LASTEXITCODE -ne 0) { throw 'Connect one phone and approve USB debugging on the device.' }
Write-Host 'Connected. Open SepsisCDSS and leave the USB cable connected.'
