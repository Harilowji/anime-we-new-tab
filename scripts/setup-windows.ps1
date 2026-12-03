[CmdletBinding()]
param(
  [switch]$AutoStartBridge,
  [switch]$CleanTaskbar
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$ScriptDir = $PSScriptRoot
$RepoRoot = Split-Path -Parent $ScriptDir
$Utf8NoBom = [System.Text.UTF8Encoding]::new($false)

function Write-Step([string]$Msg) { Write-Host "[Setup] $Msg" -ForegroundColor Cyan }
function Write-Ok([string]$Msg) { Write-Host "  [OK] $Msg" -ForegroundColor Green }
function Write-Warn([string]$Msg) { Write-Host "  [!] $Msg" -ForegroundColor Yellow }

function Write-Utf8NoBom([string]$Path, [string]$Content) {
  $dir = Split-Path -Parent $Path
  if ($dir -and !(Test-Path $dir)) {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
  }
  [System.IO.File]::WriteAllText($Path, $Content, $Utf8NoBom)
}

function Stop-ProcessesSafely([string[]]$Names) {
  $procs = Get-Process -Name $Names -ErrorAction SilentlyContinue
  if ($procs) {
    foreach ($p in $procs) {
      try { $p.CloseMainWindow() | Out-Null } catch {}
    }
    Start-Sleep -Milliseconds 800
    Get-Process -Name $Names -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 400
  }
}

function Find-WindhawkExe {
  foreach ($p in @(
    "$env:ProgramFiles\Windhawk\windhawk.exe",
    "${env:ProgramFiles(x86)}\Windhawk\windhawk.exe",
    "$env:LocalAppData\Programs\Windhawk\windhawk.exe"
  )) {
    if ($p -and (Test-Path $p)) { return $p }
  }
  return $null
}

function Find-WallpaperEngineInstall {
  $steamRoots = New-Object System.Collections.Generic.HashSet[string]([System.StringComparer]::OrdinalIgnoreCase)

  foreach ($reg in @(
    @{ Path = 'HKCU:\Software\Valve\Steam'; Prop = 'SteamPath' },
    @{ Path = 'HKLM:\SOFTWARE\WOW6432Node\Valve\Steam'; Prop = 'InstallPath' },
    @{ Path = 'HKLM:\SOFTWARE\Valve\Steam'; Prop = 'InstallPath' }
  )) {
    if (Test-Path $reg.Path) {
      $item = Get-ItemProperty $reg.Path -ErrorAction SilentlyContinue
      if ($item -and $item.PSObject.Properties[$reg.Prop]) {
        $val = [string]$item.($reg.Prop)
        if ($val) { [void]$steamRoots.Add(($val -replace '/', '\')) }
      }
    }
  }

  foreach ($drive in @('C:', 'D:', 'E:')) {
    if (!(Test-Path "$drive\")) { continue }
    foreach ($sub in @('Steam', 'SteamLibrary', 'Program Files (x86)\Steam', 'Program Files\Steam')) {
      $p = [System.IO.Path]::Combine("$drive\", $sub)
      if (Test-Path $p) { [void]$steamRoots.Add($p) }
    }
  }

  $allLibs = New-Object System.Collections.Generic.HashSet[string]([System.StringComparer]::OrdinalIgnoreCase)
  foreach ($root in $steamRoots) {
    [void]$allLibs.Add($root)
    $vdf = Join-Path $root 'steamapps\libraryfolders.vdf'
    if (Test-Path $vdf) {
      $vdfText = Get-Content -Path $vdf -Raw -Encoding UTF8
      foreach ($m in [regex]::Matches($vdfText, '"path"\s+"([^"]+)"')) {
        $lib = $m.Groups[1].Value -replace '\\\\', '\'
        if ($lib -and (Test-Path $lib)) { [void]$allLibs.Add($lib) }
      }
    }
  }

  $candidates = New-Object System.Collections.Generic.List[object]
  foreach ($lib in $allLibs) {
    $weDir = Join-Path $lib 'steamapps\common\wallpaper_engine'
    $cfgPath = Join-Path $weDir 'config.json'
    if (Test-Path $cfgPath) {
      $hasSelected = $false
      try {
        $raw = Get-Content -Path $cfgPath -Raw -Encoding UTF8
        $hasSelected = $raw -match '"selectedwallpapers"\s*:\s*\{\s*"'
      } catch {}
      $candidates.Add([PSCustomObject]@{
        ConfigPath = $cfgPath
        WeDir = $weDir
        HasSelected = $hasSelected
        LastWrite = (Get-Item $cfgPath).LastWriteTimeUtc
      })
    }
  }

  if ($candidates.Count -eq 0) { return $null }
  return $candidates |
    Sort-Object -Property @{ Expression = 'HasSelected'; Descending = $true }, @{ Expression = 'LastWrite'; Descending = $true } |
    Select-Object -First 1
}

$timestamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$backupDir = Join-Path $RepoRoot "backups\$timestamp"
New-Item -ItemType Directory -Path $backupDir -Force | Out-Null

# 1. Enable Windows 11 Transparency Effects
Write-Step 'Enabling Windows 11 Transparency Effects...'
$personalizePath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
if (!(Test-Path $personalizePath)) {
  New-Item -Path $personalizePath -Force | Out-Null
}
New-ItemProperty -Path $personalizePath -Name 'EnableTransparency' -Value 1 -PropertyType DWord -Force | Out-Null
Write-Ok 'EnableTransparency = 1'

# 2. Check / Install Windhawk
Write-Step 'Checking Windhawk installation...'
$windhawkExe = Find-WindhawkExe
if (-not $windhawkExe) {
  $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  if ($isAdmin) {
    Write-Warn 'Windhawk not found. Installing via winget (RamenSoftware.Windhawk)...'
    try {
      winget install -e --id RamenSoftware.Windhawk --accept-package-agreements --accept-source-agreements
      $windhawkExe = Find-WindhawkExe
      if ($windhawkExe) {
        Write-Ok "Installed Windhawk: $windhawkExe"
      } else {
        Write-Warn 'Windhawk install did not complete.'
      }
    } catch {
      Write-Warn "Windhawk install skipped: $($_.Exception.Message)"
    }
  } else {
    Write-Warn 'Windhawk not found and current shell is not Administrator. Run in Admin PowerShell to auto-install via winget: RamenSoftware.Windhawk'
  }
} else {
  Write-Ok "Found Windhawk: $windhawkExe"
}

# 3. Backup & Update Wallpaper Engine Playback Settings
Write-Step 'Configuring Wallpaper Engine playback settings...'
$weInfo = Find-WallpaperEngineInstall
$weConfigPath = $null
$weBackedUp = $false

if ($weInfo) {
  $weConfigPath = $weInfo.ConfigPath
  Copy-Item $weConfigPath (Join-Path $backupDir 'wallpaper_engine_config.json') -Force
  $weBackedUp = $true

  $wasWeRunning = [bool](Get-Process -Name 'wallpaper32', 'wallpaper64' -ErrorAction SilentlyContinue)
  if ($wasWeRunning) {
    Stop-ProcessesSafely @('wallpaper32', 'wallpaper64')
  }

  $weRaw = (Get-Content -Path $weConfigPath -Raw -Encoding UTF8).TrimStart([char]0xFEFF)
  $weJson = $weRaw | ConvertFrom-Json

  foreach ($prop in $weJson.PSObject.Properties) {
    if ($prop.Name.StartsWith('?') -or $prop.Name -eq 'general') { continue }
    $userObj = $prop.Value
    $hasUser =
      ($null -ne $userObj) -and
      ($userObj.PSObject.Properties['general']) -and
      ($null -ne $userObj.general) -and
      ($userObj.general.PSObject.Properties['user']) -and
      ($null -ne $userObj.general.user)

    if ($hasUser) {
      $u = $userObj.general.user
      $u | Add-Member -MemberType NoteProperty -Name 'playbackfocus' -Value 'run' -Force
      $u | Add-Member -MemberType NoteProperty -Name 'playbackmaximized' -Value 'run' -Force

      $fsProp = $u.PSObject.Properties['playbackfullscreen']
      $fsVal = if ($fsProp) { [string]$fsProp.Value } else { '' }
      if ($fsVal -notin @('pause', 'stop')) {
        $u | Add-Member -MemberType NoteProperty -Name 'playbackfullscreen' -Value 'pause' -Force
        Write-Ok "Set playbackfullscreen = 'pause' (gaming FPS protection)"
      } else {
        Write-Ok "Preserved playbackfullscreen = '$fsVal'"
      }
    }
  }

  $serialized = $weJson | ConvertTo-Json -Depth 32
  Write-Utf8NoBom $weConfigPath "$serialized`r`n"
  Write-Ok "Updated Wallpaper Engine config: $weConfigPath"

  $weExe = @('wallpaper64.exe', 'wallpaper32.exe') |
    ForEach-Object { Join-Path $weInfo.WeDir $_ } |
    Where-Object { Test-Path $_ } |
    Select-Object -First 1

  if ($weExe) {
    Start-Process -FilePath $weExe -WorkingDirectory $weInfo.WeDir
    Write-Ok "Started Wallpaper Engine: $weExe"
  }
} else {
  Write-Warn 'Wallpaper Engine config.json not found on C:, D:, or E:.'
}

# 4. Optional Clean Taskbar Registry Tweaks
$taskbarBackedUp = $false
$taskbarRegBackup = @{}
if ($CleanTaskbar) {
  Write-Step 'Applying clean Windows 11 Taskbar settings...'
  $advPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced'
  $searchPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Search'

  foreach ($entry in @(
    @{ Key = $advPath; Name = 'TaskbarDa'; Val = 0 },
    @{ Key = $advPath; Name = 'ShowTaskViewButton'; Val = 0 },
    @{ Key = $searchPath; Name = 'SearchboxTaskbarMode'; Val = 0 }
  )) {
    if (!(Test-Path $entry.Key)) { New-Item -Path $entry.Key -Force | Out-Null }
    $cur = Get-ItemProperty $entry.Key -Name $entry.Name -ErrorAction SilentlyContinue
    $prev = if ($cur -and $cur.PSObject.Properties[$entry.Name]) { $cur.($entry.Name) } else { $null }
    $taskbarRegBackup["$($entry.Key)|$($entry.Name)"] = $prev
    New-ItemProperty -Path $entry.Key -Name $entry.Name -Value $entry.Val -PropertyType DWord -Force | Out-Null
  }
  $taskbarBackedUp = $true
  Write-Ok 'Hidden Search box, Task View, and Widgets on Taskbar'
}

# 5. Optional Startup Bridge Shortcut
$startupShortcutPath = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup\AnimeWEBridge.lnk'
$createdStartupShortcut = $false
if ($AutoStartBridge) {
  Write-Step 'Registering silent Local Bridge in Windows Startup...'
  $vbsPath = Join-Path $RepoRoot 'bridge\start-bridge-silent.vbs'
  $wsh = New-Object -ComObject WScript.Shell
  $sc = $wsh.CreateShortcut($startupShortcutPath)
  $sc.TargetPath = 'wscript.exe'
  $sc.Arguments = "`"$vbsPath`""
  $sc.WorkingDirectory = Join-Path $RepoRoot 'bridge'
  $sc.Description = 'Anime WE New Tab Local Bridge'
  $sc.Save()
  $createdStartupShortcut = $true
  Write-Ok "Created startup shortcut: $startupShortcutPath"
}

$meta = [ordered]@{
  createdAt = (Get-Date).ToString('o')
  weConfigPath = $weConfigPath
  weBackedUp = $weBackedUp
  taskbarBackedUp = $taskbarBackedUp
  taskbarRegBackup = $taskbarRegBackup
  createdStartupShortcut = $createdStartupShortcut
  startupShortcutPath = $startupShortcutPath
}
Write-Utf8NoBom (Join-Path $backupDir 'windows-backup.json') ($meta | ConvertTo-Json -Depth 10)
Write-Ok "Backup metadata saved to $backupDir"
