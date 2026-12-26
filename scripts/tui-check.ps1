# Opens pi for a hand check of the plugin's terminal UI (image under the call, ComfyUI status in the footer).
# Starts ComfyUI and wr-llm-aggregator first when they are not answering, then opens a new PowerShell window with pi
# in test-results/tui-check and a first request. Uses your own pi setup and plugin config.
#
#   pwsh -File scripts/tui-check.ps1 [-Prompt '<request>'] [-NoTerminal]
#
# COMFYUI_DIR  ComfyUI folder with env\Scripts\python.exe (default F:\ComfyUI).
# -NoTerminal  start the servers and stop there (to check this script).
# ComfyUI started here logs to <ComfyUI folder>\..\ComfyUI_tui-check_{stdout,stderr}.log and keeps running afterwards.
param(
  [string]$Prompt = 'Намалюй маяк на скелі на заході сонця, 16:9',
  [switch]$NoTerminal
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$comfyDir = if ($env:COMFYUI_DIR) { $env:COMFYUI_DIR } else { 'F:\ComfyUI' }

function Test-Url([string]$Url) {
  try { Invoke-WebRequest $Url -TimeoutSec 3 -UseBasicParsing | Out-Null; return $true } catch { return $false }
}

function Wait-Url([string]$Url, [int]$Seconds, [string]$Name, $Process) {
  for ($i = 0; $i -lt $Seconds; $i++) {
    if (Test-Url $Url) { Write-Host "$Name is up ($i s)"; return }
    if ($Process -and $Process.HasExited) { throw "$Name exited (code $($Process.ExitCode)); see its log" }
    Start-Sleep -Seconds 1
  }
  throw "$Name did not answer at $Url within $Seconds s"
}

if (Test-Url 'http://127.0.0.1:8188/api/system_stats') {
  Write-Host 'ComfyUI is already running'
} else {
  $python = Join-Path $comfyDir 'env\Scripts\python.exe'
  if (-not (Test-Path $python)) { throw "No ComfyUI venv at $python; set COMFYUI_DIR" }
  $logBase = Join-Path (Split-Path $comfyDir -Parent) 'ComfyUI_tui-check'
  $env:PYTORCH_ENABLE_MPS_FALLBACK = '1'
  $env:TOKENIZERS_PARALLELISM = 'false'
  Write-Host "Starting ComfyUI (log: $logBase`_*.log)"
  $comfy = Start-Process -FilePath $python -ArgumentList 'main.py', '--enable-assets', '--preview-method', 'latent2rgb' `
    -WorkingDirectory $comfyDir -RedirectStandardOutput "$logBase`_stdout.log" -RedirectStandardError "$logBase`_stderr.log" `
    -WindowStyle Hidden -PassThru
  Wait-Url 'http://127.0.0.1:8188/api/system_stats' 300 'ComfyUI' $comfy
}

if (Test-Url 'http://127.0.0.1:4000/v1/models') {
  Write-Host 'wr-llm-aggregator is already running'
} else {
  Write-Host 'Starting wr-llm-aggregator'
  wr-llm-aggregator start --background | Out-Host
  Wait-Url 'http://127.0.0.1:4000/v1/models' 60 'wr-llm-aggregator' $null
}

$dir = Join-Path $root 'test-results\tui-check'
New-Item -ItemType Directory -Force $dir | Out-Null
if ($NoTerminal) { Write-Host "Ready. pi would open in $dir"; return }

$quoted = $Prompt.Replace("'", "''")
Start-Process pwsh -WorkingDirectory $dir -ArgumentList @('-NoExit', '-Command', "pi '$quoted'")
Write-Host "pi opened in a new window in $dir"
