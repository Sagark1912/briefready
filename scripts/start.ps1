param([int]$Port=3000)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
& (Join-Path $PSScriptRoot 'check.ps1')
$runRecord=Join-Path (Get-Location) '.briefready-run.json'
try {
  $health=Invoke-RestMethod "http://127.0.0.1:$Port/api/health" -TimeoutSec 1
  if ($health.status -eq 'ok') { Write-Host "A BriefReady instance is already serving http://127.0.0.1:$Port"; return }
} catch {}
if (!(Test-Path -LiteralPath 'dist/server/index.js')) {
  npm run build
  if ($LASTEXITCODE -ne 0) { throw 'The production build failed. Review the build output.' }
}
$env:PORT=[string]$Port
$env:AI_PROVIDER='ollama'
$env:BRIEFREADY_HOST='127.0.0.1'
$env:AI_ALLOW_CLOUD='false'
$node=(Get-Command node).Source
$process=Start-Process -FilePath $node -ArgumentList '--use-system-ca','dist/server/index.js' -WorkingDirectory (Get-Location).Path -WindowStyle Hidden -PassThru -RedirectStandardOutput '.briefready-stdout.log' -RedirectStandardError '.briefready-stderr.log'
@{pid=$process.Id; started=$process.StartTime.ToUniversalTime().Ticks.ToString(); port=$Port; executable=$node} | ConvertTo-Json | Set-Content -LiteralPath $runRecord
for($attempt=0;$attempt -lt 12;$attempt++) {
  if($process.HasExited) { throw 'The server exited. Check .briefready-stderr.log.' }
  try {
    $health=Invoke-RestMethod "http://127.0.0.1:$Port/api/health" -TimeoutSec 1
    if($health.status -eq 'ok') { Write-Host "BriefReady is ready at http://127.0.0.1:$Port"; return }
  } catch {}
  Start-Sleep -Milliseconds 500
}
throw 'The process started but the health check did not pass. Check .briefready-stderr.log.'
