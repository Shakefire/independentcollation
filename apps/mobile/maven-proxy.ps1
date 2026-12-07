# Local Maven/Gradle proxy using curl --resolve (system/Java DNS broken for these hosts).
param([int]$Port = 8765)

$ErrorActionPreference = 'Continue'

$routes = [ordered]@{
  '/maven2/'  = @{
    Host = 'repo.maven.apache.org'
    Base = 'https://repo.maven.apache.org/maven2/'
    Ips  = @('104.18.18.12', '104.18.19.12')
  }
  '/google/'  = @{
    Host = 'dl.google.com'
    Base = 'https://dl.google.com/dl/android/maven2/'
    Ips  = @('142.251.30.91', '142.251.30.190', '142.251.30.93')
  }
  '/plugins/' = @{
    Host = 'plugins.gradle.org'
    Base = 'https://plugins.gradle.org/m2/'
    Ips  = @('104.16.72.101', '104.16.73.101')
  }
}

function Get-UpstreamBytes([string]$url, [string]$hostName, [string[]]$ips) {
  $tmp = Join-Path $env:TEMP ("mvp-" + [guid]::NewGuid().ToString('N'))
  try {
    foreach ($ip in $ips) {
      $psi = New-Object System.Diagnostics.ProcessStartInfo
      $psi.FileName = 'curl.exe'
      $psi.Arguments = "-sS -L --fail --max-time 90 --ssl-no-revoke -o `"$tmp`" -w `"%{http_code}`" --resolve `"${hostName}:443:${ip}`" `"$url`""
      $psi.UseShellExecute = $false
      $psi.RedirectStandardOutput = $true
      $psi.RedirectStandardError = $true
      $psi.CreateNoWindow = $true
      $p = [System.Diagnostics.Process]::Start($psi)
      $code = $p.StandardOutput.ReadToEnd().Trim()
      $err = $p.StandardError.ReadToEnd()
      $p.WaitForExit()
      if ($p.ExitCode -eq 0 -and (Test-Path $tmp) -and ((Get-Item $tmp).Length -ge 0) -and $code -match '^[23]\d\d$') {
        $bytes = [System.IO.File]::ReadAllBytes($tmp)
        return @{ Code = [int]$code; Bytes = $bytes }
      }
      if ($err) { Write-Host "curl $hostName@$ip -> $err" }
    }
    throw "curl failed for $url"
  } finally {
    Remove-Item -Force $tmp -ErrorAction SilentlyContinue
  }
}

while ($true) {
  $listener = $null
  try {
    $listener = [System.Net.HttpListener]::new()
    $listener.Prefixes.Add("http://127.0.0.1:$Port/")
    $listener.Start()
    $msg = "Maven proxy listening on http://127.0.0.1:$Port/ (curl --resolve)"
    Write-Host $msg
    Set-Content -Path "$PSScriptRoot\maven-proxy.ready" -Value $msg

    while ($listener.IsListening) {
      $ctx = $listener.GetContext()
      $req = $ctx.Request
      $res = $ctx.Response
      try {
        $path = $req.Url.AbsolutePath
        $handled = $false
        foreach ($prefix in @($routes.Keys)) {
          if ($path.StartsWith($prefix)) {
            $route = $routes[$prefix]
            $upstream = $route.Base + $path.Substring($prefix.Length)
            if ($req.Url.Query) { $upstream += $req.Url.Query }
            Write-Host "$(Get-Date -Format HH:mm:ss) $($req.HttpMethod) $path"
            $result = Get-UpstreamBytes $upstream $route.Host $route.Ips
            $res.StatusCode = 200
            if ($req.HttpMethod -eq 'HEAD') {
              $res.ContentLength64 = $result.Bytes.LongLength
            } else {
              $res.ContentLength64 = $result.Bytes.LongLength
              $res.OutputStream.Write($result.Bytes, 0, $result.Bytes.Length)
            }
            $handled = $true
            break
          }
        }
        if (-not $handled) {
          $res.StatusCode = 404
          $msgBytes = [Text.Encoding]::UTF8.GetBytes("not found: $path")
          $res.ContentLength64 = $msgBytes.LongLength
          $res.OutputStream.Write($msgBytes, 0, $msgBytes.Length)
        }
      } catch {
        Write-Host "ERROR: $_"
        try {
          # Missing Maven artifacts must be 404 (not 502) so Gradle can fall back
          # from .module metadata to POM-only resolution.
          $missing = "$_" -match 'curl failed|HTTP error|404|fail'
          $res.StatusCode = if ($missing) { 404 } else { 502 }
          $msgBytes = [Text.Encoding]::UTF8.GetBytes("$_")
          $res.ContentLength64 = $msgBytes.LongLength
          $res.OutputStream.Write($msgBytes, 0, $msgBytes.Length)
        } catch {}
      } finally {
        try { $res.OutputStream.Close() } catch {}
        try { $res.Close() } catch {}
      }
    }
  } catch {
    Write-Host "LISTENER ERROR: $_ — restarting in 2s"
    Start-Sleep -Seconds 2
  } finally {
    try { if ($listener) { $listener.Stop(); $listener.Close() } } catch {}
  }
}
