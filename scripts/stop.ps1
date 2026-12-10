$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
$runRecord=Join-Path (Get-Location) '.briefready-run.json'
if (!(Test-Path -LiteralPath $runRecord)) { Write-Host 'No launch record found for this workspace.'; return }
$run=Get-Content -Raw -LiteralPath $runRecord | ConvertFrom-Json
$process=Get-Process -Id $run.pid -ErrorAction SilentlyContinue
if ($process -and $process.StartTime.ToUniversalTime().Ticks.ToString() -eq $run.started -and $process.Path -eq $run.executable) {
  Stop-Process -Id $process.Id
  Write-Host 'Stopped the BriefReady process from this workspace.'
} else { Write-Host 'The recorded process is no longer running.' }
Remove-Item -LiteralPath $runRecord
