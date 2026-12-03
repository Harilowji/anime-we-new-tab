[CmdletBinding()]
param(
  [string]$BackupName = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$RepoRoot = Split-Path -Parent $PSScriptRoot
$BackupsRoot = Join-Path $RepoRoot 'backups'

function Write-Step([string]$Msg) { Write-Host "[Restore-Windhawk] $Msg" -ForegroundColor Cyan }
function Write-Ok([string]$Msg) { Write-Host "  [OK] $Msg" -ForegroundColor Green }

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  throw 'Administrator privileges are required to restore HKLM:\SOFTWARE\Windhawk\Engine\Mods.'
}

if (!(Test-Path $BackupsRoot)) {
  throw "No backups folder found at $BackupsRoot"
}

$backupDir = if ($BackupName) {
  Join-Path $BackupsRoot $BackupName
} else {
  Get-ChildItem -Path $BackupsRoot -Directory -Filter 'windhawk_*' | Sort-Object Name -Descending | Select-Object -First 1 -ExpandProperty FullName
}

if (-not $backupDir -or !(Test-Path $backupDir)) {
  throw 'No windhawk_* backup snapshot found.'
}

Write-Step "Restoring from: $backupDir"

$regFile = Join-Path $backupDir 'windhawk_mods.reg'
if (Test-Path $regFile) {
  & reg.exe import $regFile | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Failed to import $regFile" }
  Write-Ok 'Restored Windhawk Registry mods'
}

Write-Step 'Restarting explorer.exe...'
Get-Process -Name 'explorer' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 700
Start-Process -FilePath 'explorer.exe'
Write-Ok 'Restore complete!'
