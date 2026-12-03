Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$RepoRoot = $PSScriptRoot
$Utf8NoBom = [System.Text.UTF8Encoding]::new($false)
$BeginMarker = '// BEGIN ZEN-WE-TRANSPARENT'
$EndMarker = '// END ZEN-WE-TRANSPARENT'

function Write-Step([string]$Message) {
  Write-Host "[Zen-WE] $Message" -ForegroundColor Cyan
}

function Write-Ok([string]$Message) {
  Write-Host "  [OK] $Message" -ForegroundColor Green
}

function Write-Warn([string]$Message) {
  Write-Host "  [!] $Message" -ForegroundColor Yellow
}

function Write-Utf8NoBom([string]$Path, [string]$Content) {
  $dir = Split-Path -Parent $Path
  if ($dir -and !(Test-Path $dir)) {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
  }
  [System.IO.File]::WriteAllText($Path, $Content, $Utf8NoBom)
}

function Find-ZenExe {
  $candidates = New-Object System.Collections.Generic.List[string]

  foreach ($regPath in @(
    'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\zen.exe',
    'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\zen.exe'
  )) {
    if (Test-Path $regPath) {
      $item = Get-ItemProperty $regPath -ErrorAction SilentlyContinue
      if ($item -and $item.PSObject.Properties['(default)']) {
        $candidates.Add([string]$item.'(default)')
      }
    }
  }

  foreach ($uninstRoot in @(
    'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
  )) {
    Get-ItemProperty $uninstRoot -ErrorAction SilentlyContinue |
      Where-Object { $_.PSObject.Properties['DisplayName'] -and $_.DisplayName -like '*Zen Browser*' } |
      ForEach-Object {
        if ($_.PSObject.Properties['InstallLocation'] -and $_.InstallLocation) {
          $candidates.Add((Join-Path $_.InstallLocation 'zen.exe'))
        }
      }
  }

  foreach ($p in @(
    "$env:ProgramFiles\Zen Browser\zen.exe",
    "$env:LocalAppData\Zen Browser\zen.exe",
    "$env:LocalAppData\Programs\Zen Browser\zen.exe",
    "${env:ProgramFiles(x86)}\Zen Browser\zen.exe"
  )) {
    if ($p) { $candidates.Add($p) }
  }

  $cmd = Get-Command 'zen.exe' -ErrorAction SilentlyContinue
  if ($cmd) { $candidates.Add($cmd.Source) }

  foreach ($c in $candidates) {
    if ($c -and (Test-Path $c)) {
      return (Resolve-Path $c).Path
    }
  }
  return $null
}

function Parse-ZenActiveProfile([string]$ZenAppDataDir) {
  $iniPath = Join-Path $ZenAppDataDir 'profiles.ini'
  if (!(Test-Path $iniPath)) {
    return $null
  }

  $lines = Get-Content -Path $iniPath -Encoding UTF8
  $sections = @{}
  $currentSection = ''

  foreach ($rawLine in $lines) {
    $line = $rawLine.Trim()
    if (-not $line -or $line.StartsWith(';') -or $line.StartsWith('#')) {
      continue
    }
    if ($line -match '^\[(.+)\]$') {
      $currentSection = $Matches[1]
      if (-not $sections.ContainsKey($currentSection)) {
        $sections[$currentSection] = @{}
      }
      continue
    }
    if ($currentSection -and $line -match '^([^=]+)=(.*)$') {
      $sections[$currentSection][$Matches[1].Trim()] = $Matches[2].Trim()
    }
  }

  # 1. Prefer [Install...] Default= profile
  foreach ($secName in $sections.Keys) {
    if ($secName -like 'Install*' -and $sections[$secName].ContainsKey('Default')) {
      $relOrAbs = $sections[$secName]['Default']
      if ($relOrAbs) {
        $resolved = if ([System.IO.Path]::IsPathRooted($relOrAbs)) { $relOrAbs } else { Join-Path $ZenAppDataDir $relOrAbs }
        if (Test-Path $resolved) { return $resolved }
      }
    }
  }

  # 2. Fall back to [Profile*] with Default=1, else first [Profile*]
  $fallbackProfile = $null
  foreach ($secName in ($sections.Keys | Sort-Object)) {
    if ($secName -notlike 'Profile*') { continue }
    $sec = $sections[$secName]
    if (-not $sec.ContainsKey('Path')) { continue }
    $isRel = (-not $sec.ContainsKey('IsRelative')) -or ($sec['IsRelative'] -eq '1')
    $full = if ($isRel) { Join-Path $ZenAppDataDir $sec['Path'] } else { $sec['Path'] }
    if ($sec['Default'] -eq '1' -and (Test-Path $full)) {
      return $full
    }
    if (-not $fallbackProfile -and (Test-Path $full)) {
      $fallbackProfile = $full
    }
  }

  return $fallbackProfile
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
        $raw = (Get-Content -Path $cfgPath -Raw -Encoding UTF8)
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

# ============================================================================
# 1. Enable Windows 11 Transparency Effects
# ============================================================================
Write-Step 'Enabling Windows 11 Transparency Effects...'
$personalizePath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
if (!(Test-Path $personalizePath)) {
  New-Item -Path $personalizePath -Force | Out-Null
}
New-ItemProperty -Path $personalizePath -Name 'EnableTransparency' -Value 1 -PropertyType DWord -Force | Out-Null
Write-Ok 'EnableTransparency = 1'

# ============================================================================
# 2. Ensure Zen Browser is Installed
# ============================================================================
Write-Step 'Locating Zen Browser...'
$zenExe = Find-ZenExe
if (-not $zenExe) {
  Write-Warn 'Zen Browser not found. Installing via winget...'
  winget install -e --id Zen-Team.Zen-Browser --accept-package-agreements --accept-source-agreements
  if ($LASTEXITCODE -ne 0) {
    throw "winget failed to install Zen-Team.Zen-Browser (exit code $LASTEXITCODE)."
  }
  $zenExe = Find-ZenExe
  if (-not $zenExe) {
    throw 'Zen Browser was installed but zen.exe could not be located.'
  }
}
Write-Ok "Found Zen Browser: $zenExe"

# ============================================================================
# 3. Locate or Initialize Active Zen Profile
# ============================================================================
$zenAppData = Join-Path $env:APPDATA 'zen'
$zenProfile = Parse-ZenActiveProfile $zenAppData
if (-not $zenProfile) {
  Write-Step 'No Zen profile found yet. Launching Zen briefly (5s) to initialize profile...'
  $initProc = Start-Process -FilePath $zenExe -PassThru
  $deadline = (Get-Date).AddSeconds(15)
  Start-Sleep -Seconds 5
  while ((Get-Date) -lt $deadline -and -not (Parse-ZenActiveProfile $zenAppData)) {
    Start-Sleep -Milliseconds 500
  }
  Stop-ProcessesSafely @('zen')
  if ($initProc -and -not $initProc.HasExited) {
    $initProc | Stop-Process -Force -ErrorAction SilentlyContinue
  }
  $zenProfile = Parse-ZenActiveProfile $zenAppData
  if (-not $zenProfile) {
    throw "Could not locate or initialize Zen profile in $zenAppData"
  }
} else {
  Stop-ProcessesSafely @('zen')
}
Write-Ok "Active Zen profile: $zenProfile"

# ============================================================================
# 4. Create Timestamped Backup Directory
# ============================================================================
$timestamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$backupDir = Join-Path $RepoRoot "backups\$timestamp"
New-Item -ItemType Directory -Path $backupDir -Force | Out-Null

$targetUserJs = Join-Path $zenProfile 'user.js'
$targetChromeDir = Join-Path $zenProfile 'chrome'
$targetUserChrome = Join-Path $targetChromeDir 'userChrome.css'
$targetUserContent = Join-Path $targetChromeDir 'userContent.css'

$hadUserJs = Test-Path $targetUserJs
$hadUserChrome = Test-Path $targetUserChrome
$hadUserContent = Test-Path $targetUserContent

if ($hadUserJs) { Copy-Item $targetUserJs (Join-Path $backupDir 'user.js') -Force }
if ($hadUserChrome) { Copy-Item $targetUserChrome (Join-Path $backupDir 'userChrome.css') -Force }
if ($hadUserContent) { Copy-Item $targetUserContent (Join-Path $backupDir 'userContent.css') -Force }

# ============================================================================
# 5. Apply Zen Acrylic user.js Block (Idempotent) & chrome/*.css
# ============================================================================
Write-Step 'Applying Acrylic user.js preferences and chrome CSS...'
$blockContent = (Get-Content -Path (Join-Path $RepoRoot 'config\user.js') -Raw -Encoding UTF8).Trim()
$existingUserJs = if ($hadUserJs) { Get-Content -Path $targetUserJs -Raw -Encoding UTF8 } else { '' }

$pattern = '(?s)\r?\n?' + [regex]::Escape($BeginMarker) + '.*?' + [regex]::Escape($EndMarker) + '\r?\n?'
$cleaned = [regex]::Replace($existingUserJs, $pattern, "`r`n").Trim()

$newUserJs = if ($cleaned) {
  "$cleaned`r`n`r`n$blockContent`r`n"
} else {
  "$blockContent`r`n"
}
Write-Utf8NoBom $targetUserJs $newUserJs

if (!(Test-Path $targetChromeDir)) {
  New-Item -ItemType Directory -Path $targetChromeDir -Force | Out-Null
}
$userChromeRaw = Get-Content -Path (Join-Path $RepoRoot 'chrome\userChrome.css') -Raw -Encoding UTF8
$userContentRaw = Get-Content -Path (Join-Path $RepoRoot 'chrome\userContent.css') -Raw -Encoding UTF8
Write-Utf8NoBom $targetUserChrome $userChromeRaw
Write-Utf8NoBom $targetUserContent $userContentRaw
Write-Ok 'Updated user.js, userChrome.css, and userContent.css'

# ============================================================================
# 6. Configure Wallpaper Engine Playback (Keep Running on Focus/Maximized, Preserve Fullscreen Pause/Stop)
# ============================================================================
Write-Step 'Configuring Wallpaper Engine playback settings...'
$weInfo = Find-WallpaperEngineInstall
$weConfigBackedUp = $false
$weConfigPath = $null

if ($weInfo) {
  $weConfigPath = $weInfo.ConfigPath
  Copy-Item $weConfigPath (Join-Path $backupDir 'wallpaper_engine_config.json') -Force
  $weConfigBackedUp = $true

  $wasWeRunning = [bool](Get-Process -Name 'wallpaper32', 'wallpaper64' -ErrorAction SilentlyContinue)
  if ($wasWeRunning) {
    Stop-ProcessesSafely @('wallpaper32', 'wallpaper64')
  }

  $weRaw = (Get-Content -Path $weConfigPath -Raw -Encoding UTF8).TrimStart([char]0xFEFF)
  $weJson = $weRaw | ConvertFrom-Json

  $updatedUsers = 0
  foreach ($prop in $weJson.PSObject.Properties) {
    if ($prop.Name.StartsWith('?') -or $prop.Name -eq 'general') {
      continue
    }
    $userObj = $prop.Value
    $hasUserSettings =
      ($null -ne $userObj) -and
      ($userObj.PSObject.Properties['general']) -and
      ($null -ne $userObj.general) -and
      ($userObj.general.PSObject.Properties['user']) -and
      ($null -ne $userObj.general.user)

    if ($hasUserSettings) {
      $u = $userObj.general.user
      $u | Add-Member -MemberType NoteProperty -Name 'playbackfocus' -Value 'run' -Force
      $u | Add-Member -MemberType NoteProperty -Name 'playbackmaximized' -Value 'run' -Force

      $fsProp = $u.PSObject.Properties['playbackfullscreen']
      $fsVal = if ($fsProp) { [string]$fsProp.Value } else { '' }
      if ($fsVal -notin @('pause', 'stop')) {
        $u | Add-Member -MemberType NoteProperty -Name 'playbackfullscreen' -Value 'pause' -Force
        Write-Warn "Set playbackfullscreen = 'pause' (was '$fsVal') to protect gaming FPS"
      } else {
        Write-Ok "Preserved playbackfullscreen = '$fsVal'"
      }
      $updatedUsers += 1
    }
  }

  if ($updatedUsers -gt 0) {
    $serialized = $weJson | ConvertTo-Json -Depth 32
    Write-Utf8NoBom $weConfigPath "$serialized`r`n"
    Write-Ok "Updated Wallpaper Engine config: $weConfigPath (playbackfocus=run, playbackmaximized=run)"
  } else {
    Write-Warn "No user settings block found inside $weConfigPath"
  }

  $weExe = @('wallpaper64.exe', 'wallpaper32.exe') |
    ForEach-Object { Join-Path $weInfo.WeDir $_ } |
    Where-Object { Test-Path $_ } |
    Select-Object -First 1

  if ($weExe) {
    Start-Process -FilePath $weExe -WorkingDirectory $weInfo.WeDir
    Write-Ok "Started Wallpaper Engine: $weExe"
  }
} else {
  Write-Warn 'Wallpaper Engine config.json not found on C:, D:, or E:. Skipped WE step.'
}

# Save backup metadata for deterministic restore.ps1
$meta = [ordered]@{
  createdAt = (Get-Date).ToString('o')
  zenProfile = $zenProfile
  hadUserJs = $hadUserJs
  hadUserChrome = $hadUserChrome
  hadUserContent = $hadUserContent
  weConfigPath = $weConfigPath
  weConfigBackedUp = $weConfigBackedUp
}
Write-Utf8NoBom (Join-Path $backupDir 'metadata.json') ($meta | ConvertTo-Json -Depth 8)
Write-Ok "Backup saved to $backupDir"

# ============================================================================
# 7. Launch Zen Browser
# ============================================================================
Write-Step 'Launching Zen Browser...'
Start-Process -FilePath $zenExe
Write-Ok 'Installation complete!'
