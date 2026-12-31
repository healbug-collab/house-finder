@echo off
chcp 65001 >nul
title 업로드 키 만들기
set "SELF=%~f0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=[IO.File]::ReadAllText($env:SELF,[Text.Encoding]::UTF8); Invoke-Expression $s.Substring($s.IndexOf('#PS'+'START'))"
if not defined KEYTEST pause
exit /b
#PSSTART
$ErrorActionPreference = 'Stop'
try {
  $dir = Join-Path $env:USERPROFILE 'house-finder-key'
  $pfx = Join-Path $dir 'upload.p12'
  $pwf = Join-Path $dir 'password.txt'
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  if ((Test-Path $pfx) -and (Test-Path $pwf)) {
    Write-Host '이미 만든 키가 있어 그대로 씁니다.'
  } else {
    $r = New-Object byte[] 16
    $g = [Security.Cryptography.RandomNumberGenerator]::Create()
    $g.GetBytes($r)
    $pw = -join ($r | ForEach-Object { $_.ToString('x2') })
    $c = New-SelfSignedCertificate -Type Custom -Subject 'CN=JG House' -FriendlyName 'upload' -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 -KeyExportPolicy Exportable -NotAfter (Get-Date).AddYears(28) -CertStoreLocation 'Cert:\CurrentUser\My'
    try {
      $sec = ConvertTo-SecureString $pw -AsPlainText -Force
      Export-PfxCertificate -Cert $c -FilePath $pfx -Password $sec | Out-Null
      [IO.File]::WriteAllText($pwf, $pw)
    } finally {
      Remove-Item ('Cert:\CurrentUser\My\' + $c.Thumbprint) -DeleteKey -ErrorAction SilentlyContinue
    }
    Write-Host '새 키를 만들었습니다.'
  }
  if ($env:KEYTEST) { return }
  $new = 'https://github.com/healbug-collab/house-finder/settings/secrets/actions/new'
  Write-Host ''
  Write-Host 'GitHub 화면이 열립니다. Name 칸에 아래 이름을 적고,'
  Write-Host 'Secret 칸에는 Ctrl+V 한 뒤 Add secret을 누르세요.'
  Write-Host ''
  Set-Clipboard -Value ([Convert]::ToBase64String([IO.File]::ReadAllBytes($pfx)))
  Start-Process $new
  Write-Host '[1/2] Name:  UPLOAD_KEYSTORE_B64' -ForegroundColor Yellow
  Read-Host '저장했으면 Enter' | Out-Null
  Set-Clipboard -Value ([IO.File]::ReadAllText($pwf).Trim())
  Start-Process $new
  Write-Host '[2/2] Name:  UPLOAD_KEYSTORE_PASSWORD' -ForegroundColor Yellow
  Read-Host '저장했으면 Enter' | Out-Null
  Set-Clipboard -Value ' '
  Write-Host ''
  Write-Host '끝났습니다. 아래 폴더를 USB 등 안전한 곳에 복사해 두세요.'
  Write-Host $dir -ForegroundColor Green
  Write-Host '앱을 업데이트할 때마다 필요합니다. 다른 사람에게 보내지 마세요.'
  Start-Process explorer.exe $dir
} catch {
  Write-Host '키를 만들지 못했습니다. 이 화면을 Claude에게 보여 주세요.' -ForegroundColor Red
  Write-Host $_.Exception.Message
  if ($env:KEYTEST) { exit 1 }
}
