param([string]$WebProject = 'C:\Alpaca\teachagent-b3', [switch]$Public)
$ErrorActionPreference = 'Stop'
$key = if ($Public) { '' } else { $env:WENJU_TEAM_API_KEY }
if (-not $Public -and [string]::IsNullOrWhiteSpace($key)) {
    $catalog = Join-Path $WebProject 'js\models\ModelCatalog.js'
    if (Test-Path -LiteralPath $catalog) {
        $sourceText = [IO.File]::ReadAllText($catalog)
        $match = [regex]::Match($sourceText, 'DEFAULT_SILICONFLOW_KEY\s*=\s*["''](sk-[A-Za-z0-9_-]+)["'']')
        if ($match.Success) { $key = $match.Groups[1].Value }
    }
}
if ([string]::IsNullOrWhiteSpace($key)) { $key = '' }
$literal = ConvertTo-Json -InputObject $key -Compress
$dest = Join-Path (Split-Path $PSScriptRoot -Parent) 'entry\src\main\ets\private\TeamConfig.ets'
[void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest))
[IO.File]::WriteAllText($dest, "export const TEAM_KEY: string = $literal;" + [Environment]::NewLine)
if ($key.Length) { Write-Output 'Internal provider configured.' } else { Write-Output 'No team credential. A personal provider can be configured.' }
