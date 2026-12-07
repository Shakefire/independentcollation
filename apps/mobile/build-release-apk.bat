@echo off
cd /d "%~dp0"
set GRADLE_USER_HOME=%USERPROFILE%\.gradle
set JAVA_TOOL_OPTIONS=-Djava.net.preferIPv4Stack=true
set LOG=%~dp0build-release-apk.log

echo Waiting for Maven proxy on 127.0.0.1:8765...
powershell -NoProfile -Command "$ok=$false; 1..45 | ForEach-Object { try { $c=[Net.Sockets.TcpClient]::new('127.0.0.1',8765); $c.Close(); $ok=$true; break } catch { Start-Sleep -Seconds 1 } }; if(-not $ok){ Write-Host 'PROXY_NOT_READY'; exit 1 }; Write-Host 'PROXY_OK'; exit 0"
if errorlevel 1 (
  echo Maven proxy is not running. Start start-maven-proxy.bat first.
  pause
  exit /b 1
)

echo Building release APK... > "%LOG%"
echo Building release APK...
flutter build apk --release --dart-define=APP_ENV=production --dart-define=API_BASE_URL=https://erms-api-production.hassankabeer8935.workers.dev >> "%LOG%" 2>&1
set EXITCODE=%ERRORLEVEL%
echo. >> "%LOG%"
echo EXITCODE=%EXITCODE% >> "%LOG%"
if %EXITCODE%==0 (
  if not exist "..\..\releases\android" mkdir "..\..\releases\android"
  copy /Y "build\app\outputs\flutter-apk\app-release.apk" "..\..\releases\android\independent-collation-field-1.0.0.apk" >> "%LOG%" 2>&1
  echo.
  echo APK copied to releases\android\independent-collation-field-1.0.0.apk
) else (
  echo.
  echo BUILD FAILED with exit code %EXITCODE%
  echo See build-release-apk.log
)
echo.
pause
exit /b %EXITCODE%
