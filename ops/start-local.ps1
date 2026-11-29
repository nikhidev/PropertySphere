param([switch]$Production)
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $project
$directory = Join-Path $project '.data'
[void][IO.Directory]::CreateDirectory($directory)
$passwordFile = Join-Path $directory 'local-accounts.json'

if (!(Test-Path -LiteralPath $passwordFile)) {
    $credentials = [ordered]@{}
    foreach ($name in 'owner','broker','prospect','alternate','tenant','facility','admin') {
        $credentials[$name] = [guid]::NewGuid().ToString('N')
    }
    $json = $credentials | ConvertTo-Json
    [IO.File]::WriteAllText($passwordFile, '', [Text.UTF8Encoding]::new($false))
    $userSid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    icacls.exe $passwordFile /inheritance:r /grant:r ("*" + $userSid + ":(F)") '*S-1-5-18:(F)' | Out-Null
    if ($LASTEXITCODE) { throw 'Could not protect the local password file.' }
    [IO.File]::WriteAllText($passwordFile, $json, [Text.UTF8Encoding]::new($false))
}

$env:ACCOUNT_PASSWORDS = Get-Content -LiteralPath $passwordFile -Raw
$env:DEMO_MODE = '0'
$env:NEXT_TELEMETRY_DISABLED = '1'
if ($Production) { npm.cmd start } else { npm.cmd run dev }
exit $LASTEXITCODE
