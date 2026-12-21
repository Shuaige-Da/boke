$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$python=Join-Path $PSScriptRoot 'backend\.venv\Scripts\python.exe'
if (!(Test-Path -LiteralPath $python)) {
    py -3.12 -m venv backend\.venv
    if ($LASTEXITCODE) { throw "Python 3.12 required" }
    & $python -m pip install -r backend\requirements.txt
    if ($LASTEXITCODE) { throw "Dependency installation failed" }
}
& $python frontend\build.py
if ($LASTEXITCODE) { throw "Frontend build failed" }
$credentialFile=Join-Path $env:LOCALAPPDATA 'RainWave\owner-credential.dpapi'
if ((Test-Path -LiteralPath $credentialFile) -and !$env:RAINWAVE_AI_KEY -and !$env:RAINWAVE_AI_URL -and !$env:RAINWAVE_AI_MODEL) {
    $secureKey=Get-Content -LiteralPath $credentialFile | ConvertTo-SecureString
    $env:RAINWAVE_AI_KEY=[System.Net.NetworkCredential]::new('owner',$secureKey).Password
    $env:RAINWAVE_AI_URL='https://apihub.agnes-ai.com/v1/chat/completions'
    $env:RAINWAVE_AI_MODEL='agnes-3.0-flash'
    if (!$env:RAINWAVE_AI_PROXY -and (Get-NetTCPConnection -LocalAddress '127.0.0.1' -LocalPort 7897 -State Listen -ErrorAction SilentlyContinue)) {
        $env:RAINWAVE_AI_PROXY='http://127.0.0.1:7897'
    }
}
Set-Location backend
& $python -m uvicorn app.main:app --host 127.0.0.1 --port 8731 --no-proxy-headers
