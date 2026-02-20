# GeoWorld Backend - Docker Startup Script
# Usage: .\start.ps1 [command]
# Commands: start, stop, restart, rebuild, logs, status, clean

param(
    [Parameter(Position = 0)]
    [string]$Command = "start"
)

function Write-Info    { param($Msg) Write-Host "[INFO]  $Msg" -ForegroundColor Cyan }
function Write-Ok      { param($Msg) Write-Host "[OK]    $Msg" -ForegroundColor Green }
function Write-Warn    { param($Msg) Write-Host "[WARN]  $Msg" -ForegroundColor Yellow }

function Write-Err {
    param($Msg)
    Write-Host "[ERROR] $Msg" -ForegroundColor Red
    exit 1
}

# Switch to script directory
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
Set-Location $ScriptDir

function Test-Prerequisites {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        Write-Err "Docker not found. Please install Docker Desktop."
    }

    $null = docker compose version 2>&1
    if ($LASTEXITCODE -ne 0) {
        Write-Err "Docker Compose not found. Please enable Compose V2 in Docker Desktop."
    }

    if (-not (Test-Path ".env")) {
        Write-Warn ".env not found, creating from .env.example ..."
        Copy-Item ".env.example" ".env"
        Write-Warn "Please edit .env with your actual API keys, then re-run."
        exit 1
    }
}

function Invoke-Start {
    Write-Info "Starting GeoWorld backend services..."
    Test-Prerequisites
    docker compose up -d
    Write-Host ""
    Write-Ok "Services started!"
    Write-Host ""
    Write-Info "Backend API:  http://localhost:25678"
    Write-Info "Redis:        localhost:26789"
    Write-Host ""
    Write-Info "View logs:    .\start.ps1 logs"
    Write-Info "Stop:         .\start.ps1 stop"
}

function Invoke-Stop {
    Write-Info "Stopping all services..."
    docker compose down
    Write-Ok "Services stopped."
}

function Invoke-Restart {
    Write-Info "Restarting all services..."
    docker compose down
    docker compose up -d
    Write-Ok "Services restarted!"
}

function Invoke-Rebuild {
    Write-Info "Rebuilding and starting services..."
    Test-Prerequisites
    docker compose down
    docker compose build --no-cache
    docker compose up -d
    Write-Host ""
    Write-Ok "Services rebuilt and started!"
    Write-Info "Backend API:  http://localhost:25678"
}

function Invoke-Logs {
    Write-Info "Showing live logs (Ctrl+C to exit)..."
    docker compose logs -f
}

function Invoke-Status {
    Write-Info "Current service status:"
    Write-Host ""
    docker compose ps
}

function Invoke-Clean {
    Write-Warn "This will stop all containers and DELETE volumes (Redis data will be lost)!"
    $confirm = Read-Host "Continue? (y/N)"
    if ($confirm -match "^[Yy]$") {
        docker compose down -v
        Write-Ok "All services and data cleaned."
    }
    else {
        Write-Info "Cancelled."
    }
}

switch ($Command) {
    "start"   { Invoke-Start }
    "up"      { Invoke-Start }
    "stop"    { Invoke-Stop }
    "down"    { Invoke-Stop }
    "restart" { Invoke-Restart }
    "rebuild" { Invoke-Rebuild }
    "logs"    { Invoke-Logs }
    "status"  { Invoke-Status }
    "ps"      { Invoke-Status }
    "clean"   { Invoke-Clean }
    default   {
        Write-Host "Usage: .\start.ps1 {start|stop|restart|rebuild|logs|status|clean}"
    }
}
