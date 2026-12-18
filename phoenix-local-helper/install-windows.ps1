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
$quotedNode = '"' + $node.Replace('"','\"') + '"'
$quotedHelper = '"' + $helper.Replace('"','\"') + '"'
Set-Item -Path $command -Value ($quotedNode + ' ' + $quotedHelper + ' "%1"')
Write-Host 'Phoenix protocol handler installed for your Windows account.' -ForegroundColor Green
Write-Host 'It runs only when you click a Phoenix workspace link and asks before making changes.'
Write-Host 'To uninstall, run: Remove-Item HKCU:\Software\Classes\phoenix -Recurse -Force'
