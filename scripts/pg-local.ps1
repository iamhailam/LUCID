param(
  [ValidateSet('start', 'stop', 'status', 'init', 'create-dbs')]
  [string]$Action = 'status'
)

$ErrorActionPreference = 'Stop'
$pgBinCandidates = @(
  "$env:LOCALAPPDATA\Programs\PostgreSQL\16\pgsql\bin",
  'C:\Program Files\PostgreSQL\17\bin',
  'C:\Program Files\PostgreSQL\16\bin'
)
$pgBin = $pgBinCandidates | Where-Object { Test-Path (Join-Path $_ 'pg_ctl.exe') } | Select-Object -First 1
if (-not $pgBin) {
  Write-Error 'PostgreSQL binaries (pg_ctl.exe) not found.'
  exit 1
}

$dataDir = "$env:LOCALAPPDATA\LUCID\pgdata"
$logFile = "$env:LOCALAPPDATA\LUCID\postgres.log"
New-Item -ItemType Directory -Force -Path "$env:LOCALAPPDATA\LUCID" | Out-Null

function Get-DbPassword {
  $envPath = Join-Path $PSScriptRoot '..\backend\.env'
  if (Test-Path $envPath) {
    $line = Get-Content $envPath | Where-Object { $_ -match '^DB_PASSWORD=' } | Select-Object -First 1
    if ($line) { return ($line -replace '^DB_PASSWORD=', '').Trim() }
  }
  return $null
}

$pgCtl = Join-Path $pgBin 'pg_ctl.exe'
$initDb = Join-Path $pgBin 'initdb.exe'
$psql = Join-Path $pgBin 'psql.exe'
$pgIsReady = Join-Path $pgBin 'pg_isready.exe'

switch ($Action) {
  'init' {
    if (Test-Path (Join-Path $dataDir 'PG_VERSION')) {
      Write-Output "PGDATA already initialized at $dataDir"
      exit 0
    }
    $pw = Get-DbPassword
    if (-not $pw) {
      Write-Error 'Set DB_PASSWORD in backend/.env before running init.'
      exit 1
    }
    $tmpPw = Join-Path $env:TEMP ("lucid_pgpw_" + [guid]::NewGuid().ToString('N') + '.txt')
    try {
      [System.IO.File]::WriteAllText($tmpPw, $pw, (New-Object System.Text.UTF8Encoding($false)))
      & $initDb -D $dataDir -U postgres -E UTF8 --locale=C --auth=scram-sha-256 --pwfile=$tmpPw
      if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
      Add-Content -Path (Join-Path $dataDir 'postgresql.conf') -Value "`nlisten_addresses = 'localhost'`nport = 5432`ntimezone = 'Asia/Ho_Chi_Minh'`n"
      Write-Output "Initialized PostgreSQL cluster at $dataDir"
    } finally {
      if (Test-Path $tmpPw) { Remove-Item $tmpPw -Force }
    }
  }
  'start' {
    & $pgIsReady -h 127.0.0.1 -p 5432 -q
    if ($LASTEXITCODE -eq 0) {
      Write-Output 'PostgreSQL is already running on 127.0.0.1:5432'
      exit 0
    }
    & $pgCtl -D $dataDir -l $logFile -w start
    exit $LASTEXITCODE
  }
  'stop' {
    & $pgCtl -D $dataDir -m fast stop
    exit $LASTEXITCODE
  }
  'status' {
    & $pgIsReady -h 127.0.0.1 -p 5432
    exit $LASTEXITCODE
  }
  'create-dbs' {
    $env:PGPASSWORD = Get-DbPassword
    try {
      foreach ($db in @('lucid_dev', 'lucid_test')) {
        $exists = & $psql -h 127.0.0.1 -p 5432 -U postgres -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$db';"
        if ($exists -ne '1') {
          & $psql -h 127.0.0.1 -p 5432 -U postgres -d postgres -c "CREATE DATABASE $db ENCODING 'UTF8';"
          if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
          Write-Output "Created database $db"
        } else {
          Write-Output "Database $db already exists"
        }
      }
    } finally {
      $env:PGPASSWORD = $null
    }
  }
}
