[CmdletBinding()]
param(
  [string]$BackupName = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$RepoRoot = Split-Path -Parent $PSScriptRoot
$BackupsRoot = Join-Path $RepoRoot 'backups'

function Write-Step([string]$Msg) { Write-Host "[Restore] $Msg" -ForegroundColor Cyan }
function Write-Ok([string]$Msg) { Write-Host "  [OK] $Msg" -ForegroundColor Green }

function Stop-ProcessesSafely([string[]]$Names) {
  $procs = Get-Process -Name $Names -ErrorAction SilentlyContinue
  if ($procs) {
    foreach ($p in $procs) { try { $p.CloseMainWindow() | Out-Null } catch {} }
    Start-Sleep -Milliseconds 800
    Get-Process -Name $Names -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 400
  }
}

if (!(Test-Path $BackupsRoot)) {
  throw "No backups folder found at $BackupsRoot"
}

$backupDir = if ($BackupName) {
  Join-Path $BackupsRoot $BackupName
} else {
  Get-ChildItem -Path $BackupsRoot -Directory | Sort-Object Name -Descending | Select-Object -First 1 -ExpandProperty FullName
}

if (-not $backupDir -or !(Test-Path $backupDir)) {
  throw 'No backup directory found.'
}

Write-Step "Restoring from: $backupDir"

# 1. Restore Wallpaper Engine config.json
$winMetaPath = Join-Path $backupDir 'windows-backup.json'
$bkWe = Join-Path $backupDir 'wallpaper_engine_config.json'
if (Test-Path $winMetaPath) {
  $meta = (Get-Content -Path $winMetaPath -Raw -Encoding UTF8) | ConvertFrom-Json

  if ($meta.weBackedUp -and $meta.weConfigPath -and (Test-Path $bkWe)) {
    $wasRunning = [bool](Get-Process -Name 'wallpaper32', 'wallpaper64' -ErrorAction SilentlyContinue)
    if ($wasRunning) { Stop-ProcessesSafely @('wallpaper32', 'wallpaper64') }
    Copy-Item $bkWe $meta.weConfigPath -Force
    Write-Ok "Restored Wallpaper Engine config: $($meta.weConfigPath)"
    if ($wasRunning) {
      $weDir = Split-Path -Parent $meta.weConfigPath
      $weExe = @('wallpaper64.exe', 'wallpaper32.exe') | ForEach-Object { Join-Path $weDir $_ } | Where-Object { Test-Path $_ } | Select-Object -First 1
      if ($weExe) { Start-Process -FilePath $weExe -WorkingDirectory $weDir }
    }
  }

  if ($meta.taskbarBackedUp -and $meta.taskbarRegBackup) {
    foreach ($prop in $meta.taskbarRegBackup.PSObject.Properties) {
      $parts = $prop.Name -split '\|', 2
      if ($parts.Length -eq 2) {
        if ($null -eq $prop.Value) {
          Remove-ItemProperty -Path $parts[0] -Name $parts[1] -ErrorAction SilentlyContinue
        } else {
          New-ItemProperty -Path $parts[0] -Name $parts[1] -Value $prop.Value -PropertyType DWord -Force | Out-Null
        }
      }
    }
    Write-Ok 'Restored Windows 11 Taskbar Registry settings'
  }

  if ($meta.createdStartupShortcut -and $meta.startupShortcutPath -and (Test-Path $meta.startupShortcutPath)) {
    Remove-Item $meta.startupShortcutPath -Force
    Write-Ok 'Removed Startup bridge shortcut'
  }
}

# 2. Restore Chrome Shortcut Icons if icon-backup.json exists
$iconMetaPath = Join-Path $backupDir 'icon-backup.json'
if (Test-Path $iconMetaPath) {
  $iconMeta = (Get-Content -Path $iconMetaPath -Raw -Encoding UTF8) | ConvertFrom-Json
  $wsh = New-Object -ComObject WScript.Shell
  foreach ($entry in $iconMeta.chromeShortcuts) {
    if ($entry.ShortcutPath -and (Test-Path $entry.ShortcutPath)) {
      $sc = $wsh.CreateShortcut($entry.ShortcutPath)
      $sc.IconLocation = $entry.PreviousIconLocation
      $sc.Save()
      Write-Ok "Restored Chrome shortcut icon: $($entry.ShortcutPath)"
    }
  }
}

Write-Ok 'Restore completed cleanly.'
