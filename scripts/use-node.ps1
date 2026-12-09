# Dot-source from the repository root: . .\scripts\use-node.ps1
# Selects a runtime for this terminal only; global Node and User Path are unchanged.
$projectRoot = Split-Path $PSScriptRoot -Parent
$targetVersion = (Get-Content -LiteralPath (Join-Path $projectRoot '.node-version') -Raw).Trim()
$localNode = Join-Path $projectRoot '.tooling\node\node_modules\node\bin\node.exe'
$nodeExecutable = if (Test-Path -LiteralPath $localNode) {
    (Resolve-Path -LiteralPath $localNode).Path
} else {
    (Get-Command node.exe -CommandType Application -ErrorAction Stop).Source
}
$actualVersion = & $nodeExecutable -p 'process.versions.node'
if ($LASTEXITCODE -ne 0 -or [version]$actualVersion -lt [version]$targetVersion) {
    throw "Node $targetVersion+ diperlukan. Pasang Node sesuai .node-version atau runtime lokal sesuai README."
}

# npm.cmd bundled with a global Node installation can select that old Node
# directly. Resolve its CLI and launch it with the selected executable instead.
$npmCli = $null
foreach ($command in @(Get-Command npm.cmd -All -CommandType Application -ErrorAction Stop)) {
    $candidate = Join-Path (Split-Path $command.Source) 'node_modules\npm\bin\npm-cli.js'
    if (Test-Path -LiteralPath $candidate) {
        $npmCli = (Resolve-Path -LiteralPath $candidate).Path
        break
    }
}
if (-not $npmCli) {
    throw 'npm CLI tidak ditemukan. Pasang Node beserta npm, lalu ulangi aktivasi.'
}
$shimDirectory = Join-Path $projectRoot '.tooling\runtime-bin'
New-Item -ItemType Directory -Path $shimDirectory -Force | Out-Null
$launcher = '@echo off' + [Environment]::NewLine + ('"{0}" "{1}" %*' -f $nodeExecutable, $npmCli)
[IO.File]::WriteAllText((Join-Path $shimDirectory 'npm.cmd'), $launcher, (New-Object Text.UTF8Encoding($false)))
$nodeDirectory = Split-Path $nodeExecutable
$remainingPath = $env:Path -split ';' | Where-Object {
    $_ -and $_ -ine $nodeDirectory -and $_ -ine $shimDirectory
}
$env:Path = (@($nodeDirectory, $shimDirectory) + @($remainingPath)) -join ';'
Write-Output "Node $actualVersion aktif pada terminal ini."
