@echo off
rem PrimeCash: يعيد الطباعة العادية (مع نافذة) لتطبيق PrimeCash
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -Command "$f='%~f0'; iex ((Get-Content -LiteralPath $f -Encoding UTF8 | Select-Object -Skip 7) -join [char]10)"
echo.
pause
exit /b
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$shell = New-Object -ComObject Shell.Application   # يدعم أسماء الاختصارات العربية
$dirs = @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('CommonDesktopDirectory'),
  [Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('CommonPrograms'),
  (Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'))
Write-Host ''
Write-Host '  PrimeCash — استعادة الطباعة العادية (مع نافذة)'
Write-Host '  ----------------------------------------'
$n = 0
foreach ($d in $dirs) {
  if (-not $d -or -not (Test-Path -LiteralPath $d)) { continue }
  Get-ChildItem -LiteralPath $d -Recurse -Filter *.lnk -ErrorAction SilentlyContinue | Where-Object { $_.BaseName -match 'PrimeCash|برايم كاش' } | ForEach-Object {
    $l = $shell.Namespace($_.DirectoryName).ParseName($_.Name).GetLink
    # تطبيق PrimeCash المثبّت فقط (الاختصارات التي فيها --app-id)
    if ($l.Arguments -match '--app-id') {
      if ($l.Arguments -match '--kiosk-printing') { $l.Arguments = ($l.Arguments -replace '\s*--kiosk-printing', ''); $l.Save() }
      Write-Host ('  ✓ ' + $_.BaseName)
      $n++
    }
  }
}
Write-Host ''
if ($n -eq 0) {
  Write-Host '  لم نجد تطبيق PrimeCash مثبّتاً على هذا الجهاز.'
  Write-Host '  ثبّت التطبيق من المتصفح (زر التثبيت في شريط العنوان)، ثم شغّل هذا الملف مرة أخرى.'
} else {
  Write-Host '  تم! أغلق كل نوافذ Chrome وEdge، ثم افتح التطبيق من جديد: ستعود نافذة الطباعة.'
}
