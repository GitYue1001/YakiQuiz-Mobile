# YakiQuiz Android - build script (no Gradle: aapt2 + javac + d8 + zipalign + apksigner)
# Usage: powershell -File android/build.ps1
$ErrorActionPreference = "Stop"

$ROOT     = $PSScriptRoot
$SDK      = if ($env:ANDROID_TOOLS_DIR) { $env:ANDROID_TOOLS_DIR } else { Join-Path $HOME "YakiBuild\tools" }
$JDK      = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { (Get-ChildItem "$SDK\jdk" -Directory | Select-Object -First 1).FullName }
$BT       = (Get-ChildItem "$SDK\buildtools_raw" -Directory | Select-Object -First 1).FullName
$AJAR     = (Get-ChildItem "$SDK\platform_raw" -Directory | Select-Object -First 1).FullName + "\android.jar"
$APP      = "$ROOT\app"
$BUILD    = "$ROOT\build\package"
$DIST     = "$ROOT\dist"
$KS = $env:YQ_KEYSTORE_PATH
if (-not $KS -or -not $env:YQ_KEYSTORE_PASS) { throw 'Set YQ_KEYSTORE_PATH and YQ_KEYSTORE_PASS locally before signing.' }
$APK_NAME = "YakiQuiz-Android-0.1.1.apk"

$env:JAVA_HOME = $JDK
foreach ($p in @($JDK, $BT, $AJAR)) { if (-not (Test-Path $p)) { throw "missing tool: $p" } }

Write-Host "JDK : $JDK"
Write-Host "BT  : $BT"

if (Test-Path -LiteralPath $BUILD) {
    $resolvedBuild = Get-Item -LiteralPath $BUILD -Force
    $expectedBuild = Join-Path (Resolve-Path -LiteralPath $ROOT).Path "build\package"
    if ($resolvedBuild.FullName -ne $expectedBuild -or ($resolvedBuild.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Unexpected build directory: $($resolvedBuild.FullName)"
    }
    Remove-Item -LiteralPath $resolvedBuild.FullName -Recurse -Force
}
if (-not (Test-Path "$APP\assets\atlas\library.js")) { throw "Run tools/import_atlas.py before building" }
$assets = "$BUILD\apk-assets"
$extra = "$BUILD\apk_extra"
New-Item -ItemType Directory -Force -Path "$BUILD\gen", "$BUILD\classes", "$BUILD\dex", $DIST, $assets, $extra | Out-Null
Get-ChildItem -LiteralPath "$APP\assets" | Where-Object Name -NotIn @("audio", "data") |
    Copy-Item -Destination $assets -Recurse
# v3.0.7 ships only the studio kana pack (assets/audio/kana/*.mp3). The legacy v1.x
# assets/audio/{k,l,w}/*.m4a trees stay out of the APK, as does data/audio.js below.
$kanaAudioSrc = "$APP\assets\audio\kana"
if (-not (Test-Path -LiteralPath $kanaAudioSrc)) { throw "missing kana audio directory: $kanaAudioSrc" }
$kanaAudio = @(Get-ChildItem -LiteralPath $kanaAudioSrc -Filter "*.mp3" -File)
if ($kanaAudio.Count -eq 0) { throw "no *.mp3 files found in $kanaAudioSrc" }
New-Item -ItemType Directory -Force -Path "$assets\audio\kana" | Out-Null
$kanaAudio | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination "$assets\audio\kana" }
Write-Host "kana audio: $($kanaAudio.Count) MP3s -> assets\audio\kana"
New-Item -ItemType Directory -Path "$assets\data" | Out-Null
Get-ChildItem -LiteralPath "$APP\assets\data" -File | Where-Object Name -ne "audio.js" |
    Copy-Item -Destination "$assets\data"
$jars = @(Get-ChildItem -LiteralPath "$APP\libs" -Filter "*.jar" -File | ForEach-Object { $_.FullName })
$classPath = (@($AJAR) + $jars) -join [IO.Path]::PathSeparator

function Run([string]$exe, [string[]]$cmdArgs, [string]$label) {
    $out = "$BUILD\_out.txt"; $err = "$BUILD\_err.txt"
    $prev = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    & $exe @cmdArgs 1> $out 2> $err
    $code = $LASTEXITCODE
    $ErrorActionPreference = $prev
    $outLines = @(Get-Content $out -ErrorAction SilentlyContinue)
    $errLines = @(Get-Content $err -ErrorAction SilentlyContinue)
    if ($code -ne 0) {
        Write-Host "--- stderr ---"
        $errLines | Select-Object -Last 25 | ForEach-Object { Write-Host $_ }
        Write-Host "--- stdout ---"
        $outLines | Select-Object -Last 25 | ForEach-Object { Write-Host $_ }
        throw "FAILED: $label (exit $code)"
    }
    return @{ Out = $outLines; Err = $errLines }
}

Write-Host "`n[1/6] aapt2 compile"
Run "$BT\aapt2.exe" @("compile", "--dir", "$APP\res", "-o", "$BUILD\res.zip") "aapt2 compile"

Write-Host "[2/6] aapt2 link"
Run "$BT\aapt2.exe" @(
    "link", "-o", "$BUILD\base.apk", "-I", "$AJAR",
    "--manifest", "$APP\AndroidManifest.xml",
    "-A", $assets,
    "--java", "$BUILD\gen",
    "--min-sdk-version", "26",
    "--target-sdk-version", "34",
    "--version-code", "42",
    "--version-name", "0.1.1",
    "-0", "vvm",
    "--auto-add-overlay",
    "$BUILD\res.zip"
) "aapt2 link"

Write-Host "[3/6] javac"
$sources = @()
$sources += Get-ChildItem "$BUILD\gen" -Recurse -Filter *.java | ForEach-Object { $_.FullName }
$sources += Get-ChildItem "$APP\src" -Recurse -Filter *.java | ForEach-Object { $_.FullName }
$argFile = "$BUILD\sources.txt"
($sources | ForEach-Object { '"' + ($_ -replace '\\', '\\') + '"' }) | Set-Content -Path $argFile -Encoding ASCII
Run "$JDK\bin\javac.exe" @(
    "-encoding", "UTF-8", "-source", "8", "-target", "8", "-nowarn",
    "-classpath", $classPath,
    "-d", "$BUILD\classes", "@$argFile"
) "javac"

Write-Host "[4/6] d8"
Run "$JDK\bin\jar.exe" @("cf", "$BUILD\classes.jar", "-C", "$BUILD\classes", ".") "jar"
Run "$BT\d8.bat" (@("--release", "--min-api", "26", "--lib", "$AJAR", "--output", "$BUILD\dex", "$BUILD\classes.jar") + $jars) "d8"

Write-Host "[5/6] package"
$entries = @(Get-ChildItem -LiteralPath "$BUILD\dex" -File -Filter "classes*.dex" | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination $extra
    $_.Name
})
foreach ($abi in @("arm64-v8a")) {
    $abiDir = "$APP\jniLibs\$abi"
    if (-not (Test-Path -LiteralPath $abiDir)) { throw "missing native library directory: $abiDir" }
    New-Item -ItemType Directory -Force -Path "$extra\lib\$abi" | Out-Null
    $nativeLibs = @(Get-ChildItem -LiteralPath $abiDir -Filter "*.so" -File)
    if ($nativeLibs.Count -eq 0) { throw "no .so files found in $abiDir" }
    foreach ($lib in $nativeLibs) {
        Copy-Item -LiteralPath $lib.FullName -Destination "$extra\lib\$abi"
        $entries += "lib/$abi/$($lib.Name)"
    }
}
Push-Location $extra
try {
    Run "$BT\aapt.exe" (@("add", "$BUILD\base.apk") + $entries) "aapt add"
} finally { Pop-Location }
Run "$BT\zipalign.exe" @("-p", "-f", "4", "$BUILD\base.apk", "$BUILD\aligned.apk") "zipalign"

# aapt2 (Windows) writes nested asset paths with '\' separators; Android needs '/'
Write-Host "[5b/6] normalize asset paths"
if ($env:YQ_ELECTRON_NODE) {
    $env:ELECTRON_RUN_AS_NODE = '1'
    $fix = Start-Process -FilePath $env:YQ_ELECTRON_NODE -ArgumentList @("`"$ROOT\tools\fix-asset-paths.js`"", "`"$BUILD\aligned.apk`"") -Wait -NoNewWindow -PassThru -RedirectStandardOutput "$BUILD\fix.log" -RedirectStandardError "$BUILD\fix.err"
    if ($fix.ExitCode -ne 0) { throw 'fix-asset-paths failed' }
} else {
    Run 'node' @("$ROOT\tools\fix-asset-paths.js", "$BUILD\aligned.apk") 'fix-asset-paths' | ForEach-Object { $_.Out | ForEach-Object { Write-Host "  $_" } }
}

Write-Host "[6/6] sign"
if (-not (Test-Path $KS -PathType Leaf)) { throw 'Existing signing key required' }
$outApk = Join-Path $DIST $APK_NAME
if (Test-Path $outApk) { Remove-Item $outApk -Force }
Run "$BT\apksigner.bat" @(
    "sign", "--ks", $KS, "--ks-pass", "env:YQ_KEYSTORE_PASS", "--key-pass", "env:YQ_KEYSTORE_PASS",
    "--v1-signing-enabled", "true", "--v2-signing-enabled", "true", "--v3-signing-enabled", "true",
    "--out", $outApk, "$BUILD\aligned.apk"
) "apksigner sign"

Write-Host "`n=== verify ==="
$v = Run "$BT\apksigner.bat" @("verify", "--print-certs", $outApk) "apksigner verify"
$v.Out | ForEach-Object { Write-Host $_ }
$badging = Run "$BT\aapt.exe" @("dump", "badging", $outApk) "aapt badging"
$badging.Out | Select-Object -First 6 | ForEach-Object { Write-Host $_ }

$sizeMb = [math]::Round((Get-Item $outApk).Length / 1MB, 2)
Write-Host "`nAPK: $outApk  ($sizeMb MB)"
Write-Host "done."
