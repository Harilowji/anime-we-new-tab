[CmdletBinding()]
param(
  [switch]$RestartChrome
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$ScriptDir = $PSScriptRoot
$RepoRoot = Split-Path -Parent $ScriptDir
$PresetsDir = Join-Path $ScriptDir 'windhawk-presets'
$Utf8NoBom = [System.Text.UTF8Encoding]::new($false)

function Write-Step([string]$Msg) { Write-Host "[Windhawk-Stack] $Msg" -ForegroundColor Cyan }
function Write-Ok([string]$Msg) { Write-Host "  [OK] $Msg" -ForegroundColor Green }
function Write-Warn([string]$Msg) { Write-Host "  [!] $Msg" -ForegroundColor Yellow }

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  Write-Warn 'Administrator privileges are required to patch HKLM:\SOFTWARE\Windhawk\Engine\Mods.'
  Write-Host '  Please open PowerShell as Administrator and run:' -ForegroundColor White
  Write-Host "    cd `"$RepoRoot`"" -ForegroundColor Gray
  Write-Host '    .\scripts\apply-windhawk-stack.ps1' -ForegroundColor Gray
  exit 1
}

function Find-WindhawkModRoot {
  foreach ($rk in @(
    'HKLM:\SOFTWARE\Windhawk\Engine\Mods',
    'HKLM:\SOFTWARE\WOW6432Node\Windhawk\Engine\Mods'
  )) {
    if (Test-Path $rk) { return $rk }
  }
  return $null
}

function Find-WallpaperEngineConfig {
  $steamRoots = New-Object System.Collections.Generic.HashSet[string]([System.StringComparer]::OrdinalIgnoreCase)
  foreach ($reg in @(
    @{ Path = 'HKCU:\Software\Valve\Steam'; Prop = 'SteamPath' },
    @{ Path = 'HKLM:\SOFTWARE\WOW6432Node\Valve\Steam'; Prop = 'InstallPath' }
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
      $hasSelected = (Get-Content -Path $cfgPath -Raw -Encoding UTF8) -match '"selectedwallpapers"\s*:\s*\{\s*"'
      $candidates.Add([PSCustomObject]@{ ConfigPath = $cfgPath; WeDir = $weDir; HasSelected = $hasSelected; LastWrite = (Get-Item $cfgPath).LastWriteTimeUtc })
    }
  }
  if ($candidates.Count -eq 0) { return $null }
  return $candidates | Sort-Object -Property @{ Expression = 'HasSelected'; Descending = $true }, @{ Expression = 'LastWrite'; Descending = $true } | Select-Object -First 1
}

function Stop-ProcessesSafely([string[]]$Names) {
  $procs = Get-Process -Name $Names -ErrorAction SilentlyContinue
  if ($procs) {
    foreach ($p in $procs) { try { $p.CloseMainWindow() | Out-Null } catch {} }
    Start-Sleep -Milliseconds 800
    Get-Process -Name $Names -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 350
  }
}

$timestamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$backupDir = Join-Path $RepoRoot "backups\windhawk_$timestamp"
New-Item -ItemType Directory -Path $backupDir -Force | Out-Null

# 1. Enable Windows 11 Transparency Effects
Write-Step 'Enabling Windows 11 Transparency Effects...'
$personalizePath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
if (!(Test-Path $personalizePath)) { New-Item -Path $personalizePath -Force | Out-Null }
New-ItemProperty -Path $personalizePath -Name 'EnableTransparency' -Value 1 -PropertyType DWord -Force | Out-Null
Write-Ok 'EnableTransparency = 1'

# 2. Backup & Patch Windhawk Registry
$modRoot = Find-WindhawkModRoot
if (-not $modRoot) {
  throw 'Windhawk Registry key (HKLM:\SOFTWARE\Windhawk\Engine\Mods) was not found.'
}

Write-Step 'Backing up Windhawk Registry...'
$regExportPath = Join-Path $backupDir 'windhawk_mods.reg'
$regNativePath = ($modRoot -replace '^HKLM:', 'HKLM')
& reg.exe export $regNativePath $regExportPath /y | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Failed to export Windhawk registry backup.' }
Write-Ok "Backed up -> $regExportPath"

$epochNow = [int][double]::Parse((Get-Date -UFormat %s))

# 2a. Patch translucent-windows
$twKey = Join-Path $modRoot 'translucent-windows'
if (Test-Path $twKey) {
  Write-Step 'Patching Windhawk mod: translucent-windows...'
  $twPreset = (Get-Content (Join-Path $PresetsDir 'translucent-windows.json') -Raw -Encoding UTF8) | ConvertFrom-Json
  $excludeStr = ($twPreset.ExcludeCustom -join "`r`n")
  New-ItemProperty -Path $twKey -Name 'IncludeCustom' -Value '' -PropertyType String -Force | Out-Null
  New-ItemProperty -Path $twKey -Name 'ExcludeCustom' -Value $excludeStr -PropertyType String -Force | Out-Null
  New-ItemProperty -Path $twKey -Name 'SettingsChangeTime' -Value $epochNow -PropertyType DWord -Force | Out-Null

  $twSettings = Join-Path $twKey 'Settings'
  if (!(Test-Path $twSettings)) { New-Item -Path $twSettings -Force | Out-Null }
  foreach ($cleanProp in @('_mod', '_description', 'ProcessExclusionList')) {
    Remove-ItemProperty -Path $twSettings -Name $cleanProp -ErrorAction SilentlyContinue
  }
  New-ItemProperty -Path $twSettings -Name 'type' -Value ([string]$twPreset.type) -PropertyType String -Force | Out-Null
  New-ItemProperty -Path $twSettings -Name 'AccentBlurBehind' -Value ([int]$twPreset.AccentBlurBehind) -PropertyType DWord -Force | Out-Null
  New-ItemProperty -Path $twSettings -Name 'AccentColor' -Value ([string]$twPreset.AccentColor) -PropertyType String -Force | Out-Null
  New-ItemProperty -Path $twSettings -Name 'ExtendFrame' -Value ([int]$twPreset.ExtendFrame) -PropertyType DWord -Force | Out-Null
  New-ItemProperty -Path $twSettings -Name 'OptimizeForBattery' -Value ([int]$twPreset.OptimizeForBattery) -PropertyType DWord -Force | Out-Null
  New-ItemProperty -Path $twSettings -Name 'KeepWindowOpacity' -Value ([int]$twPreset.KeepWindowOpacity) -PropertyType DWord -Force | Out-Null
  Write-Ok 'translucent-windows: cleared IncludeCustom, set ExcludeCustom (explorer.exe, chrome.exe, anti-cheat)'
} else {
  Write-Warn 'Mod translucent-windows is not installed in Windhawk.'
}

# 2b. Patch windows-11-taskbar-styler (or taskbar-styler)
$tsId = @('windows-11-taskbar-styler', 'taskbar-styler') | Where-Object { Test-Path (Join-Path $modRoot $_) } | Select-Object -First 1
if ($tsId) {
  Write-Step "Patching Windhawk mod: $tsId (100% transparent taskbar)..."
  $tsKey = Join-Path $modRoot $tsId
  $tsSettings = Join-Path $tsKey 'Settings'
  if (Test-Path $tsSettings) {
    Remove-Item -Path $tsSettings -Recurse -Force
  }
  New-Item -Path $tsSettings -Force | Out-Null

  $tsPreset = (Get-Content (Join-Path $PresetsDir 'taskbar-styler-transparent.json') -Raw -Encoding UTF8) | ConvertFrom-Json
  foreach ($p in $tsPreset.PSObject.Properties) {
    New-ItemProperty -Path $tsSettings -Name $p.Name -Value ([string]$p.Value) -PropertyType String -Force | Out-Null
  }
  New-ItemProperty -Path $tsKey -Name 'SettingsChangeTime' -Value $epochNow -PropertyType DWord -Force | Out-Null
  Write-Ok "${tsId}: applied 100% transparent Taskbar Styler"
} else {
  Write-Warn 'Mod windows-11-taskbar-styler is not installed in Windhawk.'
}

# 2c. Patch chrome-acrylic-titlebar (if installed)
$catKey = Join-Path $modRoot 'chrome-acrylic-titlebar'
if (Test-Path $catKey) {
  Write-Step 'Patching Windhawk mod: chrome-acrylic-titlebar...'
  $catPreset = (Get-Content (Join-Path $PresetsDir 'chrome-acrylic-titlebar.json') -Raw -Encoding UTF8) | ConvertFrom-Json
  $catSettings = Join-Path $catKey 'Settings'
  if (!(Test-Path $catSettings)) { New-Item -Path $catSettings -Force | Out-Null }
  New-ItemProperty -Path $catSettings -Name 'backdrop' -Value ([string]$catPreset.backdrop) -PropertyType String -Force | Out-Null
  New-ItemProperty -Path $catSettings -Name 'inactiveTabs' -Value ([int]$catPreset.inactiveTabs) -PropertyType DWord -Force | Out-Null
  New-ItemProperty -Path $catSettings -Name 'toolbar' -Value ([int]$catPreset.toolbar) -PropertyType DWord -Force | Out-Null
  New-ItemProperty -Path $catSettings -Name 'translucentControls' -Value ([int]$catPreset.translucentControls) -PropertyType DWord -Force | Out-Null
  New-ItemProperty -Path $catSettings -Name 'incognitoTint' -Value ([int]$catPreset.incognitoTint) -PropertyType DWord -Force | Out-Null
  New-ItemProperty -Path $catSettings -Name 'hideNativeCaptionButtons' -Value ([int]$catPreset.hideNativeCaptionButtons) -PropertyType DWord -Force | Out-Null
  New-ItemProperty -Path $catSettings -Name 'downloadSymbols' -Value ([int]$catPreset.downloadSymbols) -PropertyType DWord -Force | Out-Null
  New-ItemProperty -Path $catKey -Name 'SettingsChangeTime' -Value $epochNow -PropertyType DWord -Force | Out-Null
  Write-Ok 'chrome-acrylic-titlebar: Acrylic backdrop + all transparency options enabled'
} else {
  Write-Warn 'Mod "Chrome Acrylic Titlebar" is NOT installed yet.'
  Write-Host '  -> Open Windhawk -> Explore -> install "Chrome Acrylic Titlebar", then re-run this script or import scripts/windhawk-presets/chrome-acrylic-titlebar.json' -ForegroundColor Yellow
}

# 3. Check & Update Wallpaper Engine Playback Rules
Write-Step 'Verifying Wallpaper Engine playback rules...'
$weInfo = Find-WallpaperEngineConfig
if ($weInfo) {
  Copy-Item $weInfo.ConfigPath (Join-Path $backupDir 'wallpaper_engine_config.json') -Force
  $wasWeRunning = [bool](Get-Process -Name 'wallpaper32', 'wallpaper64' -ErrorAction SilentlyContinue)
  if ($wasWeRunning) { Stop-ProcessesSafely @('wallpaper32', 'wallpaper64') }

  $weJson = ((Get-Content $weInfo.ConfigPath -Raw -Encoding UTF8).TrimStart([char]0xFEFF)) | ConvertFrom-Json
  foreach ($prop in $weJson.PSObject.Properties) {
    if ($prop.Name.StartsWith('?') -or $prop.Name -eq 'general') { continue }
    $userObj = $prop.Value
    if ($userObj -and $userObj.PSObject.Properties['general'] -and $userObj.general -and $userObj.general.PSObject.Properties['user'] -and $userObj.general.user) {
      $u = $userObj.general.user
      $u | Add-Member -MemberType NoteProperty -Name 'playbackfocus' -Value 'run' -Force
      $u | Add-Member -MemberType NoteProperty -Name 'playbackmaximized' -Value 'run' -Force
      $fsProp = $u.PSObject.Properties['playbackfullscreen']
      $fsVal = if ($fsProp) { [string]$fsProp.Value } else { '' }
      if ($fsVal -notin @('pause', 'stop')) {
        $u | Add-Member -MemberType NoteProperty -Name 'playbackfullscreen' -Value 'pause' -Force
      }
    }
  }
  [System.IO.File]::WriteAllText($weInfo.ConfigPath, (($weJson | ConvertTo-Json -Depth 32) + "`r`n"), $Utf8NoBom)
  Write-Ok "Verified Wallpaper Engine config: $($weInfo.ConfigPath)"

  if ($wasWeRunning) {
    $weExe = @('wallpaper64.exe', 'wallpaper32.exe') | ForEach-Object { Join-Path $weInfo.WeDir $_ } | Where-Object { Test-Path $_ } | Select-Object -First 1
    if ($weExe) { Start-Process -FilePath $weExe -WorkingDirectory $weInfo.WeDir }
  }
} else {
  Write-Warn 'Wallpaper Engine config.json not found.'
}

# 4. Refresh Explorer so 100% Transparent Taskbar applies immediately
Write-Step 'Restarting explorer.exe to apply Taskbar transparency...'
Get-Process -Name 'explorer' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 700
Start-Process -FilePath 'explorer.exe'
Write-Ok 'Explorer restarted'

if ($RestartChrome) {
  Write-Step 'Restarting Chrome processes...'
  Stop-ProcessesSafely @('chrome')
  $chromeExe = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LocalAppData\Google\Chrome\Application\chrome.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
  if ($chromeExe) {
    Start-Process -FilePath $chromeExe
    Write-Ok 'Chrome relaunched'
  }
}

Write-Ok 'Windhawk Full Stack applied successfully!'
