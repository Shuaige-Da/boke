$ErrorActionPreference="Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)
$python=Join-Path $PWD 'backend\.venv\Scripts\python.exe'
& $python frontend/build.py
if($LASTEXITCODE){throw "Build failed"}
Push-Location backend
try {
    & $python -m pytest -q
    if($LASTEXITCODE){throw "API tests failed"}
} finally {Pop-Location}
python frontend/tests/review.py
if($LASTEXITCODE){throw "Browser tests failed"}
