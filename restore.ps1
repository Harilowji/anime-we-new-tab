[CmdletBinding()]
param(
  [string]$BackupName = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$RepoRoot = $PSScriptRoot
$BackupsRoot = Join-Path $RepoRoot 'backups'
$Utf8NoBom = [System.Text.UTF8Encoding]::new($false)
$BeginMarker = '// BEGIN ZEN-WE-TRANSPARENT'
$EndMarker = '// END ZEN-WE-TRANSPARENT'

function Write-Step([string]$Message) {
  Write-Host "[Restore] $Message" -ForegroundColor Cyan
}

function Write-Ok([string]$Message) {
  Write-Host "  [OK] $Message" -ForegroundColor Green
}

function Stop-ProcessesSafely([string[]]$Names) {
  $procs = Get-Process -Name $Names -ErrorAction SilentlyContinue
  if ($procs) {
    foreach ($p in $procs) {
      try { $p.CloseMainWindow() | Out-Null } catch {}
    }
    Start-Sleep -Milliseconds 900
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
  throw 'No backup snapshot found to restore.'
}

Write-Step "Restoring from backup: $backupDir"
$metaPath = Join-Path $backupDir 'metadata.json'
if (!(Test-Path $metaPath)) {
  throw "Missing metadata.json inside $backupDir"
}

$meta = (Get-Content -Path $metaPath -Raw -Encoding UTF8) | ConvertFrom-Json

# 1. Restore Zen Browser Profile
if ($meta.zenProfile -and (Test-Path $meta.zenProfile)) {
  Stop-ProcessesSafely @('zen')
  $targetUserJs = Join-Path $meta.zenProfile 'user.js'
  $targetChromeDir = Join-Path $meta.zenProfile 'chrome'
  $targetUserChrome = Join-Path $targetChromeDir 'userChrome.css'
  $targetUserContent = Join-Path $targetChromeDir 'userContent.css'

  $bkUserJs = Join-Path $backupDir 'user.js'
  if ($meta.hadUserJs -and (Test-Path $bkUserJs)) {
    Copy-Item $bkUserJs $targetUserJs -Force
    Write-Ok 'Restored original user.js'
  } elseif (Test-Path $targetUserJs) {
    $raw = Get-Content -Path $targetUserJs -Raw -Encoding UTF8
    $pattern = '(?s)\r?\n?' + [regex]::Escape($BeginMarker) + '.*?' + [regex]::Escape($EndMarker) + '\r?\n?'
    $cleaned = [regex]::Replace($raw, $pattern, "`r`n").Trim()
    if ($cleaned) {
      [System.IO.File]::WriteAllText($targetUserJs, "$cleaned`r`n", $Utf8NoBom)
      Write-Ok 'Removed ZEN-WE-TRANSPARENT block from user.js'
    } else {
      Remove-Item $targetUserJs -Force
      Write-Ok 'Removed generated user.js'
    }
  }

  $bkChrome = Join-Path $backupDir 'userChrome.css'
  if ($meta.hadUserChrome -and (Test-Path $bkChrome)) {
    Copy-Item $bkChrome $targetUserChrome -Force
    Write-Ok 'Restored original userChrome.css'
  } elseif (Test-Path $targetUserChrome) {
    Remove-Item $targetUserChrome -Force
    Write-Ok 'Removed generated userChrome.css'
  }

  $bkContent = Join-Path $backupDir 'userContent.css'
  if ($meta.hadUserContent -and (Test-Path $bkContent)) {
    Copy-Item $bkContent $targetUserContent -Force
    Write-Ok 'Restored original userContent.css'
  } elseif (Test-Path $targetUserContent) {
    Remove-Item $targetUserContent -Force
    Write-Ok 'Removed generated userContent.css'
  }
}

# 2. Restore Wallpaper Engine config.json
$bkWe = Join-Path $backupDir 'wallpaper_engine_config.json'
if ($meta.weConfigBackedUp -and $meta.weConfigPath -and (Test-Path $bkWe)) {
  $wasWeRunning = [bool](Get-Process -Name 'wallpaper32', 'wallpaper64' -ErrorAction SilentlyContinue)
  if ($wasWeRunning) {
    Stop-ProcessesSafely @('wallpaper32', 'wallpaper64')
  }
  Copy-Item $bkWe $meta.weConfigPath -Force
  Write-Ok "Restored Wallpaper Engine config: $($meta.weConfigPath)"

  if ($wasWeRunning) {
    $weDir = Split-Path -Parent $meta.weConfigPath
    $weExe = @('wallpaper64.exe', 'wallpaper32.exe') |
      ForEach-Object { Join-Path $weDir $_ } |
      Where-Object { Test-Path $_ } |
      Select-Object -First 1
    if ($weExe) {
      Start-Process -FilePath $weExe -WorkingDirectory $weDir
      Write-Ok "Restarted Wallpaper Engine: $weExe"
    }
  }
}

Write-Ok 'Restore completed cleanly.'
