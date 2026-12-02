param(
  [switch]$WithTests,
  [ValidateSet('Integration', 'Local')][string]$Environment,
  [ValidateNotNullOrEmpty()][string]$ApiBase
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'environment.ps1')
$MobileRoot = Join-Path $ProjectRoot 'mobile'
if (!$env:ANDROID_HOME -and !$env:ANDROID_SDK_ROOT -and !(Test-Path -LiteralPath (Join-Path $MobileRoot 'android/local.properties'))) {
  throw 'Android SDK is not configured. Set ANDROID_HOME/ANDROID_SDK_ROOT or mobile/android/local.properties; no SDK is installed automatically.'
}

$previousAssets = $env:ZHISHI_WEB_ASSETS
$previousApiBase = $env:VITE_API_BASE
$sourceSha = git -C $ProjectRoot rev-parse HEAD
Assert-NativeSuccess 'Read source SHA'
$changes = git -C $ProjectRoot status --porcelain --untracked-files=normal
Assert-NativeSuccess 'Check working tree'
$dirty = [bool]$changes
$output = Join-Path $ProjectRoot 'deliverables'
$apk = Join-Path $output 'CampusWeave-debug.apk'
$testApk = Join-Path $output 'CampusWeave-androidTest.apk'

try {
  $env:ZHISHI_WEB_ASSETS = $null
  if ($PSBoundParameters.ContainsKey('ApiBase')) {
    if ([string]::IsNullOrWhiteSpace($ApiBase)) { throw '-ApiBase requires a non-empty URL.' }
    $env:VITE_API_BASE = $ApiBase
  } elseif ($Environment -eq 'Integration') {
    $env:VITE_API_BASE = 'https://8.155.129.14'
  } elseif ($Environment -eq 'Local') {
    $env:VITE_API_BASE = 'http://10.0.2.2:8000'
  }

  Push-Location $MobileRoot
  try {
    $configuredApiBase = node --input-type=module -e "import { productionApiBase } from './api-environment.mjs'; process.stdout.write(productionApiBase() ?? '');"
    Assert-NativeSuccess 'Resolve VITE_API_BASE (run npm ci in mobile first)'
    $effectiveApiBase = 'http://127.0.0.1:8000'
    if ($configuredApiBase) {
      $env:VITE_API_BASE = $configuredApiBase
      $effectiveApiBase = $configuredApiBase
    }
    Write-Host "Source SHA: $sourceSha"
    Write-Host "Working tree dirty: $dirty"
    Write-Host "API Base URL: $effectiveApiBase"
    Write-Host 'Build type: Android Debug'
    npm.cmd run android:sync
    Assert-NativeSuccess 'Web build and Capacitor sync'
    $capConfig = Get-Content -LiteralPath 'android/app/src/main/assets/capacitor.config.json' -Raw -Encoding UTF8 | ConvertFrom-Json
    Write-Host "Product: $($capConfig.appName)"
    Push-Location (Join-Path $MobileRoot 'android')
    try {
      $tasks = @(':app:assembleDebug')
      if ($WithTests) { $tasks += ':app:assembleDebugAndroidTest' }
      & .\gradlew.bat @tasks --no-daemon
      Assert-NativeSuccess 'Android build'
    } finally { Pop-Location }
  } finally { Pop-Location }
  New-Item -ItemType Directory -Force -Path $output | Out-Null
  Copy-Item -LiteralPath (Join-Path $MobileRoot 'android/app/build/outputs/apk/debug/app-debug.apk') -Destination $apk -Force
  if ($WithTests) {
    Copy-Item -LiteralPath (Join-Path $MobileRoot 'android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk') -Destination $testApk -Force
    Write-Host "Android instrumentation test APK: $testApk"
  }
  Write-Host "APK: $apk"
} finally {
  $env:VITE_API_BASE = $previousApiBase
  $env:ZHISHI_WEB_ASSETS = $previousAssets
}
