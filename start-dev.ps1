$ErrorActionPreference = 'Stop'

$repoRoot = $PSScriptRoot
$frontendPath = Join-Path $repoRoot 'frontend'
$gtfsPath = Join-Path $repoRoot 'data\gtfs\go'
$requiredGTFSFiles = @('routes.txt', 'trips.txt', 'stops.txt', 'shapes.txt')

if (-not (Get-Command go -ErrorAction SilentlyContinue)) {
    throw 'Go is required. Install Go and reopen this terminal.'
}
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw 'Node.js and npm are required. Install them and reopen this terminal.'
}

$envFile = Join-Path $repoRoot '.env'
if (-not (Test-Path $envFile)) {
    throw 'Missing .env. Add your METROLINX_KEY there before starting GOTrace.'
}
if (-not (Select-String -Path $envFile -Pattern '^\s*METROLINX_KEY\s*=\s*\S.*$' -Quiet)) {
    throw 'The .env file must contain a non-empty METROLINX_KEY entry.'
}

foreach ($filename in $requiredGTFSFiles) {
    if (-not (Test-Path (Join-Path $gtfsPath $filename))) {
        throw "Missing GTFS file $filename. Place routes.txt, trips.txt, stops.txt, and shapes.txt under data\gtfs\go."
    }
}

if (-not (Test-Path (Join-Path $frontendPath 'node_modules'))) {
    Write-Host 'Installing frontend dependencies...'
    Push-Location $frontendPath
    try {
        & npm ci
        if ($LASTEXITCODE -ne 0) {
            throw "npm ci failed with exit code $LASTEXITCODE."
        }
    }
    finally {
        Pop-Location
    }
}

$shellPath = (Get-Process -Id $PID).Path
if (-not $shellPath) {
    throw 'Could not locate the current PowerShell executable.'
}

function Start-DevTerminal {
    param(
        [string]$Title,
        [string]$WorkingDirectory,
        [string]$Command
    )

    $quotedTitle = "'" + $Title.Replace("'", "''") + "'"
    $quotedDirectory = "'" + $WorkingDirectory.Replace("'", "''") + "'"
    $script = "`$Host.UI.RawUI.WindowTitle = $quotedTitle; Set-Location -LiteralPath $quotedDirectory; $Command"
    $encodedScript = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($script))

    Start-Process `
        -FilePath $shellPath `
        -ArgumentList @('-NoExit', '-EncodedCommand', $encodedScript) `
        -WorkingDirectory $WorkingDirectory `
        -PassThru
}

$apiTerminal = Start-DevTerminal `
    -Title 'GOTrace API' `
    -WorkingDirectory $repoRoot `
    -Command 'go run ./cmd/server'

$frontendTerminal = Start-DevTerminal `
    -Title 'GOTrace Frontend' `
    -WorkingDirectory $frontendPath `
    -Command 'npm run dev'

Write-Host 'GOTrace is starting in two new PowerShell windows.'
Write-Host 'Frontend: http://127.0.0.1:5173'
Write-Host "API terminal PID: $($apiTerminal.Id) | Frontend terminal PID: $($frontendTerminal.Id)"
Write-Host 'Close each terminal with Ctrl+C to stop its server.'
