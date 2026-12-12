#requires -Version 5.1
[CmdletBinding()]
param(
    [Parameter(Mandatory, Position = 0)]
    [ValidateSet('start', 'stop', 'restart', 'status', 'logs', 'check', 'e2e')]
    [string] $Action,
    [switch] $Worker,
    [switch] $KeepInfra,
    [ValidateSet('dev', 'dev-error', 'worker', 'worker-error', 'docker')]
    [string] $Log = 'dev',
    [switch] $Follow,
    [ValidateRange(1, 2000)]
    [int] $Tail = 80,
    [ValidateRange(10, 600)]
    [int] $TimeoutSeconds = 180
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$runtime = Join-Path $root '.skytech-dev'
$compose = @('compose', '-f', 'docker/compose.dev.yml')
$web = 'http://localhost:3000'
$api = 'http://localhost:4000'

function Invoke-Pnpm {
    & pnpm.cmd @args
    if ($LASTEXITCODE -ne 0) { throw "pnpm $($args -join ' ') failed (exit $LASTEXITCODE)." }
}

function Test-Docker {
    if (!(Get-Command docker.exe -ErrorAction SilentlyContinue)) { return $false }
    $ErrorActionPreference = 'Continue'
    & docker.exe info --format '{{.OSType}}' 2>$null | Out-Null
    return ($LASTEXITCODE -eq 0)
}

function Assert-LocalDocker {
    if (!(Get-Command docker.exe -ErrorAction SilentlyContinue)) { throw 'Docker Desktop is required.' }
    $context = & docker.exe context show
    if ($LASTEXITCODE -ne 0) { throw 'Unable to select the Docker context.' }
    $endpoint = & docker.exe context inspect $context --format '{{.Endpoints.docker.Host}}'
    if ($env:DOCKER_HOST) { $endpoint = $env:DOCKER_HOST }
    if ($LASTEXITCODE -ne 0 -or $endpoint -notlike 'npipe:*') {
        throw 'Select a local Windows Docker Desktop context.'
    }
}

function Start-Infra {
    Assert-LocalDocker
    if (!(Test-Docker)) {
        $desktop = Join-Path $env:ProgramFiles 'Docker/Docker/Docker Desktop.exe'
        if (!(Test-Path -LiteralPath $desktop)) { throw 'Docker Desktop is required.' }
        Start-Process -FilePath $desktop -WindowStyle Hidden
        $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
        do {
            Start-Sleep -Seconds 2
            if (Test-Docker) { break }
            if ((Get-Date) -ge $deadline) { throw 'Docker Engine did not become ready. Check Docker Desktop.' }
        } while ($true)
    }
    Invoke-Pnpm infra:up
}

function Initialize-Local {
    param([string] $Mode)
    if (!(Get-Command node.exe -ErrorAction SilentlyContinue) -or
        !(Get-Command pnpm.cmd -ErrorAction SilentlyContinue)) {
        throw 'Install Node.js 24 and enable pnpm with corepack enable.'
    }
    if (!(Test-Path -LiteralPath '.env')) { Copy-Item -LiteralPath '.env.example' -Destination '.env' }
    & node.exe --env-file=.env -e @'
const mode = process.argv[1]
const env = process.env
const loopback = ['localhost', '127.0.0.1', '[::1]']
function local(name, port, protocols, fallback) {
  const uri = URL.parse(env[name] ?? fallback ?? '')
  if (!uri || !protocols.includes(uri.protocol) || !loopback.includes(uri.hostname) ||
      uri.port !== port) throw Error(`${name} must point to local port ${port}.`)
  return uri
}
const database = local('DATABASE_URL', '5432', ['postgres:', 'postgresql:'])
if (['/skytech_test', '/skytech_e2e'].includes(database.pathname)) {
  throw Error('DATABASE_URL must point to a development database, separate from the test databases.')
}
local('REDIS_URL', '6379', ['redis:'], 'redis://localhost:6379')
local('S3_ENDPOINT', '9000', ['http:'])
if (mode === 'check') {
  const test = local('TEST_DATABASE_URL', '5432', ['postgres:', 'postgresql:'], 'postgres://localhost:5432/skytech_test')
  if (test.pathname !== '/skytech_test') throw Error('Use skytech_test for this check or run pnpm check with an isolated test configuration.')
  if (env.TEST_S3_BUCKET && env.TEST_S3_BUCKET !== 'skytech-media-test') throw Error('Expected the dedicated skytech-media-test bucket.')
}
if (mode === 'e2e' && ((env.SKYTECH_E2E_DB_NAME && env.SKYTECH_E2E_DB_NAME !== 'skytech_e2e') || env.SKYTECH_LOCAL_IMPORT_PACKAGE)) {
  throw Error('Run pnpm e2e directly for a separately configured private migration check.')
}
if (mode === 'start') {
  const expectedConfig = {
    APP_ORIGIN: 'http://localhost:3000',
    API_INTERNAL_URL: 'http://localhost:4000',
    API_PORT: '4000',
    API_BIND_ADDRESS: '127.0.0.1',
    NODE_ENV: 'development',
  }
  for (const [name, expected] of Object.entries(expectedConfig)) {
    if (env[name] && env[name].replace(/\/$/, '') !== expected) throw Error(`${name} must be ${expected} for this script.`)
  }
}
'@ $Mode
    if ($LASTEXITCODE -ne 0) { throw 'Local configuration check failed.' }
    if (!(Test-Path -LiteralPath 'node_modules/.pnpm')) { Invoke-Pnpm install --frozen-lockfile }
}

function Get-ManagedProcess {
    param([string] $Name)
    $path = Join-Path $runtime "$Name.json"
    if (!(Test-Path -LiteralPath $path)) { return }
    $state = Get-Content -LiteralPath $path -Raw | ConvertFrom-Json
    $process = Get-Process -Id $state.id -ErrorAction SilentlyContinue
    if ($process -and $process.ProcessName -eq 'cmd' -and
        [string]$process.StartTime.ToUniversalTime().Ticks -eq $state.startTicks) {
        return $process
    }
}

function Start-ManagedProcess {
    param([string] $Name, [string] $Command)
    $process = Start-Process -FilePath $env:ComSpec -ArgumentList '/d', '/c', "pnpm.cmd $Command" `
        -WorkingDirectory $root -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $runtime "$Name.log") `
        -RedirectStandardError (Join-Path $runtime "$Name-error.log")
    @{ id = $process.Id; startTicks = [string]$process.StartTime.ToUniversalTime().Ticks } |
        ConvertTo-Json | Set-Content -LiteralPath (Join-Path $runtime "$Name.json") -Encoding ASCII
}

function Stop-ManagedProcess {
    param([string] $Name)
    $process = Get-ManagedProcess $Name
    if (!$process) { return }
    $output = & $env:ComSpec /d /c "taskkill.exe /PID $($process.Id) /T /F 2>&1"
    if (!$process.WaitForExit(5000)) { throw "Unable to stop $Name. $($output -join ' ')" }
    Write-Host "Stopped $Name."
}

function Get-BusyPorts {
    param([int[]] $Ports)
    [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() |
        Where-Object { $_.Port -in $Ports } | Select-Object -ExpandProperty Port -Unique
}

function Test-Http {
    param([string] $Url)
    try {
        $result = Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 3 -MaximumRedirection 0
        return ($result.StatusCode -eq 200)
    } catch { return $false }
}

function Wait-ForSite {
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    do {
        if (!(Get-ManagedProcess dev)) { throw 'Development process exited. Run logs -Log dev-error.' }
        if ((Test-Http "$api/api/health/ready") -and (Test-Http $web)) { return }
        Start-Sleep -Seconds 2
    } while ((Get-Date) -lt $deadline)
    throw 'SkyTech did not become ready. Run logs or increase -TimeoutSeconds.'
}

function Start-Site {
    if (!(Get-ManagedProcess dev)) {
        $busy = @(Get-BusyPorts @(3000, 4000))
        if ($busy.Count -gt 0) { throw "Dev ports in use: $($busy -join ', '). Stop the current server from its terminal." }
        Initialize-Local start
        Start-Infra
        Invoke-Pnpm db:migrate
        Start-ManagedProcess dev 'dev'
        try { Wait-ForSite }
        catch {
            Stop-ManagedProcess dev
            throw
        }
    } else {
        Wait-ForSite
    }

    if ($Worker -and !(Get-ManagedProcess worker)) {
        Start-ManagedProcess worker 'dev:worker'
    }
    Write-Host "Site ready: $web | Admin: $web/admin | API: $api"
}

function Stop-Site {
    Stop-ManagedProcess worker
    Stop-ManagedProcess dev
    $ports = @(3000, 4000)
    if (!$KeepInfra) { $ports += @(3100, 4100) }
    $busy = @(Get-BusyPorts $ports)
    if ($busy.Count -gt 0) { throw "Unmanaged listeners on ports $($busy -join ', '). Docker services were left running." }
    if ($KeepInfra) { return }
    if (Test-Docker) {
        Assert-LocalDocker
        & docker.exe @compose stop postgres redis minio
        if ($LASTEXITCODE -ne 0) { throw 'Could not stop the Compose services.' }
    } else { Write-Host 'Docker Engine is unavailable.' }
}

Push-Location -LiteralPath $root
$lock = $null
try {
    if ($Action -in @('start', 'stop', 'restart', 'check', 'e2e')) {
        New-Item -ItemType Directory -Path $runtime -Force | Out-Null
        try {
            $lock = [IO.File]::Open((Join-Path $runtime 'operation.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
        } catch { throw 'Another SkyTech operation is already running.' }
    }
    switch ($Action) {
        'start' { Start-Site }
        'stop' { Stop-Site }
        'restart' {
            $Worker = $Worker -or [bool](Get-ManagedProcess worker)
            Stop-Site
            Start-Site
        }
        'status' {
            [pscustomobject]@{
                Web = (Test-Http $web)
                ApiReady = (Test-Http "$api/api/health/ready")
                DevProcess = (Get-ManagedProcess dev).Id
                WorkerProcess = (Get-ManagedProcess worker).Id
            } | Format-List
            if (Test-Docker) {
                Assert-LocalDocker
                & docker.exe @compose ps -a postgres redis minio
            } else { Write-Host 'Docker Engine is unavailable.' }
        }
        'logs' {
            if ($Log -eq 'docker') {
                Assert-LocalDocker
                $options = @('--tail', [string]$Tail)
                if ($Follow) { $options += '--follow' }
                & docker.exe @compose logs @options postgres redis minio
                if ($LASTEXITCODE -ne 0) { throw 'Unable to read Compose logs.' }
            } else {
                Get-Content -LiteralPath (Join-Path $runtime "$Log.log") -Encoding UTF8 -Tail $Tail -Wait:$Follow
            }
        }
        'check' {
            Initialize-Local check
            Start-Infra
            Invoke-Pnpm check
        }
        'e2e' {
            Initialize-Local e2e
            Start-Infra
            Invoke-Pnpm --filter '@skytech/web' exec playwright install chromium
            Invoke-Pnpm e2e
        }
    }
} finally {
    if ($lock) { $lock.Dispose() }
    Pop-Location
}
