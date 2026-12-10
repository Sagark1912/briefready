param([switch]$RequireOllama)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
if (!(Get-Command node -ErrorAction SilentlyContinue)) { throw 'Install Node.js 22.19 or newer before running BriefReady.' }
$nodeVersion = [version]((node -p 'process.versions.node').Trim())
if ($nodeVersion -lt [version]'22.19') { throw "Node $nodeVersion is installed. BriefReady requires 22.19 or newer." }
if (!(Test-Path -LiteralPath 'node_modules/vite')) { throw 'Dependencies are missing. Run npm ci in this folder.' }
Write-Host "Node $nodeVersion and local dependencies are available."
try {
  $models = (Invoke-RestMethod 'http://127.0.0.1:11434/api/tags' -TimeoutSec 4).models.name
  foreach ($name in @('qwen2.5:7b','qwen2.5-coder:3b')) {
    if ($models -notcontains $name) { Write-Warning "Required demonstration model is missing: $name" }
    else { Write-Host "Installed model: $name" }
  }
  if ($RequireOllama -and (@('qwen2.5:7b','qwen2.5-coder:3b') | Where-Object { $models -notcontains $_ })) { throw 'Install the requested models manually before the live demonstration.' }
} catch {
  if ($RequireOllama) { throw }
  Write-Warning 'Ollama is unavailable or returned an error. Source-only mode is available.'
}
