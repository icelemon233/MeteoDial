$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$assets = Join-Path $root 'assets'
$brand = Join-Path $assets 'brand'
$metadata = Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json
& node (Join-Path $PSScriptRoot 'cinna-icons.mjs')
if ($LASTEXITCODE -ne 0) { throw '图标配对或校验失败。' }
$pair = Get-Content -Raw (Join-Path $PSScriptRoot 'icon-set.json') | ConvertFrom-Json
$files = [ordered]@{}
foreach ($name in 'icon.ico','brand/cinna-weather-source.png','brand/portrait.png',
    'brand/app-icon-32.png','brand/app-icon-256.png','brand/app-icon-dark-32.png','brand/app-icon-dark-256.png') {
  $files[$name] = (Get-FileHash -LiteralPath (Join-Path $assets $name) -Algorithm SHA256).Hash.ToLowerInvariant()
}
$manifest = [ordered]@{
  product=$metadata.build.productName
  developer='Cinna'
  version=$metadata.version
  variant='weather-barometer'
  sourceVersion=$pair.version
  editions=@($pair.edition,$pair.dark.edition)
  icoSizes=@(16,20,24,32,40,48,64,96,128,256)
  files=$files
}
$json = ($manifest | ConvertTo-Json -Depth 5).Replace("`r`n","`n") + "`n"
[IO.File]::WriteAllText((Join-Path $brand 'manifest.json'), $json, [Text.UTF8Encoding]::new($false))
