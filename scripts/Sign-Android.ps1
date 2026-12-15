param(
  [Parameter(Mandatory)][string]$Output,
  [string]$KeyFolder = "$env:LOCALAPPDATA\Drunk Yeti\Signing\com.forageahead.arpg",
  [switch]$InitializeKey
)
$ErrorActionPreference = 'Stop'
$bundle = Join-Path $PSScriptRoot '..\android\app\build\outputs\bundle\release\app-release.aab'
if (!(Test-Path -LiteralPath $bundle)) { throw 'Build the release bundle before signing.' }
$key = Join-Path $KeyFolder 'ForageAhead-upload.p12'
$secret = Join-Path $KeyFolder 'upload.dpapi'
if ($InitializeKey) {
  if ((Test-Path $key) -or (Test-Path $secret)) { throw 'Key already initialized.' }
  New-Item -ItemType Directory -Path $KeyFolder -Force | Out-Null
  $value = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
  ConvertTo-SecureString -AsPlainText -Force -String $value | ConvertFrom-SecureString | Set-Content -LiteralPath $secret
}
$secure = Get-Content -LiteralPath $secret | ConvertTo-SecureString
try {
  $env:FORAGE_SIGNING_PASS = [Net.NetworkCredential]::new('', $secure).Password
  if ($InitializeKey) {
    & "$env:JAVA_HOME\bin\keytool.exe" -genkeypair -alias forageupload -storetype PKCS12 -keystore $key -storepass:env FORAGE_SIGNING_PASS -keyalg RSA -keysize 4096 -validity 10000 -dname 'CN=Forage Ahead Upload, O=Drunk Yeti Limited'
    if ($LASTEXITCODE) {throw 'Key creation failed.'}
  }
  & "$env:JAVA_HOME\bin\jarsigner.exe" -keystore $key -storepass:env FORAGE_SIGNING_PASS -sigalg SHA256withRSA -digestalg SHA-256 -signedjar $Output $bundle forageupload
  if ($LASTEXITCODE) {throw 'Signing failed.'}
  & "$env:JAVA_HOME\bin\jarsigner.exe" -verify -keystore $key -storepass:env FORAGE_SIGNING_PASS $Output forageupload
  if ($LASTEXITCODE) {throw 'Signature verification failed.'}
} finally { Remove-Item Env:\FORAGE_SIGNING_PASS -ErrorAction SilentlyContinue }
