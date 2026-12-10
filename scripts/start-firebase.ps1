param([ValidateSet('start', 'test', 'data-test')][string]$Action = 'start')
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'use-node.ps1')
$projectRoot = Split-Path $PSScriptRoot -Parent
if (-not (Get-Command java.exe -ErrorAction SilentlyContinue)) {
    $studioJava = Join-Path $env:ProgramFiles 'Android\Android Studio\jbr'
    if (-not (Test-Path (Join-Path $studioJava 'bin\java.exe'))) {
        throw 'Java 21+ diperlukan untuk emulator Firebase. Gunakan JDK Android Studio atau JAVA_HOME yang sesuai.'
    }
    $env:JAVA_HOME = $studioJava
    $env:Path = (Join-Path $studioJava 'bin') + ';' + $env:Path
}
Push-Location $projectRoot
try {
    $cli = Join-Path $projectRoot 'node_modules\firebase-tools\lib\bin\firebase.js'
    if (-not (Test-Path $cli)) { throw 'Jalankan npm.cmd ci terlebih dahulu.' }
    if ($Action -eq 'data-test') {
        & node $cli emulators:exec --project demo-mahendra-booking --only auth,firestore 'npm run test:emulator -w @mahendra/api'
    } elseif ($Action -eq 'test') {
        & node $cli emulators:exec --project demo-mahendra-booking --only auth,firestore 'node --import tsx apps/api/scripts/firebase-smoke.ts'
    } else {
        & node $cli emulators:start --project demo-mahendra-booking --only auth,firestore
    }
    $emulatorExitCode = $LASTEXITCODE
} finally {
    Pop-Location
}
if ($emulatorExitCode -ne 0) { throw "Firebase emulator gagal (exit $emulatorExitCode)." }
