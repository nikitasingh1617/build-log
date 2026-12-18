$ErrorActionPreference = 'Stop'
$protocol = 'HKCU:\Software\Classes\phoenix'
if (Test-Path $protocol) { Remove-Item $protocol -Recurse -Force; Write-Host 'Phoenix protocol handler removed.' } else { Write-Host 'Phoenix protocol handler was not installed.' }
