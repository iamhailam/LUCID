# LUCID Local Environment Check (Windows PowerShell 5.1 compatible)
Write-Host "=== LUCID Local Environment Check ===" -ForegroundColor Cyan

foreach ($tool in @('node', 'npm', 'git', 'psql', 'pg_dump', 'docker')) {
  $cmd = Get-Command $tool -ErrorAction SilentlyContinue
  if ($cmd) {
    $ver = & $tool --version 2>&1 | Select-Object -First 1
    Write-Host "[OK]      $tool -> $ver" -ForegroundColor Green
  } else {
    Write-Host "[MISSING] $tool (not found in PATH)" -ForegroundColor Yellow
  }
}

$pgSvc = Get-Service *postgres* -ErrorAction SilentlyContinue
if ($pgSvc) {
  foreach ($s in $pgSvc) {
    Write-Host "[INFO]    Windows Service $($s.Name): $($s.Status)" -ForegroundColor Cyan
  }
} else {
  Write-Host "[MISSING] PostgreSQL Windows service not found" -ForegroundColor Yellow
}

if (Get-Command docker -ErrorAction SilentlyContinue) {
  $dockerVer = docker info --format '{{.ServerVersion}}' 2>$null
  if ($LASTEXITCODE -eq 0 -and $dockerVer) {
    Write-Host "[OK]      Docker Engine running (v$dockerVer)" -ForegroundColor Green
  } else {
    Write-Host "[STOPPED] Docker CLI installed, but Docker Desktop Engine is NOT running" -ForegroundColor Yellow
  }
}

foreach ($envFile in @('backend\.env', 'frontend\.env')) {
  if (Test-Path $envFile) {
    Write-Host "[OK]      $envFile exists" -ForegroundColor Green
  } else {
    Write-Host "[INFO]    Missing $envFile (copy from $envFile.example)" -ForegroundColor Yellow
  }
}
