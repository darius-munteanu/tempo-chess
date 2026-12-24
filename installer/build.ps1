# Builds dist\ and build\Tempo-Setup-<version>.exe. Needs Node.js, Python 3.12 and Inno Setup 6.
# Use -SkipInstaller to prepare only what you need to run from source.
param([switch]$SkipInstaller)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Set-Location (Split-Path $PSScriptRoot)

function Invoke-Step([scriptblock]$Command) {
    & $Command
    if ($LASTEXITCODE) { throw "Failed ($LASTEXITCODE): $Command" }
}
function Get-Download($Url, $Hash) {
    $file = Join-Path 'build\downloads' (Split-Path $Url -Leaf)
    if (-not (Test-Path $file)) { Invoke-WebRequest $Url -OutFile $file -UseBasicParsing }
    if ((Get-FileHash $file).Hash -ne $Hash) { Remove-Item $file; throw "Checksum mismatch: $Url" }
    $file
}
New-Item -ItemType Directory -Force 'build\downloads' | Out-Null

if (-not (Test-Path 'engine\stockfish\*.exe')) {
    $zip = Get-Download 'https://github.com/official-stockfish/Stockfish/releases/download/sf_19/stockfish-windows-x86-64-universal.zip' '3c8bf1f9ea66a09350a40df4f632288285ac206d99f33ab5842c408fc30b48a7'
    Expand-Archive $zip 'engine' -Force
}
Invoke-Step { npm.cmd ci --no-audit --no-fund }
Invoke-Step { npm.cmd run build }
if ($SkipInstaller) { return }

$app = 'build\app'
if (Test-Path $app) { Remove-Item $app -Recurse -Force }
New-Item -ItemType Directory -Force "$app\licenses" | Out-Null
$zip = Get-Download 'https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip' '4acbed6dd1c744b0376e3b1cf57ce906f9dc9e95e68824584c8099a63025a3c3'
Expand-Archive $zip "$app\python"
# Paths are relative to the python folder: the server code, then its packages.
Set-Content "$app\python\python312._pth" "python312.zip`n.`n..\server`n..\packages" -Encoding ascii
Invoke-Step { py -3.12 -m pip install --quiet --disable-pip-version-check --no-compile --target "$app\packages" -r requirements.txt }
if (Test-Path "$app\packages\bin") { Remove-Item "$app\packages\bin" -Recurse }

$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$code = "$app\versions\$version"
New-Item -ItemType Directory "$app\server", "$app\assets", "$code\server" | Out-Null
Copy-Item installer\launcher\*.py "$app\server"
Copy-Item assets\chess.ico "$app\assets"
Move-Item "$app\packages" $code
Get-ChildItem server\*.py -Exclude build_reference.py | Copy-Item -Destination "$code\server"
Copy-Item assets, dist, extension, engine $code -Recurse
# Edge writes this when it loads the extension from source.
Remove-Item "$code\extension\_metadata" -Recurse -ErrorAction SilentlyContinue
Remove-Item "$code\engine\stockfish\wiki" -Recurse -ErrorAction SilentlyContinue
Copy-Item LICENSE, THIRD-PARTY-NOTICES.md, README.md $app
Copy-Item ui\public\pieces\LICENSE.txt "$app\licenses\chessnut-pieces.txt"
foreach ($name in 'react', 'react-dom', 'scheduler', 'chess.js', 'lucide-react', '@fontsource-variable/inter', '@fontsource-variable/manrope') {
    Copy-Item "node_modules\$name\LICENSE" "$app\licenses\$($name -replace '[@/]', '_').txt"
}

$iscc = @("$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe", "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $iscc) { throw 'Install Inno Setup 6: winget install JRSoftware.InnoSetup' }
Invoke-Step { & $iscc /Qp "/DAppVersion=$version" installer\tempo.iss }
Get-FileHash "build\Tempo-Setup-$version.exe"
