param([string]$Studio = "$env:ProgramFiles\Huawei\DevEco Studio", [switch]$Public)

$ErrorActionPreference = 'Stop'
$mode = if ($Public) { 'release' } else { 'debug' }
$flavor = if ($Public) { 'personal' } else { 'internal' }
$project = Split-Path $PSScriptRoot -Parent
& "$Studio\tools\node\node.exe" (Join-Path $PSScriptRoot 'package-home.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Offline home packaging failed.' }
$sdk = Join-Path $Studio 'sdk'
$metadata = Get-Content -LiteralPath "$sdk\default\sdk-pkg.json" -Raw | ConvertFrom-Json
if ($metadata.data.version -ne '26.0.1.130') {
    throw "Expected SDK 26.0.1.130. Found $($metadata.data.version) in $sdk."
}

# Keep the installed SDK read-only. Windows must be able to resolve the image
# transcoder dependencies when restool starts from its own executable directory.
$cache = Join-Path $env:LOCALAPPDATA 'WenjuHarmony\BuildTools\26.0.1.130'
$localSdk = Join-Path $cache 'sdk'
$tools = "$localSdk\default\openharmony\toolchains"

function Copy-SdkLevel([string]$Source, [string]$Destination, [string]$ExpandedChild) {
    [void][IO.Directory]::CreateDirectory($Destination)
    foreach ($item in Get-ChildItem -LiteralPath $Source -Force) {
        $target = Join-Path $Destination $item.Name
        if ($item.PSIsContainer) {
            if ($item.Name -ne $ExpandedChild -and !(Test-Path -LiteralPath $target)) {
                New-Item -ItemType Junction -Path $target -Target $item.FullName | Out-Null
            }
        } else {
            Copy-Item -LiteralPath $item.FullName -Destination $target -Force
        }
    }
}

Copy-SdkLevel $sdk $localSdk 'default'
Copy-SdkLevel "$sdk\default" "$localSdk\default" 'openharmony'
Copy-SdkLevel "$sdk\default\openharmony" "$localSdk\default\openharmony" 'toolchains'
Copy-SdkLevel "$sdk\default\openharmony\toolchains" $tools ''
$hms = "$sdk\default\hms\toolchains\lib"
$preview = "$sdk\default\openharmony\previewer\common\bin"
foreach ($name in 'libtextureSuperCompress','libastc_encoder_shared','liblz4_shared') {
    Copy-Item -LiteralPath "$hms\$name.dll" -Destination $tools -Force
}
foreach ($name in 'libsec_shared','libcjson','libhilog','libskia_canvaskit','libexpat','libjsoncpp','libhmicuuc') {
    Copy-Item -LiteralPath "$preview\$name.dll" -Destination $tools -Force
}

$oldSdk = $env:DEVECO_SDK_HOME
$oldJava = $env:JAVA_HOME
$oldPath = $env:Path
Push-Location -LiteralPath $project
try {
    $env:DEVECO_SDK_HOME = $localSdk
    $env:JAVA_HOME = "$Studio\jbr"
    $env:Path = "$hms;$preview;$Studio\tools\node;$Studio\tools\ohpm\bin;$Studio\jbr\bin;$oldPath"
    & (Join-Path $PSScriptRoot 'prepare-internal.ps1') -Public:$Public
    & "$Studio\tools\ohpm\bin\ohpm.bat" install
    if ($LASTEXITCODE -ne 0) { throw "ohpm install exited with $LASTEXITCODE." }
    & "$Studio\tools\hvigor\bin\hvigorw.bat" --mode module -p product=default -p module=entry@default -p "buildMode=$mode" assembleHap --no-daemon
    if ($LASTEXITCODE -ne 0) { throw "assembleHap exited with $LASTEXITCODE." }
    $hap = Join-Path $project 'entry\build\default\outputs\default\entry-default-unsigned.hap'
    $out = Join-Path $project 'verification\distribution'
    [void][IO.Directory]::CreateDirectory($out)
    $file = Join-Path $out "wenju-2in1-$flavor-unsigned.hap"
    if ($Public) {
        & python -X utf8 (Join-Path $project 'tests\check_bundle.py') $hap --public
        if ($LASTEXITCODE -ne 0) { throw 'Public package validation failed.' }
    }
    Copy-Item -LiteralPath $hap -Destination $file -Force
    Write-Output "Verified build output: $file"
} finally {
    & (Join-Path $PSScriptRoot 'prepare-internal.ps1') -Public | Out-Null
    $env:DEVECO_SDK_HOME = $oldSdk
    $env:JAVA_HOME = $oldJava
    $env:Path = $oldPath
    Pop-Location
}
