$ErrorActionPreference = 'Stop'
$node = (Get-Command node -ErrorAction Stop).Source
$helper = Join-Path $PSScriptRoot 'phoenix-local-helper.cjs'
if (-not (Test-Path $helper)) { throw "Helper file not found: $helper" }
$helper = (Resolve-Path $helper).Path
$protocol = 'HKCU:\Software\Classes\phoenix'
New-Item -Path $protocol -Force | Out-Null
Set-Item -Path $protocol -Value 'URL:Phoenix Local Workspace Protocol'
New-ItemProperty -Path $protocol -Name 'URL Protocol' -Value '' -PropertyType String -Force | Out-Null
$command = Join-Path $protocol 'shell\open\command'
New-Item -Path $command -Force | Out-Null

# A protocol handler launched directly as node.exe gets a transient console from
# some browsers/Windows configurations. Start CMD with /k so the interactive
# Y/N prompt, Git output, and any errors remain visible instead of flashing shut.
$cmdExe = Join-Path $env:WINDIR 'System32\cmd.exe'
$commandValue = '"' + $cmdExe + '" /d /k ""' + $node + '" "' + $helper + '" "%1""'
Set-Item -Path $command -Value $commandValue
Write-Host 'Phoenix protocol handler installed for your Windows account.' -ForegroundColor Green
Write-Host 'Phoenix links will open a persistent CMD window for the Y/N prompt and Git output.' -ForegroundColor Cyan
Write-Host 'After successful setup, the helper will still launch VS Code with the prepared folder.' -ForegroundColor Green
Write-Host 'To uninstall, run: Remove-Item HKCU:\Software\Classes\phoenix -Recurse -Force'
