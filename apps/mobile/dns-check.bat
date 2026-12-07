@echo off
cd /d "%~dp0"
powershell -NoProfile -Command ^
  "$hosts=@('repo.maven.apache.org','dl.google.com','plugins.gradle.org','google.com');" ^
  "$out=@(); foreach($h in $hosts){ try { $a=[Net.Dns]::GetHostAddresses($h); $out += \"$h OK $($a.IPAddressToString -join ',')\" } catch { $out += \"$h FAIL $_\" } };" ^
  "try { $r=Invoke-WebRequest -Uri 'https://repo.maven.apache.org/maven2/org/ow2/asm/asm/9.8/asm-9.8.pom' -TimeoutSec 20; $out += \"maven pom $($r.StatusCode) len=$($r.RawContentLength)\" } catch { $out += \"maven pom FAIL $_\" };" ^
  "try { $r=Invoke-WebRequest -Uri 'https://dl.google.com/dl/android/maven2/com/android/application/com.android.application.gradle.plugin/8.9.1/com.android.application.gradle.plugin-8.9.1.pom' -TimeoutSec 20; $out += \"google pom $($r.StatusCode) len=$($r.RawContentLength)\" } catch { $out += \"google pom FAIL $_\" };" ^
  "$out | Set-Content -Encoding utf8 dns-check.out; Get-Content dns-check.out"
pause
