[CmdletBinding()]
param(
  [string]$InputImage = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$ScriptDir = $PSScriptRoot
$RepoRoot = Split-Path -Parent $ScriptDir
$IconPath = 'C:\Icons\chrome-glass.ico'
$PyScript = Join-Path $ScriptDir 'apply-glass-icon.py'

function Write-Step([string]$Msg) { Write-Host "[GlassIcon] $Msg" -ForegroundColor Cyan }
function Write-Ok([string]$Msg) { Write-Host "  [OK] $Msg" -ForegroundColor Green }
function Write-Warn([string]$Msg) { Write-Host "  [!] $Msg" -ForegroundColor Yellow }

$pyArgs = @($PyScript, '-o', $IconPath)
if ($InputImage) {
  $pyArgs += @('-i', $InputImage)
}

Write-Step 'Generating multi-size transparent glass Chrome icon...'
& python @pyArgs
if ($LASTEXITCODE -ne 0) {
  throw "apply-glass-icon.py exited with code $LASTEXITCODE"
}

$timestamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$backupDir = Join-Path $RepoRoot "backups\$timestamp"
$shortcutBackupDir = Join-Path $backupDir 'shortcuts'
New-Item -ItemType Directory -Path $shortcutBackupDir -Force | Out-Null

$searchDirs = @(
  (Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'),
  (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs')
)

$wsh = New-Object -ComObject WScript.Shell
$iconBackups = New-Object System.Collections.Generic.List[object]

foreach ($dir in $searchDirs) {
  if (!(Test-Path $dir)) { continue }
  Get-ChildItem -Path $dir -Filter '*Chrome*.lnk' -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
    $lnkPath = $_.FullName
    try {
      $sc = $wsh.CreateShortcut($lnkPath)
      $oldIcon = $sc.IconLocation
      Copy-Item $lnkPath (Join-Path $shortcutBackupDir $_.Name) -Force
      $iconBackups.Add([PSCustomObject]@{
        ShortcutPath = $lnkPath
        PreviousIconLocation = $oldIcon
      })
      $sc.IconLocation = "$IconPath,0"
      $sc.Save()
      Write-Ok "Updated shortcut icon: $lnkPath"
    } catch {
      Write-Warn "Skipped shortcut ($lnkPath): $($_.Exception.Message)"
    }
  }
}

$meta = [ordered]@{
  createdAt = (Get-Date).ToString('o')
  chromeShortcuts = $iconBackups
}
$utf8NoBom = [System.Text.UTF8Encoding]::new($false)
[System.IO.File]::WriteAllText((Join-Path $backupDir 'icon-backup.json'), ($meta | ConvertTo-Json -Depth 8), $utf8NoBom)

Write-Step 'Refreshing Windows icon cache and restarting Explorer...'
Start-Process -FilePath 'ie4uinit.exe' -ArgumentList '-show' -Wait -WindowStyle Hidden -ErrorAction SilentlyContinue
Get-Process -Name 'explorer' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 700
Start-Process -FilePath 'explorer.exe'
Write-Ok 'Chrome glass icon applied!'
