# SPDX-License-Identifier: AGPL-3.0-or-later
#
# Sidra self-hosting installer and upgrader for Windows.
#
# Three modes, one file:
#
#   default    Check the host, download the stack files, write .env with every value the stack
#              requires, start the containers.
#   -Update    Upgrade an instance that already exists. Record the running images, back up,
#              refresh the stack files, pull, recreate, verify.
#   -Rollback  Put the images and the stack files of the last recorded upgrade back.
#
# Why one script and not a separate upgrader: an upgrade needs the host checks, the stack
# download, the readiness poll and the health probe that the install already has. A second
# script either copies them or drifts from them, and the operator has two downloads and two
# checksums to verify instead of one.
#
# This file is also the procedure. Every step of the upgrade includes the command an operator
# types to do that step by hand, and the reason the step exists.
#
# Read this file before running it. The default mode writes .env, which holds every secret the
# instance has. The upgrade generates a secret only for a key the refreshed stack requires that
# .env does not hold, and rewrites no secret. The only value either
# upgrade mode ever replaces in .env is SIDRA_IMAGE_TAG, and only during a rollback that moves
# off a pinned tag.
#
# Rewriting a secret in .env against volumes that already exist is the one thing this script
# could do that an operator cannot undo. A fresh POSTGRES_PASSWORD does not open the existing
# postgres-data volume, and the instance never starts again.
#
# Source:   https://onsidra.com/install.ps1
# Checksum: https://onsidra.com/install.ps1.sha256
#
# Every file this script writes uses LF line endings. Docker Compose keeps a trailing carriage
# return as part of a value, so a CRLF .env produces secrets that do not match the ones the
# containers were given.

[CmdletBinding()]
param(
	[string]$Domain = '',
	[string]$Email = '',
	[string]$Dir = '',
	[string]$Engine = '',
	[string]$Ref = '',
	[string]$ImageTag = 'v1',
	[string]$Tls = 'bundled',
	[string]$EdgeBind = '127.0.0.1:8080',
	[string]$BackupDir = '',
	[switch]$NonInteractive,
	[switch]$DryRun,
	[switch]$NoStart,
	[switch]$Update,
	[switch]$Rollback,
	[switch]$NoVolumeBackup,
	[switch]$NoVolumeCompression,
	[switch]$SkipBackupAcceptDataLoss,
	[switch]$Help,
	[Parameter(ValueFromRemainingArguments = $true)]
	[string[]]$Rest = @()
)

$SidraScriptArguments = @{}
foreach ($entry in $PSBoundParameters.GetEnumerator()) {
	$SidraScriptArguments[$entry.Key] = $entry.Value
}

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$SidraRawBase = 'https://raw.githubusercontent.com/onsidra/sidra'
$SidraInstallerUrl = 'https://onsidra.com/install.ps1'
$SidraStackPath = 'deploy/self-hosting'
$SidraHealthPath = '/_health'
$SidraInitService = 'seaweedfs-init'
$SidraMinimumPodmanVersion = '5.0.0'
$SidraMinimumEngineVersion = '24.0.0'
$SidraMinimumComposeVersion = '2.20.2'
$SidraReadyTimeoutSeconds = 600
$SidraReadyIntervalSeconds = 5
$SidraReadyReportSeconds = 30
$SidraVapidAttempts = 8

# The image that copies volumes and measures them. Pinned, because an upgrade that reaches for a
# moving tag to take its backup has one more thing that can change under it.
$SidraHelperImage = 'alpine:3.22'

# Names inside a record directory. A record is one upgrade: what was running, what the stack files
# said, and the backup taken before the images moved. install.sh writes the same names, so either
# script reads a record the other one wrote.
$SidraRecordPrefix = 'record-'
$SidraImagesFile = 'images'
$SidraTagFile = 'image-tag'
$SidraDumpFile = 'sidra.dump'

# Free space demanded before a volume copy, as a percentage of the measured volume size. A backup
# that fills the disk it writes to takes the instance down with it.
$SidraVolumeHeadroomPercent = 110

$SidraExitUsage = 1
$SidraExitPrerequisite = 2
$SidraExitRefused = 3
$SidraExitDownload = 4
$SidraExitSecret = 5
$SidraExitUnhealthy = 6
$SidraExitBackup = 7
$SidraExitInterrupted = 130

$SidraStackFiles = @(
	'docker-compose.yml'
	'docker-compose.proxy.yml'
	'tunnel.compose.yml'
	'external-object-store.compose.yml'
	'Caddyfile'
	'.env.example'
)

$SidraComposeNames = @(
	'compose.yaml'
	'compose.yml'
	'docker-compose.yml'
	'docker-compose.yaml'
)

$script:SidraComposeBase = 'docker-compose.yml'
$script:SidraComposeBaseFrom = ''

function Get-SidraComposeNameIn([string]$Directory) {
	foreach ($name in $SidraComposeNames) {
		if (Test-Path -LiteralPath (Join-Path $Directory $name)) {
			return $name
		}
	}
	return ''
}

function Get-SidraPlacedName([string]$Name) {
	if ($Name -eq 'docker-compose.yml') {
		return $script:SidraComposeBase
	}
	return $Name
}

# The file Compose bind-mounts from the working directory, with the service that mounts it.
# Compose decides whether to recreate a container by comparing its configuration, and the
# contents of a bind-mounted file are not part of that comparison, so a changed Caddyfile survives
# docker compose up -d with the old bytes still loaded in the running container.
#
# By hand, after a refresh that changed the file:
#   docker compose restart edge
$SidraMountedFiles = @(
	@{Name = 'Caddyfile'; Service = 'edge'}
)

# The volumes an upgrade copies, and the reason the rest are absent.
#
# postgres-data is not here because the dump supersedes it. A custom-format dump restores into the
# major version that wrote it or a newer one, a tarball of the data directory restores only into
# the major that wrote it, and taking both doubles the downtime and the disk for a strictly weaker
# artifact.
#
# valkey-data and nats-data hold queued work, not records. Losing them drops scheduled bulk
# deletions and background jobs, which is degradation rather than loss, and the upgrade never
# removes a volume.
#
# meilisearch-data rebuilds on the next API start, edge-data is one certificate request,
# edge-config is rewritten by Caddy on every start.
#
# seaweedfs-data is the one that matters. It holds every upload, avatar, report and harvest, and
# nothing else in the stack can recreate any of it.
$SidraBackupVolumes = @(
	'seaweedfs-data'
)

# The keys a refreshed stack requires that an .env written by an older installer does not hold.
# Only keys with no state anywhere else are here. A value like POSTGRES_PASSWORD is matched by a
# password stored inside the database, so minting a new one locks the stack out of its own data
# and it is not listed. CHANGE_ME counts as absent.
$SidraUpgradeSecretKeys = @(
	@{Name = 'SIDRA_ERLANG_COOKIE'; Kind = 'hex'}
	@{Name = 'SIDRA_MEDIA_PROXY_UPLOAD_RELAY_SECRET_BASE64'; Kind = 'base64'}
	@{Name = 'SIDRA_PROFILE_PSEUDONYM_SECRET'; Kind = 'hex'}
)

$SidraSecretKeys = @(
	@{Name = 'POSTGRES_PASSWORD'; Kind = 'hex'}
	@{Name = 'MEILI_MASTER_KEY'; Kind = 'hex'}
	@{Name = 'SIDRA_S3_SECRET_KEY'; Kind = 'hex'}
	@{Name = 'SIDRA_SUDO_MODE_SECRET'; Kind = 'hex'}
	@{Name = 'SIDRA_CONNECTION_INITIATION_SECRET'; Kind = 'hex'}
	@{Name = 'SIDRA_PROFILE_PSEUDONYM_SECRET'; Kind = 'hex'}
	@{Name = 'SIDRA_GATEWAY_RPC_AUTH_TOKEN'; Kind = 'hex'}
	@{Name = 'SIDRA_ERLANG_COOKIE'; Kind = 'hex'}
	@{Name = 'SIDRA_MEDIA_PROXY_SECRET_KEY'; Kind = 'hex'}
	@{Name = 'SIDRA_MEDIA_PROXY_UPLOAD_RELAY_SECRET_BASE64'; Kind = 'base64'}
	@{Name = 'SIDRA_ADMIN_SECRET_KEY_BASE'; Kind = 'hex'}
	@{Name = 'SIDRA_ADMIN_OAUTH_CLIENT_SECRET'; Kind = 'hex'}
	@{Name = 'LIVEKIT_API_SECRET'; Kind = 'hex'}
	@{Name = 'SIDRA_SETUP_TOKEN'; Kind = 'hex'}
	@{Name = 'SIDRA_VAPID_PUBLIC_KEY'; Kind = 'vapid_public'}
	@{Name = 'SIDRA_VAPID_PRIVATE_KEY'; Kind = 'vapid_private'}
)

$SidraNonSecretKeys = @(
	@{Name = 'SIDRA_DOMAIN'; Kind = 'domain'; Value = ''}
	@{Name = 'SIDRA_PUBLIC_SCHEME'; Kind = 'literal'; Value = 'https'}
	@{Name = 'SIDRA_PUBLIC_PORT'; Kind = 'literal'; Value = '443'}
	@{Name = 'SIDRA_VAPID_EMAIL'; Kind = 'email'; Value = ''}
	@{Name = 'SIDRA_IMAGE_TAG'; Kind = 'image_tag'; Value = ''}
	@{Name = 'SIDRA_S3_ACCESS_KEY'; Kind = 'literal'; Value = 'sidra'}
	@{Name = 'LIVEKIT_API_KEY'; Kind = 'literal'; Value = 'sidra'}
)

function Write-SidraLine([string]$Message) {
	Write-Host $Message
}

function Write-SidraFirstRun([string]$EnvPath) {
	Write-SidraLine 'Open it and enter this setup token to create the admin account:'
	Write-SidraLine ''
	Write-SidraLine "  $(Get-SidraEnvValue $EnvPath 'SIDRA_SETUP_TOKEN')"
	Write-SidraLine ''
}

function Write-SidraProblem([string]$Message) {
	[Console]::Error.WriteLine($Message)
}

function Stop-Sidra([string]$Message, [int]$Code) {
	Write-SidraProblem $Message
	exit $Code
}

function Show-SidraUsage {
	Write-SidraLine 'Usage: install.ps1 -Domain <host> [options]'
	Write-SidraLine '       install.ps1 -Update [options]'
	Write-SidraLine '       install.ps1 -Rollback [options]'
	Write-SidraLine ''
	Write-SidraLine 'Options:'
	Write-SidraLine '  -Domain <host>          Hostname the instance answers on. Prompted when absent.'
	Write-SidraLine '  -Email <address>        Contact email for web push. Default: admin@<domain>.'
	Write-SidraLine '  -Engine <command>       Container engine to drive. Default: docker, or podman when'
	Write-SidraLine '                          docker is absent or does not answer.'
	Write-SidraLine '  -Dir <path>             Working directory. Default: the sidra folder in the home'
	Write-SidraLine '                          directory, or the working directory itself when -Update or'
	Write-SidraLine '                          -Rollback is given and it holds an instance.'
	Write-SidraLine '  -Ref <git ref>          Ref the stack files come from. Default: the image tag, and main when that tag is v1 or latest.'
	Write-SidraLine '  -ImageTag <tag>         Value written as SIDRA_IMAGE_TAG. Default: v1.'
	Write-SidraLine '  -Tls <bundled|proxy>    Certificate mode. Default: bundled.'
	Write-SidraLine '  -EdgeBind <addr:port>   Plain HTTP bind under -Tls proxy. Default: 127.0.0.1:8080.'
	Write-SidraLine '  -NonInteractive         Never prompt. A missing required value exits 1.'
	Write-SidraLine '  -DryRun                 Print the plan. Change nothing.'
	Write-SidraLine '  -NoStart                Write everything. Skip docker compose up -d.'
	Write-SidraLine '  -Update                 Upgrade: record, back up, refresh, pull, recreate, verify.'
	Write-SidraLine '  -Rollback               Restore the images and stack files of the last record.'
	Write-SidraLine '  -BackupDir <path>       Where records go. Default: the backups folder under -Dir.'
	Write-SidraLine '  -NoVolumeBackup         Take the database dump and skip the uploads copy.'
	Write-SidraLine '  -NoVolumeCompression    Copy the uploads as a plain .tar. Faster, larger.'
	Write-SidraLine '  -SkipBackupAcceptDataLoss'
	Write-SidraLine '                          Upgrade with no backup at all. Losable data is lost.'
	Write-SidraLine '  -Help                   Print this text.'
	Write-SidraLine ''
	Write-SidraLine 'Exit codes: 0 success, 1 usage, 2 prerequisite, 3 refused, 4 download, 5 secret,'
	Write-SidraLine '6 unhealthy, 7 backup.'
}

function Test-SidraWindowsHost {
	if ($PSVersionTable.PSVersion.Major -lt 6) {
		return $true
	}
	return $IsWindows
}

function ConvertTo-SidraVersion([string]$Text) {
	$match = [regex]::Match($Text, '(\d+)\.(\d+)(?:\.(\d+))?')
	if (-not $match.Success) {
		return $null
	}
	$patch = 0
	if ($match.Groups[3].Success) {
		$patch = [int]$match.Groups[3].Value
	}
	return @([int]$match.Groups[1].Value, [int]$match.Groups[2].Value, $patch)
}

function Test-SidraVersionAtLeast([string]$Found, [string]$Minimum) {
	$left = ConvertTo-SidraVersion $Found
	$right = ConvertTo-SidraVersion $Minimum
	if ($null -eq $left) {
		return $false
	}
	for ($index = 0; $index -lt 3; $index++) {
		if ($left[$index] -gt $right[$index]) {
			return $true
		}
		if ($left[$index] -lt $right[$index]) {
			return $false
		}
	}
	return $true
}

# docker writes the reason a command failed to stderr and nothing else ever repeats it, so stderr
# is kept rather than discarded. The two streams stay apart because every caller reads Text as
# data, and one warning line on stderr would be one more line of JSON, one more image reference or
# one more container ID.
$script:SidraEngine = 'docker'
$script:SidraEngineLabel = 'Docker Engine'

function Invoke-SidraCapture([string[]]$CommandArgs) {
	$previous = $ErrorActionPreference
	$ErrorActionPreference = 'Continue'
	$out = @()
	$err = @()
	$code = 0
	try {
		$output = & $script:SidraEngine @CommandArgs 2>&1
		$code = $LASTEXITCODE
		foreach ($item in @($output)) {
			if ($item -is [System.Management.Automation.ErrorRecord]) {
				$err += [string]$item
			} else {
				$out += [string]$item
			}
		}
	} finally {
		$ErrorActionPreference = $previous
	}
	return @{Code = $code; Text = (($out -join "`n").Trim()); Error = (($err -join "`n").Trim())}
}

function Invoke-SidraDocker([string[]]$CommandArgs) {
	$previous = $ErrorActionPreference
	$ErrorActionPreference = 'Continue'
	$code = 0
	try {
		& $script:SidraEngine @CommandArgs
		$code = $LASTEXITCODE
	} finally {
		$ErrorActionPreference = $previous
	}
	return $code
}

# pg_dump writes a binary stream. PowerShell redirection decodes that stream as text and corrupts
# it, so the bytes go to the file through the process itself.
function Invoke-SidraDockerToFile([string[]]$CommandArgs, [string]$OutFile, [string]$WorkingDir) {
	$errorFile = "$OutFile.stderr"
	$process = Start-Process -FilePath $script:SidraEngine -ArgumentList $CommandArgs -RedirectStandardOutput $OutFile -RedirectStandardError $errorFile -WorkingDirectory $WorkingDir -NoNewWindow -Wait -PassThru
	$code = $process.ExitCode
	if (Test-Path -LiteralPath $errorFile) {
		Remove-Item -LiteralPath $errorFile -Force
	}
	return $code
}

function Test-SidraWsl2 {
	$command = Get-Command wsl.exe -ErrorAction SilentlyContinue
	if ($null -eq $command) {
		return $false
	}
	$previous = $ErrorActionPreference
	$ErrorActionPreference = 'Continue'
	$code = 1
	try {
		& wsl.exe --status 2>&1 | Out-Null
		$code = $LASTEXITCODE
	} finally {
		$ErrorActionPreference = $previous
	}
	return ($code -eq 0)
}

function Invoke-SidraPreflight {
	if ($PSVersionTable.PSVersion.Major -lt 5) {
		Stop-Sidra 'This installer needs Windows PowerShell 5.1 or PowerShell 7 or newer.' $SidraExitPrerequisite
	}
	if (-not (Test-SidraWindowsHost)) {
		Stop-Sidra 'This installer runs on Windows. On Linux and macOS run install.sh instead.' $SidraExitPrerequisite
	}
	if ($PSVersionTable.PSVersion.Major -lt 6) {
		[System.Net.ServicePointManager]::SecurityProtocol = [System.Net.SecurityProtocolType]::Tls12
	}
	if ($Engine.Length -gt 0) {
		$script:SidraEngine = $Engine
	} elseif ($null -ne (Get-Command docker -ErrorAction SilentlyContinue)) {
		$script:SidraEngine = 'docker'
		if ($null -ne (Get-Command podman -ErrorAction SilentlyContinue) -and (Invoke-SidraCapture @('info')).Code -ne 0) {
			$script:SidraEngine = 'podman'
			if ((Invoke-SidraCapture @('info')).Code -eq 0) {
				Write-SidraLine 'docker does not answer and podman does, so this run drives podman. Pass -Engine docker to use docker instead.'
			} else {
				$script:SidraEngine = 'docker'
			}
		}
	} elseif ($null -ne (Get-Command podman -ErrorAction SilentlyContinue)) {
		$script:SidraEngine = 'podman'
	} else {
		Stop-Sidra 'Neither docker nor podman is on PATH. Install Docker Desktop with the WSL2 backend, or pass -Engine with the command that drives your containers.' $SidraExitPrerequisite
	}
	if ($null -eq (Get-Command $script:SidraEngine -ErrorAction SilentlyContinue)) {
		Stop-Sidra "$($script:SidraEngine) is not on PATH. Pass -Engine with the command that drives your containers." $SidraExitPrerequisite
	}
	# Every engine that speaks the Docker CLI reports itself as "<name> version X",
	# and Podman's 5.x is not Docker's 5.x, so the floor has to belong to whichever
	# one answered.
	$reported = Invoke-SidraCapture @('--version')
	$minimumEngine = $SidraMinimumEngineVersion
	if ($reported.Code -eq 0 -and $reported.Text -match '^\s*podman\s+version') {
		$script:SidraEngineLabel = 'Podman'
		$minimumEngine = $SidraMinimumPodmanVersion
	}
	$engine = Invoke-SidraCapture @('version', '--format', '{{.Server.Version}}')
	if ($engine.Code -ne 0) {
		Stop-Sidra "$($script:SidraEngine) does not answer. Start it and run this script again." $SidraExitPrerequisite
	}
	$compose = Invoke-SidraCapture @('compose', 'version', '--short')
	if ($compose.Code -ne 0) {
		Stop-Sidra 'The Docker Compose v2 plugin is missing. Docker Desktop ships it.' $SidraExitPrerequisite
	}
	if (-not (Test-SidraVersionAtLeast $engine.Text $minimumEngine)) {
		Stop-Sidra "$($script:SidraEngineLabel) $($engine.Text) is older than $minimumEngine. Compose is $($compose.Text)." $SidraExitPrerequisite
	}
	if (-not (Test-SidraVersionAtLeast $compose.Text $SidraMinimumComposeVersion)) {
		Stop-Sidra "Compose $($compose.Text) is older than $SidraMinimumComposeVersion. $($script:SidraEngineLabel) is $($engine.Text)." $SidraExitPrerequisite
	}
	$osType = Invoke-SidraCapture @('info', '--format', '{{.OSType}}')
	if ($osType.Code -ne 0) {
		Stop-Sidra 'The Docker daemon does not report its container platform.' $SidraExitPrerequisite
	}
	if ($osType.Text -ne 'linux') {
		Stop-Sidra "Docker runs $($osType.Text) containers. Switch Docker Desktop to Linux containers." $SidraExitPrerequisite
	}
	Write-SidraLine "$($script:SidraEngineLabel) $($engine.Text) and Compose $($compose.Text) are ready."
	if (-not (Test-SidraWsl2)) {
		Write-SidraLine 'WSL 2 is not present. Docker Desktop with the WSL2 backend is the supported Windows setup.'
	}
}

function Assert-SidraDomain([string]$Value) {
	if ($Value -cmatch '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$') {
		return
	}
	Stop-Sidra "-Domain must be a lowercase hostname such as chat.example.com. Got: $Value" $SidraExitUsage
}

function Assert-SidraEmail([string]$Value) {
	if ($Value -match '^[^@\s]+@[^@\s]+$') {
		return
	}
	Stop-Sidra "-Email must be one address such as you@example.com. Got: $Value" $SidraExitUsage
}

function Get-SidraRefForTag([string]$Tag) {
	if ($Tag -eq 'v1' -or $Tag -eq 'latest') {
		return 'main'
	}
	return $Tag
}

# The images come from SIDRA_IMAGE_TAG and the stack files come from a git ref. A release tags its
# images and its commit with the same CalVer string, so a pinned tag names the commit that holds its
# compose files. The moving tags v1 and latest map to main, which can run ahead of the v1 images.
function Assert-SidraDerivedRef([string]$Value, [string]$EnvPath) {
	if ($Value.Length -eq 0) {
		Stop-Sidra "$EnvPath declares no SIDRA_IMAGE_TAG, so no ref can be derived. Pass -Ref." $SidraExitRefused
	}
	if ($Value -match '\s' -or $Value -match '(^|/)\.\.(/|$)') {
		Stop-Sidra "SIDRA_IMAGE_TAG is $Value, which is not a git ref. Pass -Ref." $SidraExitRefused
	}
}

function Assert-SidraRef([string]$Value) {
	if ($Value.Length -eq 0) {
		return
	}
	if ($Value -match '\s') {
		Stop-Sidra '-Ref must not contain whitespace.' $SidraExitUsage
	}
	if ($Value -match '(^|/)\.\.(/|$)') {
		Stop-Sidra '-Ref must not contain a parent segment.' $SidraExitUsage
	}
}

function Assert-SidraEdgeBind([string]$Value) {
	if ($Value -match '^\S+:\d{1,5}$') {
		return
	}
	Stop-Sidra "-EdgeBind must be an address and port such as 127.0.0.1:8080. Got: $Value" $SidraExitUsage
}

function Read-SidraValue([string]$Prompt) {
	for ($attempt = 0; $attempt -lt 3; $attempt++) {
		$answer = Read-Host -Prompt $Prompt
		if ($null -ne $answer) {
			$answer = $answer.Trim()
			if ($answer.Length -gt 0) {
				return $answer
			}
		}
	}
	Stop-Sidra 'Three empty answers. Nothing was written.' $SidraExitUsage
}

function Resolve-SidraValue([string]$Value, [string]$Prompt, [string]$Flag, [bool]$AllowPrompt) {
	if ($Value.Length -gt 0) {
		return $Value
	}
	if (-not $AllowPrompt) {
		Stop-Sidra "$Flag is required." $SidraExitUsage
	}
	return Read-SidraValue $Prompt
}

function New-SidraRandomBytes([int]$Count) {
	$bytes = New-Object byte[] $Count
	$generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
	try {
		$generator.GetBytes($bytes)
	} finally {
		$generator.Dispose()
	}
	return ,$bytes
}

function ConvertTo-SidraHex([byte[]]$Bytes) {
	return [System.BitConverter]::ToString($Bytes).Replace('-', '').ToLowerInvariant()
}

function ConvertTo-SidraBase64Url([byte[]]$Bytes) {
	$text = [System.Convert]::ToBase64String($Bytes)
	return $text.TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

# The VAPID pair is the one secret in .env that no random draw produces.
# SIDRA_VAPID_PUBLIC_KEY is base64url of the 65-byte uncompressed P-256 point and
# SIDRA_VAPID_PRIVATE_KEY is base64url of its 32-byte scalar. The stack requires both even when
# nobody enables browser notifications. The private key is 43 characters and the public key is 87.
#
# By hand on a host with openssl:
#   openssl ecparam -name prime256v1 -genkey -noout -out vapid.pem
#   openssl ec -in vapid.pem -outform DER | od -An -tx1 -N7 | tr -d ' \n'
#   The line above must print 30770201010420. Any other value means a short
#   scalar, so delete vapid.pem and draw again before going on.
#   openssl ec -in vapid.pem -outform DER | tail -c +8 | head -c 32 | openssl base64 -A | tr '+/' '-_' | tr -d '='
#   openssl ec -in vapid.pem -pubout -outform DER | tail -c 65 | openssl base64 -A | tr '+/' '-_' | tr -d '='
function New-SidraVapidPair {
	for ($attempt = 0; $attempt -lt $SidraVapidAttempts; $attempt++) {
		$key = $null
		$parameters = $null
		try {
			$curve = [System.Security.Cryptography.ECCurve]::CreateFromFriendlyName('nistP256')
			$key = [System.Security.Cryptography.ECDsa]::Create($curve)
			$parameters = $key.ExportParameters($true)
		} catch {
			Stop-Sidra 'The .NET P-256 provider is unavailable. Install .NET Framework 4.7.2 or newer, or run this script under PowerShell 7.' $SidraExitSecret
		} finally {
			if ($null -ne $key) {
				$key.Dispose()
			}
		}
		if ($parameters.D.Length -ne 32) {
			continue
		}
		if ($parameters.Q.X.Length -ne 32) {
			continue
		}
		if ($parameters.Q.Y.Length -ne 32) {
			continue
		}
		$point = New-Object byte[] 65
		$point[0] = 4
		[System.Array]::Copy($parameters.Q.X, 0, $point, 1, 32)
		[System.Array]::Copy($parameters.Q.Y, 0, $point, 33, 32)
		$public = ConvertTo-SidraBase64Url $point
		$private = ConvertTo-SidraBase64Url $parameters.D
		if ($public.Length -ne 87) {
			continue
		}
		if ($private.Length -ne 43) {
			continue
		}
		return @{Public = $public; Private = $private}
	}
	Stop-Sidra "The P-256 provider returned $SidraVapidAttempts keys of the wrong size. Nothing was written." $SidraExitSecret
}

function ConvertTo-SidraLfFile([string]$Path) {
	$bytes = [System.IO.File]::ReadAllBytes($Path)
	$output = New-Object System.Collections.Generic.List[byte]
	for ($index = 0; $index -lt $bytes.Length; $index++) {
		if ($bytes[$index] -eq 13) {
			if (($index + 1) -lt $bytes.Length) {
				if ($bytes[$index + 1] -eq 10) {
					continue
				}
			}
		}
		$output.Add($bytes[$index])
	}
	if ($output.Count -eq $bytes.Length) {
		return
	}
	[System.IO.File]::WriteAllBytes($Path, $output.ToArray())
}

function Set-SidraPrivateFile([string]$Path) {
	$identity = [System.Security.Principal.WindowsIdentity]::GetCurrent()
	$acl = Get-Acl -Path $Path
	$acl.SetAccessRuleProtection($true, $false)
	foreach ($rule in @($acl.Access)) {
		[void]$acl.RemoveAccessRule($rule)
	}
	$owner = New-Object System.Security.AccessControl.FileSystemAccessRule($identity.User, 'FullControl', 'Allow')
	$acl.AddAccessRule($owner)
	Set-Acl -Path $Path -AclObject $acl
}

# A record holds a copy of .env, so the directory itself is closed to everyone but the account
# that took it.
function Set-SidraPrivateDirectory([string]$Path) {
	$identity = [System.Security.Principal.WindowsIdentity]::GetCurrent()
	$acl = Get-Acl -Path $Path
	$acl.SetAccessRuleProtection($true, $false)
	foreach ($rule in @($acl.Access)) {
		[void]$acl.RemoveAccessRule($rule)
	}
	$owner = New-Object System.Security.AccessControl.FileSystemAccessRule($identity.User, 'FullControl', 'ContainerInherit, ObjectInherit', 'None', 'Allow')
	$acl.AddAccessRule($owner)
	Set-Acl -Path $Path -AclObject $acl
}

function Remove-SidraTemporary([string]$Path) {
	if (Test-Path -LiteralPath $Path) {
		Remove-Item -LiteralPath $Path -Force
	}
}

function New-SidraStagingDirectory([string]$Parent) {
	$staging = Join-Path $Parent ".sidra-install.$PID"
	if (Test-Path -LiteralPath $staging) {
		Remove-Item -LiteralPath $staging -Recurse -Force
	}
	New-Item -ItemType Directory -Path $staging -Force | Out-Null
	return $staging
}

function Remove-SidraStagingDirectory([string]$Path) {
	if ($Path.Length -gt 0 -and (Test-Path -LiteralPath $Path)) {
		Remove-Item -LiteralPath $Path -Recurse -Force
	}
}

# By hand, for one file:
#   Invoke-WebRequest -Uri https://raw.githubusercontent.com/onsidra/sidra/main/deploy/self-hosting/docker-compose.yml -OutFile docker-compose.yml
#
# The files come from a git ref and the images come from SIDRA_IMAGE_TAG. The ref is derived from
# the tag unless -Ref names one. A pinned CalVer tag names the commit its images were built from, so
# its compose file asks only for variables those images read. The moving tags v1 and latest map to
# main, and main's compose file can run ahead of the v1 images until the image builds are dispatched
# again.
#
# Everything lands in a staging directory first, so a failed download leaves the working directory
# on the set it already had, and so the upgrade can compare old against new before replacing.
function Get-SidraStackFiles([string]$StagingDir, [string]$RefValue) {
	$base = "$SidraRawBase/$RefValue/$SidraStackPath"
	foreach ($name in $SidraStackFiles) {
		$destination = Join-Path $StagingDir $name
		try {
			Invoke-WebRequest -Uri "$base/$name" -OutFile $destination -UseBasicParsing -MaximumRedirection 5 -TimeoutSec 120
		} catch {
			Stop-Sidra "Download failed: $base/$name. Pass -Ref to name the ref the stack files come from." $SidraExitDownload
		}
		if ((Get-Item -LiteralPath $destination).Length -eq 0) {
			Stop-Sidra "Download returned an empty file: $name" $SidraExitDownload
		}
		ConvertTo-SidraLfFile $destination
		if ($name -eq 'docker-compose.yml') {
			$content = [System.IO.File]::ReadAllText($destination)
			if ($content -notmatch '(?m)^services:') {
				Stop-Sidra "docker-compose.yml from $RefValue holds no services block." $SidraExitDownload
			}
		}
		Write-SidraLine "Downloaded $name"
	}
}

# None of these files is part of an image, and all four are read from the working directory, so
# docker compose pull never updates any of them. That is why an upgrade refreshes them itself.
#
# A refreshed docker-compose.yml can declare a variable the running .env does not define. Compose
# writes ${NAME:?message} for a variable the stack requires and stops with that message until .env
# sets it, and ${NAME:-default} for one that needs nothing from the operator. Every optional
# override ships commented out in .env.example, so a new required key is the only kind that asks
# for an edit.
function Move-SidraStackFiles([string]$StagingDir, [string]$TargetDir) {
	foreach ($name in $SidraStackFiles) {
		Move-Item -LiteralPath (Join-Path $StagingDir $name) -Destination (Join-Path $TargetDir (Get-SidraPlacedName $name)) -Force
	}
	$script:SidraStackServices = $null
}

# The same file by hand, which is what the caller of this function does in one pass:
#
#   Copy-Item .env.example .env
#
# Close .env to every account but your own, then set SIDRA_DOMAIN, the one value only the operator
# knows. SIDRA_VAPID_EMAIL is optional, and compose derives admin@SIDRA_DOMAIN while it is unset.
# The five other non-secret keys in the list above ship correct in .env.example and need no edit.
#
# Every secret in .env.example contains the literal CHANGE_ME, apart from SIDRA_SETUP_TOKEN,
# which sits there as a commented line. A key whose name ends in _BASE64
# takes 32 random bytes as base64, every other key takes 32 random bytes as hex, and the VAPID pair
# comes from the generator above.
#
# Under -Tls proxy, COMPOSE_FILE and SIDRA_EDGE_BIND already sit in .env.example as commented
# lines, so by hand they are uncommented rather than added.
function Write-SidraEnvFile([string]$Path, [string[]]$Lines) {
	$temporary = "$Path.new"
	Remove-SidraTemporary $temporary
	$encoding = New-Object System.Text.UTF8Encoding($false)
	[System.IO.File]::WriteAllText($temporary, '', $encoding)
	Set-SidraPrivateFile $temporary
	$text = ($Lines -join "`n") + "`n"
	[System.IO.File]::WriteAllText($temporary, $text, $encoding)
	Move-Item -LiteralPath $temporary -Destination $Path -Force
}

function Get-SidraEnvLines([string]$EnvPath) {
	$text = [System.IO.File]::ReadAllText($EnvPath)
	return $text.Replace("`r`n", "`n").TrimEnd("`n").Split("`n")
}

function Get-SidraEnvValue([string]$EnvPath, [string]$Name) {
	foreach ($line in Get-SidraEnvLines $EnvPath) {
		if ($line.StartsWith("$Name=")) {
			return $line.Substring($Name.Length + 1)
		}
	}
	return ''
}

function Get-SidraProperty($Row, [string]$Name) {
	$property = $Row.PSObject.Properties[$Name]
	if ($null -eq $property) {
		return ''
	}
	if ($null -eq $property.Value) {
		return ''
	}
	return [string]$property.Value
}

function Get-SidraComposeRows {
	$result = Invoke-SidraCapture @('compose', 'ps', '--all', '--format', 'json')
	if ($result.Code -ne 0) {
		return @()
	}
	$text = $result.Text
	if ($text.Length -eq 0) {
		return @()
	}
	$rows = @()
	if ($text.StartsWith('[')) {
		$rows = @($text | ConvertFrom-Json)
		return $rows
	}
	foreach ($line in $text.Split("`n")) {
		$candidate = $line.Trim()
		if ($candidate.Length -eq 0) {
			continue
		}
		$rows += ($candidate | ConvertFrom-Json)
	}
	return $rows
}

function Measure-SidraReadyRows($Rows) {
	$ready = 0
	foreach ($row in $Rows) {
		$service = Get-SidraProperty $row 'Service'
		$state = Get-SidraProperty $row 'State'
		$health = Get-SidraProperty $row 'Health'
		if ($service -eq $SidraInitService) {
			if ($state -eq 'exited') {
				if ((Get-SidraProperty $row 'ExitCode') -eq '0') {
					$ready++
				}
			}
			continue
		}
		if ($state -ne 'running') {
			continue
		}
		if ($health.Length -gt 0) {
			if ($health -ne 'healthy') {
				continue
			}
		}
		$ready++
	}
	return $ready
}

# Readiness comes from Compose state, which is local and authoritative.
#
# By hand:
#   docker compose ps
#
# Every service reads running or healthy except seaweedfs-init, which reads exited (0) because it
# is a one-shot bucket initialiser.
function Wait-SidraStack([string]$Lead) {
	Write-SidraLine $Lead
	$deadline = (Get-Date).AddSeconds($SidraReadyTimeoutSeconds)
	$reportAt = (Get-Date).AddSeconds($SidraReadyReportSeconds)
	while ((Get-Date) -lt $deadline) {
		$rows = @(Get-SidraComposeRows | Where-Object { Test-SidraStackDefinesService (Get-SidraProperty $_ 'Service') (Get-Location).Path })
		if ($rows.Count -gt 0) {
			$ready = Measure-SidraReadyRows $rows
			if ($ready -eq $rows.Count) {
				Write-SidraLine "All $($rows.Count) services report healthy."
				return
			}
			if ((Get-Date) -ge $reportAt) {
				Write-SidraLine "$ready of $($rows.Count) services are ready."
				$reportAt = (Get-Date).AddSeconds($SidraReadyReportSeconds)
			}
		}
		Start-Sleep -Seconds $SidraReadyIntervalSeconds
	}
	Stop-Sidra "The stack did not report healthy within $SidraReadyTimeoutSeconds seconds. Read docker compose ps and docker compose logs." $SidraExitUnhealthy
}

# The origin browsers use. .env states it outright when SIDRA_PUBLIC_ORIGIN is set, and Compose
# otherwise builds the same string from the scheme, the domain and the port, dropping a port that
# is the default for its scheme.
#
# Compose expands a ${...} reference inside an .env value and this script does not, so a
# SIDRA_PUBLIC_ORIGIN written that way is skipped rather than printed back with the braces still
# in it. The three names below say the same address, so the derived string is the right one to
# fall back to.
#
# By hand:
#   Select-String -Path .env -Pattern '^SIDRA_(PUBLIC_ORIGIN|PUBLIC_SCHEME|DOMAIN|PUBLIC_PORT)='
function Get-SidraPublicOrigin([string]$EnvPath) {
	$origin = Get-SidraEnvValue $EnvPath 'SIDRA_PUBLIC_ORIGIN'
	if ($origin.Contains('${')) {
		Write-SidraProblem 'SIDRA_PUBLIC_ORIGIN in .env holds a ${...} reference. This script does not expand those, so the address below comes from SIDRA_PUBLIC_SCHEME, SIDRA_DOMAIN and SIDRA_PUBLIC_PORT instead.'
		$origin = ''
	}
	if ($origin.Length -gt 0) {
		return $origin.TrimEnd('/')
	}
	$originHost = Get-SidraEnvValue $EnvPath 'SIDRA_DOMAIN'
	if ($originHost.Length -eq 0) {
		return ''
	}
	$scheme = Get-SidraEnvValue $EnvPath 'SIDRA_PUBLIC_SCHEME'
	if ($scheme.Length -eq 0) {
		$scheme = 'https'
	}
	$port = Get-SidraEnvValue $EnvPath 'SIDRA_PUBLIC_PORT'
	$suffix = ''
	if ($port.Length -gt 0 -and -not (($scheme -eq 'http' -and $port -eq '80') -or ($scheme -eq 'https' -and $port -eq '443'))) {
		$suffix = ":$port"
	}
	return "${scheme}://${originHost}${suffix}"
}

# The public probe is informational. A host behind hairpin NAT cannot always reach its own
# hostname, and a false failure there would be worse than no probe. It asks the origin .env
# advertises, so an instance on a non-default port is probed where it actually answers.
function Test-SidraPublicHealth([string]$Origin) {
	$url = "$Origin$SidraHealthPath"
	$authority = $Origin
	$separator = $Origin.IndexOf('://')
	if ($separator -ge 0) {
		$authority = $Origin.Substring($separator + 3)
	}
	$probeHost = $authority
	$probePort = if ($Origin.StartsWith('http://')) { '80' } else { '443' }
	$colon = $authority.IndexOf(':')
	if ($colon -ge 0) {
		$probeHost = $authority.Substring(0, $colon)
		$probePort = $authority.Substring($colon + 1)
	}
	try {
		$response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 20
		Write-SidraLine "$url returned $([int]$response.StatusCode)."
	} catch {
		Write-SidraLine "$url did not answer with 200. Confirm the DNS record for $probeHost and that inbound port $probePort reaches this host."
	}
}

function Get-SidraComposeProject([string]$TargetDir) {
	if ($null -ne $env:COMPOSE_PROJECT_NAME -and $env:COMPOSE_PROJECT_NAME.Length -gt 0) {
		return $env:COMPOSE_PROJECT_NAME
	}
	foreach ($line in [System.IO.File]::ReadAllText((Join-Path $TargetDir $script:SidraComposeBase)).Split("`n")) {
		if ($line -match '^name:\s*(\S+)') {
			return $Matches[1]
		}
	}
	return ''
}

$script:SidraComposeOut = ''
$script:SidraComposeSelector = ''
$script:SidraComposeErr = ''

# One read-only Compose query, with what Compose printed on stderr kept.
#
# Compose loads the whole file set and interpolates every variable in it before it answers either
# query below. A file that is not there, a file it cannot read and a required variable .env does
# not set all fail at that point, and the stderr text is the only thing that says which of them it
# was.
function Invoke-SidraComposeQuery([string]$Selector) {
	$result = Invoke-SidraCapture @('compose', 'config', $Selector)
	$script:SidraComposeOut = $result.Text
	$script:SidraComposeErr = $result.Error
	$script:SidraComposeSelector = $Selector
	return $result.Code
}

# The two readers below parse whatever the last query returned, so each one names
# the selector it belongs to. Reading the wrong one would otherwise hand back the
# other kind of list with nothing to say it was wrong.
function Assert-SidraComposeSelector([string]$Selector) {
	if ($script:SidraComposeSelector -ne $Selector) {
		Stop-Sidra "Internal error: read of $Selector after a $($script:SidraComposeSelector) query." $SidraExitSecret
	}
}

# What Compose printed on the last query, indented one level for the caller.
function Get-SidraComposeError([string]$Indent) {
	if ($script:SidraComposeErr.Length -eq 0) {
		return "${Indent}nothing"
	}
	return (($script:SidraComposeErr.Split("`n") | ForEach-Object {"$Indent$_"}) -join "`n")
}

# The image references the stack resolves to, deduplicated, from the last query. Compose expands
# them from docker-compose.yml and .env, so this is the same resolution docker compose pull
# performs. It names the images, not the versions of them.
#
# By hand:
#   docker compose config --images
function Get-SidraComposeImages {
	Assert-SidraComposeSelector '--images'
	$refs = @()
	foreach ($line in $script:SidraComposeOut.Split("`n")) {
		$candidate = $line.Trim()
		if ($candidate.Length -gt 0) {
			$refs += $candidate
		}
	}
	return @($refs | Sort-Object -Unique)
}

function Get-SidraImageId([string]$Reference) {
	$result = Invoke-SidraCapture @('image', 'inspect', '--format', '{{.Id}}', $Reference)
	if ($result.Code -ne 0) {
		return ''
	}
	return $result.Text
}

# The image ID each container was actually created from, against the reference Compose created it
# under.
#
# docker image inspect <reference> answers a different question: what that tag points at on this
# host now. The two disagree whenever a newer image already sits under a moving tag, which is the
# state an upgrade that pulled and then failed leaves behind, and that is the state the operator
# re-runs -Update from. Reading the tag there records the image the stack is about to move to as
# the image it is moving from, and the rollback that follows puts back what is already running
# while reporting success.
#
# By hand:
#   docker compose ps -aq | xargs docker inspect --format '{{.Config.Image}} {{.Image}}'
# The text of a captured stream, indented one level for the caller, or a word
# saying there was none.
function Get-SidraIndented([string]$Text, [string]$Indent) {
	if ([string]::IsNullOrWhiteSpace($Text)) {
		return "${Indent}nothing"
	}
	return (($Text -split "`n") | ForEach-Object {"$Indent$_"}) -join "`n"
}

function Get-SidraRunningImageIds {
	$ids = Invoke-SidraCapture @('compose', 'ps', '-aq')
	$map = @{}
	if ($ids.Code -ne 0) {
		Stop-Sidra "docker compose ps failed, so what is running cannot be read and the record would name no image ID at all. Compose printed:`n$(Get-SidraIndented $ids.Error '  ')" $SidraExitPrerequisite
	}
	if ($ids.Text.Length -eq 0) {
		return $map
	}
	foreach ($container in $ids.Text.Split("`n")) {
		$candidate = $container.Trim()
		if ($candidate.Length -eq 0) {
			continue
		}
		$row = Invoke-SidraCapture @('inspect', '--format', '{{.Config.Image}} {{.Image}}', $candidate)
		if ($row.Code -ne 0) {
			Stop-Sidra "docker inspect failed for $candidate, so the image ID under its reference cannot be read and a rollback would have nothing to go back to. Docker printed:`n$(Get-SidraIndented $row.Error '  ')" $SidraExitPrerequisite
		}
		$parts = $row.Text.Trim().Split(' ')
		if ($parts.Count -lt 2) {
			continue
		}
		if (-not $map.ContainsKey($parts[0])) {
			$map[$parts[0]] = $parts[1]
		}
	}
	return $map
}

function Get-SidraRunningImageId($Running, [string]$Reference) {
	if ($null -ne $Running -and $Running.ContainsKey($Reference)) {
		return [string]$Running[$Reference]
	}
	return ''
}

function Get-SidraPostgresMajor([string]$Path, [string]$EnvPath) {
	if (-not (Test-Path -LiteralPath $Path)) {
		return ''
	}
	$image = ''
	foreach ($line in [System.IO.File]::ReadAllText($Path).Split("`n")) {
		if ($line -match '^\s*image:\s*(postgres:\S*)') {
			$image = $Matches[1]
			break
		}
	}
	if ($image.Length -eq 0) {
		foreach ($line in [System.IO.File]::ReadAllText($Path).Split("`n")) {
			if ($line -match '^\s*image:\s*\$\{SIDRA_POSTGRES_IMAGE:-([^}]*)\}') {
				$image = $Matches[1]
				$configured = Get-SidraComposeValue $EnvPath 'SIDRA_POSTGRES_IMAGE'
				if ($configured.Length -gt 0) {
					$image = $configured
				}
				break
			}
		}
	}
	$name = ($image -split '@')[0]
	$name = ($name -split '/')[-1]
	if ($name -match ':(\d+)[^:]*$') {
		return $Matches[1]
	}
	return ''
}

# -Force, because Get-Item without it returns nothing for a file the filesystem marks hidden while
# Test-Path still reports that file as present, and the pair reads as a file of zero bytes.
function Get-SidraFileLength([string]$Path) {
	$item = Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
	if ($null -eq $item -or $item.PSIsContainer) {
		return 0
	}
	return [long]$item.Length
}

function Test-SidraSameFile([string]$Left, [string]$Right) {
	if (-not (Test-Path -LiteralPath $Left)) {
		return $false
	}
	if (-not (Test-Path -LiteralPath $Right)) {
		return $false
	}
	return ((Get-FileHash -LiteralPath $Left -Algorithm SHA256).Hash -eq (Get-FileHash -LiteralPath $Right -Algorithm SHA256).Hash)
}

# Which mounted files the refresh changes, and therefore which services need a restart rather than
# a recreate. The comparison happens while the new copies are still staged, because once they are
# in place the old bytes are gone.
function Get-SidraChangedMounts([string]$TargetDir, [string]$StagingDir) {
	$changed = @()
	foreach ($entry in $SidraMountedFiles) {
		$current = Join-Path $TargetDir $entry.Name
		$fresh = Join-Path $StagingDir $entry.Name
		if (-not (Test-Path -LiteralPath $current)) {
			continue
		}
		if (-not (Test-SidraSameFile $current $fresh)) {
			$changed += $entry
		}
	}
	return @($changed)
}

# The service names the docker-compose.yml in place defines.
#
# A rollback puts back the stack files the record holds, and a record taken before a service was
# renamed names the old service. Restarting a service the file in place does not define fails, so
# the name is checked first.
#
# By hand:
#   docker compose config --services
function Get-SidraComposeServices {
	Assert-SidraComposeSelector '--services'
	$services = @()
	foreach ($line in $script:SidraComposeOut.Split("`n")) {
		$candidate = $line.Trim()
		if ($candidate.Length -gt 0) {
			$services += $candidate
		}
	}
	return @($services)
}

function Restart-SidraMounts($Entries, [string]$TargetDir) {
	if (@($Entries).Count -eq 0) {
		return
	}
	if ((Invoke-SidraComposeQuery '--services') -ne 0) {
		Stop-Sidra "docker compose config --services failed in $TargetDir, so the services that mount a refreshed file cannot be restarted. Compose printed:`n$(Get-SidraComposeError '  ')" $SidraExitUnhealthy
	}
	$services = @(Get-SidraComposeServices)
	foreach ($entry in $Entries) {
		if ($services -notcontains $entry.Service) {
			Write-SidraLine "Skipping the restart of $($entry.Service), because the $($script:SidraComposeBase) in $TargetDir defines no service by that name."
			continue
		}
		Write-SidraLine "Restarting $($entry.Service), because $($entry.Name) is mounted into it and up -d does not reload a mounted file."
		$code = Invoke-SidraDocker @('compose', 'restart', $entry.Service)
		if ($code -ne 0) {
			Stop-Sidra "docker compose restart $($entry.Service) failed." $SidraExitUnhealthy
		}
	}
}

# A record is created before the upgrade touches anything, so a run that refuses or fails after
# this point still leaves one behind. Such a record describes the state the instance is already
# in, which makes a rollback to it a no-op rather than a mistake. Only the newest record is ever
# used.
function New-SidraRecord([string]$BackupRoot) {
	if (-not (Test-Path -LiteralPath $BackupRoot)) {
		New-Item -ItemType Directory -Path $BackupRoot -Force | Out-Null
	}
	Set-SidraPrivateDirectory $BackupRoot
	$stamp = (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssZ')
	$record = Join-Path $BackupRoot "$SidraRecordPrefix$stamp"
	if (Test-Path -LiteralPath $record) {
		Stop-Sidra "$record exists already." $SidraExitRefused
	}
	New-Item -ItemType Directory -Path $record -Force | Out-Null
	Set-SidraPrivateDirectory $record
	return $record
}

function Get-SidraRecordTag([string]$Record) {
	$path = Join-Path $Record $SidraTagFile
	if (-not (Test-Path -LiteralPath $path)) {
		return ''
	}
	$lines = @(Get-Content -LiteralPath $path -TotalCount 1)
	if ($lines.Count -eq 0 -or $null -eq $lines[0]) {
		return ''
	}
	return ([string]$lines[0]).Trim()
}

function Set-SidraEnvValue([string]$EnvPath, [string]$Name, [string]$Value) {
	$lines = @(Get-SidraEnvLines $EnvPath)
	$written = $false
	$out = @()
	foreach ($line in $lines) {
		if ($line.StartsWith("$Name=")) {
			$out += "$Name=$Value"
			$written = $true
		} else {
			$out += $line
		}
	}
	if (-not $written) {
		$out += "$Name=$Value"
	}
	Write-SidraEnvFile $EnvPath $out
}

# Step 0 of an upgrade: mint the values the refreshed stack requires.
#
# Compose stops on a ${NAME:?} it cannot resolve, so a key the running .env does not hold fails
# every command this script runs before it reaches the step that would have reported it. Writing
# the value first is what makes the rest of the run possible. This runs before the record, so the
# .env the record saves is the one that works.
# The keys the run would write, without writing any of them. The plan and the run
# read the same list, so a plan cannot describe a run that does something else.
function Get-SidraMissingRequiredSecrets([string]$EnvPath) {
	$missing = @()
	foreach ($entry in $SidraUpgradeSecretKeys) {
		$current = Get-SidraEnvValue $EnvPath $entry.Name
		if ($current.Length -eq 0 -or $current -eq 'CHANGE_ME') {
			$missing += $entry.Name
		}
	}
	return @($missing)
}

# A plan writes nothing itself. The run it describes writes .env before it reads
# anything when a required key is absent, and saying otherwise would describe a
# different run.
function Write-SidraPlanFooter($Missing) {
	if ($Missing.Count -gt 0) {
		Write-SidraLine 'This plan wrote nothing. The run it describes writes the keys above into .env before anything else.'
	} else {
		Write-SidraLine 'Nothing outside a temporary directory was written.'
	}
}

function Add-SidraRequiredSecrets([string]$EnvPath) {
	foreach ($entry in $SidraUpgradeSecretKeys) {
		$current = Get-SidraEnvValue $EnvPath $entry.Name
		if ($current.Length -ne 0 -and $current -ne 'CHANGE_ME') {
			continue
		}
		$value = ''
		if ($entry.Kind -eq 'hex') {
			$value = ConvertTo-SidraHex (New-SidraRandomBytes 32)
		} elseif ($entry.Kind -eq 'base64') {
			$value = [System.Convert]::ToBase64String((New-SidraRandomBytes 32))
		} else {
			Stop-Sidra "Unknown secret kind $($entry.Kind) for $($entry.Name)." $SidraExitSecret
		}
		if ($value.Length -eq 0) {
			Stop-Sidra "Generated an empty value for $($entry.Name)." $SidraExitSecret
		}
		Set-SidraEnvValue $EnvPath $entry.Name $value
		Write-SidraLine "Wrote $($entry.Name) into .env. The refreshed stack requires it and this instance held no usable value."
	}
}

function Get-SidraNewestRecord([string]$BackupRoot) {
	if (-not (Test-Path -LiteralPath $BackupRoot)) {
		return ''
	}
	$records = @(Get-ChildItem -LiteralPath $BackupRoot -Directory -ErrorAction SilentlyContinue | Where-Object {$_.Name.StartsWith($SidraRecordPrefix)} | Sort-Object -Property Name)
	if ($records.Count -eq 0) {
		return ''
	}
	return $records[$records.Count - 1].FullName
}

function Write-SidraTextFile([string]$Path, [string[]]$Lines) {
	$encoding = New-Object System.Text.UTF8Encoding($false)
	$text = ($Lines -join "`n") + "`n"
	[System.IO.File]::WriteAllText($Path, $text, $encoding)
}

# Step 1 of an upgrade: record what is running before anything moves.
#
# SIDRA_IMAGE_TAG defaults to v1, which tracks the latest compatible release. The tag therefore
# reads v1 before and after the upgrade, and the image ID is the only thing that tells two
# releases apart. That is what makes this record the version history the stack does not otherwise
# keep, and what makes a rollback possible on a moving tag.
#
# The reference list comes from Compose and the ID under each reference comes from the container
# running it, for the reason in Get-SidraRunningImageIds. A reference no container uses is
# recorded as `-`, which a rollback skips, because a version that was not running is not a version
# to go back to.
#
# By hand:
#   docker compose images
# The record directory is created once both refusals above have passed, so a run
# that stops here leaves no record behind. A record with no images file would
# otherwise sort newest and take the place of the last usable one, and a rollback
# reads the newest.
function Save-SidraVersionRecord([string]$BackupRoot, [string]$EnvPath, [string]$TargetDir) {
	$running = Get-SidraRunningImageIds
	if ((Invoke-SidraComposeQuery '--images') -ne 0) {
		Stop-Sidra "docker compose config --images failed in $TargetDir, so the running version cannot be recorded. Compose printed:`n$(Get-SidraComposeError '  ')" $SidraExitPrerequisite
	}
	$refs = @(Get-SidraComposeImages)
	if ($refs.Count -eq 0) {
		Stop-Sidra "docker compose config --images returned nothing in $TargetDir, so the running version cannot be recorded. The stack files there declare no service with an image." $SidraExitPrerequisite
	}
	$Record = New-SidraRecord $BackupRoot
	Write-SidraTextFile (Join-Path $Record $SidraTagFile) @((Get-SidraEnvValue $EnvPath 'SIDRA_IMAGE_TAG'))
	$lines = @()
	foreach ($reference in $refs) {
		$id = Get-SidraRunningImageId $running $reference
		if ($id.Length -eq 0) {
			$id = '-'
		}
		$lines += "$reference $id"
	}
	Write-SidraTextFile (Join-Path $Record $SidraImagesFile) $lines
	Write-SidraLine "Recorded $($lines.Count) image references in $Record."
	return $Record
}

# .env and the stack files go into the record because nothing else regenerates them. .env holds
# every secret the instance was built with, so the record directory is closed to the current
# account alone, and the record belongs wherever the operator already keeps secrets.
function Save-SidraCurrentFiles([string]$Record, [string]$TargetDir, [string]$EnvPath) {
	$envCopy = Join-Path $Record '.env'
	Copy-Item -LiteralPath $EnvPath -Destination $envCopy -Force
	Set-SidraPrivateFile $envCopy
	foreach ($name in $SidraStackFiles) {
		$source = Join-Path $TargetDir (Get-SidraPlacedName $name)
		$length = Get-SidraFileLength $source
		if ($length -gt 0) {
			Copy-Item -LiteralPath $source -Destination (Join-Path $Record $name) -Force
		} elseif (Test-Path -LiteralPath $source) {
			Stop-Sidra "$source is empty, so the record would hold a file a rollback could not use. Put the file back before upgrading." $SidraExitBackup
		}
	}
}

function Test-SidraPostgresRunning {
	$result = Invoke-SidraCapture @('compose', 'ps', '-q', 'postgres')
	if ($result.Code -ne 0 -or $result.Text.Length -eq 0) {
		return $false
	}
	$id = $result.Text.Split("`n")[0].Trim()
	if ($id.Length -eq 0) {
		return $false
	}
	$state = Invoke-SidraCapture @('inspect', '--format', '{{.State.Status}}', $id)
	return ($state.Code -eq 0 -and $state.Text -eq 'running')
}

function Test-SidraDumpHeader([string]$Path) {
	$stream = [System.IO.File]::OpenRead($Path)
	try {
		$buffer = New-Object byte[] 5
		if ($stream.Read($buffer, 0, 5) -ne 5) {
			return $false
		}
		return ([System.Text.Encoding]::ASCII.GetString($buffer) -eq 'PGDMP')
	} finally {
		$stream.Dispose()
	}
}

# Step 2 of an upgrade, and the part that gates the rest.
#
# api, worker, users-shard and messages-shard apply schema changes while they start, and starting
# an older image does not undo them. The dump taken before the pull is the only way back across a
# schema change.
#
# By hand:
#   docker compose exec -T postgres sh -c 'pg_dump -U $POSTGRES_USER -d $POSTGRES_DB --format=custom -f /tmp/sidra.dump'
#   docker compose cp postgres:/tmp/sidra.dump backups\sidra.dump
#   docker compose exec -T postgres rm /tmp/sidra.dump
#
# The postgres container's POSTGRES_USER and POSTGRES_DB follow SIDRA_POSTGRES_USERNAME and
# SIDRA_POSTGRES_DATABASE, so the command needs no names. Keep -T.
# Without it Docker attaches a terminal to the command and the dump arrives corrupted, which is
# why the first five bytes are checked against the custom-format magic rather than only the size.
#
# The dump runs against the live stack. pg_dump reads inside one transaction, so it sees a
# consistent database without stopping anything. The volume copy below has no equivalent and is
# why the stack stops there and not here.
#
# The volume copy measures its volume and refuses when the disk is short. This step does not,
# because the size of a custom-format dump is not knowable before pg_dump writes it. Point
# -BackupDir at a drive with room for the database.
# The bundled data stores are services in the stack file. An operator who points the stack at a
# database or an object store outside it takes those services out, and the two backup steps that
# reach into them then have nothing to reach. That is a supported shape rather than a fault, so
# each step says what it skipped and the upgrade goes on. Backing up a store outside the stack
# belongs to whoever runs it.
$script:SidraStackServices = $null

function Test-SidraStackDefinesService([string]$Name, [string]$TargetDir) {
	if ($null -eq $script:SidraStackServices) {
		if ((Invoke-SidraComposeQuery '--services') -ne 0) {
			Stop-Sidra "docker compose config --services failed in $TargetDir, so the services this stack defines cannot be read. Compose printed:`n$(Get-SidraComposeError '  ')" $SidraExitUnhealthy
		}
		$script:SidraStackServices = @(Get-SidraComposeServices)
	}
	return $script:SidraStackServices -contains $Name
}

# The bundled postgres container takes POSTGRES_USER and POSTGRES_DB from SIDRA_POSTGRES_USERNAME
# and SIDRA_POSTGRES_DATABASE, and the image applies them only to an empty data directory. When
# those names point the apps at a database outside the stack, the bundled directory still holds the
# role and database it was first started with, so a dump that reads the container env asks for a
# role that is not there. The bundled service is idle in that shape and the dump skips it.
function Test-SidraPostgresExternal([string]$TargetDir) {
	$envPath = Join-Path $TargetDir '.env'
	$pgHost = Get-SidraComposeValue $envPath 'SIDRA_POSTGRES_HOST'
	if ($pgHost.Length -gt 0 -and $pgHost -ne 'postgres') {
		return $true
	}
	$url = Get-SidraComposeValue $envPath 'SIDRA_POSTGRES_URL'
	if ($url.Length -eq 0) {
		return $false
	}
	$urlHost = $url
	$scheme = $urlHost.IndexOf('://')
	if ($scheme -ge 0) {
		$urlHost = $urlHost.Substring($scheme + 3)
	}
	$urlHost = ($urlHost -split '[/?]', 2)[0]
	$at = $urlHost.LastIndexOf('@')
	if ($at -ge 0) {
		$urlHost = $urlHost.Substring($at + 1)
	}
	$urlHost = ($urlHost -split ':', 2)[0]
	return $urlHost -ne 'postgres'
}

function Backup-SidraDatabase([string]$Record, [string]$TargetDir) {
	if (-not (Test-SidraStackDefinesService 'postgres' $TargetDir)) {
		Write-SidraLine 'Skipping the database dump. This stack defines no postgres service, so its database runs outside the stack and only the operator of that database can dump it.'
		return
	}
	if (Test-SidraPostgresExternal $TargetDir) {
		Write-SidraLine 'Skipping the database dump. SIDRA_POSTGRES_HOST or SIDRA_POSTGRES_URL points the stack at a database outside it, so the bundled postgres service is idle and only the operator of that database can dump it.'
		return
	}
	if (-not (Test-SidraPostgresRunning)) {
		Write-SidraLine 'Postgres is not running. Starting it for the dump.'
		if ((Invoke-SidraDocker @('compose', 'up', '-d', '--wait', 'postgres')) -ne 0) {
			Stop-Sidra 'Postgres does not start, so no dump can be taken.' $SidraExitBackup
		}
	}
	$dump = Join-Path $Record $SidraDumpFile
	Write-SidraLine 'Dumping the database.'
	$code = Invoke-SidraDockerToFile @('compose', 'exec', '-T', 'postgres', 'sh', '-c', '"exec pg_dump -U $POSTGRES_USER -d $POSTGRES_DB --format=custom"') $dump $TargetDir
	if ($code -ne 0) {
		Remove-SidraTemporary $dump
		Stop-Sidra 'pg_dump failed. The instance is untouched.' $SidraExitBackup
	}
	if (-not (Test-SidraDumpHeader $dump)) {
		Remove-SidraTemporary $dump
		Stop-Sidra 'The dump does not begin with the custom-format header. The instance is untouched.' $SidraExitBackup
	}
	Write-SidraLine "Dumped the database to $dump."
}

$script:SidraVolumeError = ''

function Get-SidraVolumeError([string]$Indent) {
	if ([string]::IsNullOrWhiteSpace($script:SidraVolumeError)) {
		return "${Indent}nothing"
	}
	return (($script:SidraVolumeError -split "`n") | ForEach-Object {"$Indent$_"}) -join "`n"
}

function Get-SidraVolumeSizeKb([string]$Volume) {
	$result = Invoke-SidraCapture @('run', '--rm', '-v', "${Volume}:/data:ro", $SidraHelperImage, 'du', '-sk', '/data')
	$script:SidraVolumeError = $result.Error
	if ($result.Code -ne 0) {
		return -1
	}
	$first = $result.Text.Split("`n")[0].Trim()
	if ($first -match '^(\d+)') {
		return [long]$Matches[1]
	}
	return -1
}

function Get-SidraFreeKb([string]$Path) {
	$root = [System.IO.Path]::GetPathRoot([System.IO.Path]::GetFullPath($Path))
	$drive = New-Object System.IO.DriveInfo($root)
	return [long]($drive.AvailableFreeSpace / 1024)
}

function Start-SidraStopped([string[]]$Ids) {
	if ($Ids.Count -eq 0) {
		return 0
	}
	$result = Invoke-SidraCapture (@('start') + $Ids)
	if ($result.Code -ne 0 -and $result.Error.Length -gt 0) {
		Write-SidraProblem $result.Error
	}
	return $result.Code
}

# Step 2 continued: the volume copy.
#
# A live copy can catch a file mid-write, so the stack stops for it. The stack comes back up on
# the images it was already running before anything else happens, so a failure here leaves a
# working instance rather than a stopped one.
#
# By hand:
#   docker compose ps -q > running
#   docker compose stop
#   docker run --rm -v sidra_seaweedfs-data:/data -v "${PWD}\backups:/backup" alpine tar czf /backup/seaweedfs-data.tgz -C /data .
#   docker start (Get-Content running)
function Copy-SidraVolumes([string]$Record, [string]$Project, [string]$TargetDir) {
	if (-not (Test-SidraStackDefinesService 'seaweedfs' $TargetDir)) {
		Write-SidraLine 'Skipping the uploads copy. This stack defines no seaweedfs service, so its objects are outside the stack and only the operator of that store can copy them.'
		return
	}
	$present = @()
	foreach ($volume in $SidraBackupVolumes) {
		$full = "${Project}_$volume"
		$inspect = Invoke-SidraCapture @('volume', 'inspect', $full)
		if ($inspect.Code -ne 0) {
			Stop-Sidra "The volume $full does not exist, so the uploads cannot be copied. The stack declares that volume, so this is a project name other than $Project or a volume that was removed. Pass -NoVolumeBackup to take the database dump alone when the uploads of this instance live somewhere this script cannot reach." $SidraExitBackup
		}
		$size = Get-SidraVolumeSizeKb $full
		if ($size -lt 0) {
			Stop-Sidra "Cannot measure the volume $full, so the uploads copy cannot be sized. Pass -NoVolumeBackup to take the database dump alone. Docker printed:`n$(Get-SidraVolumeError '  ')" $SidraExitBackup
		}
		$free = Get-SidraFreeKb $Record
		$need = [long]($size * $SidraVolumeHeadroomPercent / 100)
		if ($free -lt $need) {
			Stop-Sidra "$full holds $([long]($size / 1024)) MB and $Record has $([long]($free / 1024)) MB free. Point -BackupDir at a drive with room, or pass -NoVolumeBackup to take the database dump alone." $SidraExitBackup
		}
		$present += $volume
	}
	if ($present.Count -eq 0) {
		return
	}
	$tarFlags = 'czf'
	$tarExtension = 'tgz'
	if ($NoVolumeCompression) {
		$tarFlags = 'cf'
		$tarExtension = 'tar'
	}
	Write-SidraLine 'Stopping the stack for a consistent copy of the uploads.'
	$running = Invoke-SidraCapture @('compose', 'ps', '-q')
	if ($running.Code -ne 0) {
		Stop-Sidra "docker compose ps failed, so the containers to start again after the copy cannot be read. Compose printed:`n$(Get-SidraIndented $running.Error '  ')" $SidraExitBackup
	}
	$stopped = @($running.Text.Split("`n") | ForEach-Object {$_.Trim()} | Where-Object {$_.Length -gt 0})
	if ((Invoke-SidraDocker @('compose', 'stop')) -ne 0) {
		Stop-Sidra 'docker compose stop failed.' $SidraExitBackup
	}
	foreach ($volume in $present) {
		$full = "${Project}_$volume"
		Write-SidraLine "Copying $full."
		$code = Invoke-SidraDocker @('run', '--rm', '-v', "${full}:/data:ro", '-v', "${Record}:/backup", $SidraHelperImage, 'tar', $tarFlags, "/backup/$volume.$tarExtension", '-C', '/data', '.')
		if ($code -ne 0) {
			[void](Start-SidraStopped $stopped)
			Stop-Sidra "Copying $full failed. The stack is started again on the images it was running." $SidraExitBackup
		}
	}
	Write-SidraLine 'Starting the stack again before the upgrade continues.'
	if ((Start-SidraStopped $stopped) -ne 0) {
		Stop-Sidra 'docker start failed after the copy. Read docker compose logs.' $SidraExitBackup
	}
}

function Backup-SidraInstance([string]$Record, [string]$TargetDir, [string]$Project) {
	if ($SkipBackupAcceptDataLoss) {
		Write-SidraLine 'Skipping the backup. -SkipBackupAcceptDataLoss was given, so a schema change has no way back.'
		return
	}
	Backup-SidraDatabase $Record $TargetDir
	if ($NoVolumeBackup) {
		Write-SidraLine 'Skipping the uploads copy. -NoVolumeBackup was given.'
		return
	}
	Copy-SidraVolumes $Record $Project $TargetDir
}

# A newer Postgres major does not read the data directory an older major wrote, so moving between
# majors means dumping, removing the volume that holds the database, and restoring into an empty
# directory. Removing that volume is the one destructive act in the whole procedure, and it is not
# something a script should do on an operator's behalf while they read scrolling output.
#
# The refreshed file is still staged when this runs, so a refusal here leaves the instance exactly
# as it was.
function Assert-SidraPostgresMajor([string]$TargetDir, [string]$StagingDir) {
	$envPath = Join-Path $TargetDir '.env'
	$old = Get-SidraPostgresMajor (Join-Path $TargetDir $script:SidraComposeBase) $envPath
	$new = Get-SidraPostgresMajor (Join-Path $StagingDir 'docker-compose.yml') $envPath
	if ($old.Length -eq 0 -or $new.Length -eq 0 -or $old -eq $new) {
		return
	}
	Stop-Sidra "The refreshed docker-compose.yml pins postgres:$new and this instance runs postgres:$old. A major version change goes through a dump, an empty data directory and a restore, which this script does not do because it destroys the volume holding the database. Nothing was changed. The procedure is at https://onsidra.com/operator/upgrading/" $SidraExitRefused
}

# Puts one line of .env back, and proves it touched nothing else.
#
# SIDRA_IMAGE_TAG is the only key this function writes. Every other line, which is every
# secret, is compared before the new file replaces the old one, so a rewrite that lost or changed
# a secret cannot land.
function Set-SidraImageTag([string]$EnvPath, [string]$Tag) {
	$before = Get-SidraEnvLines $EnvPath
	$found = $false
	$after = @()
	foreach ($line in $before) {
		if ($line.StartsWith('SIDRA_IMAGE_TAG=')) {
			$after += "SIDRA_IMAGE_TAG=$Tag"
			$found = $true
		} else {
			$after += $line
		}
	}
	if (-not $found) {
		Stop-Sidra "$EnvPath declares no SIDRA_IMAGE_TAG, so the tag cannot be put back. Set it by hand." $SidraExitRefused
	}
	$keptBefore = @($before | Where-Object {-not $_.StartsWith('SIDRA_IMAGE_TAG=')})
	$keptAfter = @($after | Where-Object {-not $_.StartsWith('SIDRA_IMAGE_TAG=')})
	if ($keptBefore.Count -eq 0 -or ($keptBefore -join "`n") -ne ($keptAfter -join "`n")) {
		Stop-Sidra 'Rewriting SIDRA_IMAGE_TAG would have changed another line in .env. Nothing was written.' $SidraExitRefused
	}
	Write-SidraEnvFile $EnvPath $after
	Write-SidraLine "SIDRA_IMAGE_TAG in .env is $Tag."
}

function Show-SidraUpdatePlan([string]$TargetDir, [string]$EnvPath, [string]$BackupRoot) {
	Write-SidraLine 'Plan: upgrade'
	Write-SidraLine "  Directory:  $TargetDir"
	Write-SidraLine "  Ref:        $Ref"
	Write-SidraLine "  Image tag:  $(Get-SidraEnvValue $EnvPath 'SIDRA_IMAGE_TAG') from .env"
	Write-SidraLine "  Backup dir: $BackupRoot"
	$missing = Get-SidraMissingRequiredSecrets $EnvPath
	if ($missing.Count -gt 0) {
		Write-SidraLine '  Writes .env: the run mints these before it reads anything, because the refreshed stack requires them'
		foreach ($name in $missing) {
			Write-SidraLine "              $name"
		}
	}
	$running = Get-SidraRunningImageIds
	if ((Invoke-SidraComposeQuery '--images') -ne 0) {
		Write-SidraLine '  Refusal:    docker compose config --images fails here, and step 1 of the upgrade reads that list'
		Write-SidraLine '  Compose said:'
		Write-SidraLine (Get-SidraComposeError '    ')
		if ($missing.Count -gt 0) {
			Write-SidraLine '  Outcome:    the run writes the keys above first, which may be what Compose is missing, so this refusal may not stand'
		} else {
			Write-SidraLine '  Outcome:    the run stops on step 1 and changes nothing'
		}
		Write-SidraPlanFooter $missing
		return
	}
	Write-SidraLine '  Running now:'
	foreach ($reference in Get-SidraComposeImages) {
		$id = Get-SidraRunningImageId $running $reference
		if ($id.Length -eq 0) {
			$id = 'no container runs this image'
		}
		Write-SidraLine "    $reference $id"
	}
	if ($SkipBackupAcceptDataLoss) {
		Write-SidraLine '  Backup:     none, and a schema change would have no way back'
	} elseif ($NoVolumeBackup) {
		Write-SidraLine '  Backup:     the database dump, .env, and the stack files'
	} else {
		if ($NoVolumeCompression) {
			Write-SidraLine '  Backup:     the database dump, the uploads volume uncompressed, .env, and the stack files'
		} else {
			Write-SidraLine '  Backup:     the database dump, the uploads volume, .env, and the stack files'
		}
		Write-SidraLine '  Downtime:   the stack stops for the uploads copy, then again for the recreate'
	}
	# The dry run downloads into a temporary directory so it can name the files that actually
	# change, the services that actually restart, and a Postgres major that would stop the run. It
	# removes that directory before it returns and touches nothing in the working directory.
	$staging = New-SidraStagingDirectory ([System.IO.Path]::GetTempPath())
	try {
		Get-SidraStackFiles $staging $Ref
		Write-SidraLine '  File changes:'
		$changed = 0
		foreach ($name in $SidraStackFiles) {
			$placed = Get-SidraPlacedName $name
			$current = Join-Path $TargetDir $placed
			if (-not (Test-Path -LiteralPath $current)) {
				Write-SidraLine "    $placed is new"
				$changed++
			} elseif (Test-SidraSameFile $current (Join-Path $staging $name)) {
				Write-SidraLine "    $placed is unchanged"
			} else {
				Write-SidraLine "    $placed changes"
				$changed++
			}
		}
		if ($changed -eq 0) {
			Write-SidraLine "  Note:       ref $Ref moves no stack file"
		}
		$old = Get-SidraPostgresMajor (Join-Path $TargetDir $script:SidraComposeBase) $EnvPath
		$new = Get-SidraPostgresMajor (Join-Path $staging 'docker-compose.yml') $EnvPath
		if ($old.Length -gt 0 -and $new.Length -gt 0 -and $old -ne $new) {
			Write-SidraLine "  Refusal:    postgres moves from $old to $new, which this script does not do"
			Write-SidraLine '  Outcome:    the run stops at that refusal and changes nothing'
			Write-SidraPlanFooter $missing
			return
		}
		foreach ($entry in Get-SidraChangedMounts $TargetDir $staging) {
			Write-SidraLine "  Restart:    $($entry.Service), because $($entry.Name) changes and a mounted file survives up -d"
		}
	} finally {
		Remove-SidraStagingDirectory $staging
	}
	Write-SidraLine '  Commands:   docker compose pull, docker compose up -d'
	Write-SidraPlanFooter $missing
	Write-SidraLine 'Drop -DryRun to run this.'
}

function Show-SidraRollbackPlan([string]$TargetDir, [string]$EnvPath, [string]$BackupRoot) {
	$record = Get-SidraNewestRecord $BackupRoot
	if ($record.Length -eq 0) {
		Stop-Sidra "No record in $BackupRoot. A rollback needs an upgrade that recorded what was running." $SidraExitPrerequisite
	}
	$recordedTag = Get-SidraRecordTag $record
	$currentTag = Get-SidraEnvValue $EnvPath 'SIDRA_IMAGE_TAG'
	Write-SidraLine 'Plan: rollback'
	Write-SidraLine "  Directory:  $TargetDir"
	Write-SidraLine "  Record:     $record"
	if ($recordedTag -eq $currentTag) {
		Write-SidraLine "  Image tag:  stays $currentTag, so the recorded image IDs move back onto it"
	} else {
		Write-SidraLine "  Image tag:  $currentTag becomes $recordedTag in .env"
	}
	Write-SidraLine '  Images:'
	foreach ($line in Get-Content -LiteralPath (Join-Path $record $SidraImagesFile)) {
		$parts = $line.Trim().Split(' ')
		if ($parts.Count -lt 2) {
			continue
		}
		if ($parts[1] -eq '-') {
			Write-SidraLine "    $($parts[0]) was not recorded with an ID"
		} elseif ((Get-SidraImageId $parts[1]).Length -gt 0) {
			Write-SidraLine "    $($parts[0]) back to $($parts[1])"
		} else {
			Write-SidraLine "    $($parts[0]) is gone from this host, so $($parts[1]) cannot come back"
		}
	}
	Write-SidraLine "  Files:      restored from $record"
	Write-SidraLine '  Database:   stays where the new release left it'
	Write-SidraLine 'Nothing is written. Drop -DryRun to run this.'
}

# The full upgrade, in the order that leaves a working instance behind at every point it can fail.
function Invoke-SidraUpgrade([string]$TargetDir, [string]$EnvPath, [string]$BackupRoot, [string]$Project) {
	Add-SidraRequiredSecrets $EnvPath
	$record = Save-SidraVersionRecord $BackupRoot $EnvPath $TargetDir
	Save-SidraCurrentFiles $record $TargetDir $EnvPath
	Backup-SidraInstance $record $TargetDir $Project

	$staging = New-SidraStagingDirectory $TargetDir
	$changedMounts = @()
	try {
		Get-SidraStackFiles $staging $Ref
		Assert-SidraPostgresMajor $TargetDir $staging
		$changedMounts = Get-SidraChangedMounts $TargetDir $staging
		Move-SidraStackFiles $staging $TargetDir
	} finally {
		Remove-SidraStagingDirectory $staging
	}
	Write-SidraLine "Stack files in $TargetDir are at ref $Ref."

	# The pull runs while the old containers still serve, so the long part of an upgrade costs no
	# downtime.
	#
	# By hand:
	#   docker compose pull
	Write-SidraLine 'Pulling images.'
	if ((Invoke-SidraDocker @('compose', 'pull')) -ne 0) {
		Stop-Sidra 'docker compose pull failed. The stack files are refreshed and the instance still runs the old images.' $SidraExitDownload
	}
	# Recreates the containers whose image or configuration changed and leaves the rest running.
	#
	# By hand:
	#   docker compose up -d --remove-orphans
	#
	# Behind your own reverse proxy every command names the overlay, which COMPOSE_FILE in .env
	# does once. An invocation without it recreates the edge from the base file, which binds 80 and
	# 443 and requests its own certificate.
	#
	# api, worker, users-shard and messages-shard each apply the database schema while they start,
	# so the upgrade is not finished until all four are back up. All four take the same Postgres
	# advisory lock around that work, so several of them starting at once is safe.
	#
	# app-proxy waits for api to report healthy and the edge waits for the Gateway, so the hostname
	# returns errors for a minute or two after this call. The api healthcheck allows 90 seconds
	# before it counts a failure.
	Write-SidraLine 'Recreating the stack.'
	if ((Invoke-SidraDocker @('compose', 'up', '-d', '--remove-orphans')) -ne 0) {
		Stop-Sidra 'docker compose up -d failed. Read docker compose logs.' $SidraExitUnhealthy
	}
	Restart-SidraMounts $changedMounts $TargetDir
	Wait-SidraStack 'Waiting for every service to report ready.'
	$originValue = Get-SidraPublicOrigin $EnvPath
	if ($originValue.Length -gt 0) {
		Test-SidraPublicHealth $originValue
	}
	Write-SidraLine "Instance upgraded in $TargetDir."
	Write-SidraLine "The record of what it ran before is in $record."
	Write-SidraLine "Go back with install.ps1 -Rollback -Dir $TargetDir."
	exit 0
}

# A rollback moves the images and the stack files back. The database stays where the new release
# left it, because api, worker, users-shard and messages-shard apply schema work in place while
# they start and an older image does not undo it. Across a release that changed the schema, the
# dump in the record is the only way back, and putting it back is a separate decision an operator
# makes.
#
# Two shapes, depending on what the upgrade moved:
#
#   A pinned tag moved, so the old images still have their own tag. The tag goes back into .env
#   and Compose finds them.
#
#     By hand: set SIDRA_IMAGE_TAG back, then docker compose up -d
#
#   A moving tag such as v1 stayed put and the images under it changed. The recorded image IDs are
#   still on the host until a prune removes them, so the old ID goes back onto the tag it had.
#
#     By hand: docker image tag <recorded id> ghcr.io/onsidra/sidra-api:v1
#
# Neither shape pulls. A pull is what moved the instance forward in the first place, and running
# one here would undo the rollback in the same breath.
function Invoke-SidraRollback([string]$TargetDir, [string]$EnvPath, [string]$BackupRoot) {
	$record = Get-SidraNewestRecord $BackupRoot
	if ($record.Length -eq 0) {
		Stop-Sidra "No record in $BackupRoot. A rollback needs an upgrade that recorded what was running." $SidraExitPrerequisite
	}
	$imagesPath = Join-Path $record $SidraImagesFile
	if (-not (Test-Path -LiteralPath $imagesPath)) {
		Stop-Sidra "$record records no images." $SidraExitPrerequisite
	}
	Write-SidraLine "Rolling back to $record."

	$recordedTag = Get-SidraRecordTag $record
	$currentTag = Get-SidraEnvValue $EnvPath 'SIDRA_IMAGE_TAG'
	$moved = $false
	if ($recordedTag.Length -gt 0 -and $recordedTag -ne $currentTag) {
		if ($recordedTag -match '[\s/]') {
			Stop-Sidra "The recorded image tag $recordedTag is not an image tag." $SidraExitRefused
		}
		Set-SidraImageTag $EnvPath $recordedTag
		$moved = $true
	} else {
		foreach ($line in Get-Content -LiteralPath $imagesPath) {
			$parts = $line.Trim().Split(' ')
			if ($parts.Count -lt 2 -or $parts[1] -eq '-') {
				continue
			}
			if ((Get-SidraImageId $parts[1]).Length -eq 0) {
				Write-SidraLine "$($parts[0]) is gone from this host, so it keeps the image it has now."
				continue
			}
			if ((Invoke-SidraDocker @('image', 'tag', $parts[1], $parts[0])) -ne 0) {
				Stop-Sidra "Cannot put $($parts[1]) back on $($parts[0])." $SidraExitRefused
			}
			$moved = $true
		}
	}
	if (-not $moved) {
		Stop-Sidra "Nothing in $record can be put back. The recorded tag is the one in .env and every recorded image has been removed from this host, which a docker image prune does." $SidraExitPrerequisite
	}

	foreach ($name in $SidraStackFiles) {
		$source = Join-Path $record $name
		$length = Get-SidraFileLength $source
		if ($length -gt 0) {
			Copy-Item -LiteralPath $source -Destination (Join-Path $TargetDir (Get-SidraPlacedName $name)) -Force
		} elseif (Test-Path -LiteralPath $source) {
			Stop-Sidra "$source is empty, so restoring it would replace a working file with nothing. Nothing was restored. Take the file from another record or from the ref the record names." $SidraExitRefused
		}
	}
	Write-SidraLine "Stack files in $TargetDir are the ones the record holds."

	Write-SidraLine 'Recreating the stack.'
	if ((Invoke-SidraDocker @('compose', 'up', '-d', '--remove-orphans')) -ne 0) {
		Stop-Sidra 'docker compose up -d failed. Read docker compose logs.' $SidraExitUnhealthy
	}
	# The mounted file came back from the record, so its service restarts. Comparing it first
	# would save one restart and cost the reader a reason.
	Restart-SidraMounts $SidraMountedFiles $TargetDir
	Wait-SidraStack 'Waiting for every service to report ready.'
	$originValue = Get-SidraPublicOrigin $EnvPath
	if ($originValue.Length -gt 0) {
		Test-SidraPublicHealth $originValue
	}
	Write-SidraLine "Instance rolled back in $TargetDir."
	$dumpPath = Join-Path $record $SidraDumpFile
	if ((Test-Path -LiteralPath $dumpPath) -and ((Get-Item -LiteralPath $dumpPath).Length -gt 0)) {
		Write-SidraLine "The database did not move. Restore it from $dumpPath only when the release you left changed the schema."
	} else {
		Write-SidraLine 'The database did not move. That record holds no dump, because the upgrade ran with -SkipBackupAcceptDataLoss, so a release that changed the schema has no way back.'
	}
	exit 0
}

function Assert-SidraInstance([string]$TargetDir, [string]$EnvPath) {
	if (-not (Test-Path -LiteralPath $EnvPath)) {
		Stop-Sidra "No .env in $TargetDir. That directory holds no instance. Run install.ps1 with neither -Update nor -Rollback to set one up." $SidraExitPrerequisite
	}
	Resolve-SidraComposeBase $TargetDir $EnvPath
	$compose = Join-Path $TargetDir $script:SidraComposeBase
	if (-not (Test-Path -LiteralPath $compose)) {
		if ($script:SidraComposeBaseFrom.Length -gt 0) {
			Stop-Sidra "$($script:SidraComposeBaseFrom) names $($script:SidraComposeBase) first, and $compose is not there. Put that file back, or name the file the instance runs on first in COMPOSE_FILE." $SidraExitPrerequisite
		}
		Stop-Sidra "No compose file in $TargetDir. Compose looks for compose.yaml, compose.yml, docker-compose.yml and docker-compose.yaml there, and that directory holds none of them, so it does not hold an instance." $SidraExitPrerequisite
	}
	if ((Get-SidraFileLength $compose) -eq 0) {
		Stop-Sidra "$compose is empty. A redirect that captured a failed download leaves that, and Compose refuses an empty compose file. Put the file back from a backup or from the record of the last upgrade, then run this again." $SidraExitPrerequisite
	}
	if ($script:SidraComposeBase -ne 'docker-compose.yml') {
		Write-SidraLine "Compose loads $($script:SidraComposeBase) in $TargetDir, so the stack's docker-compose.yml is written to that name."
	}
}

# Compose reads COMPOSE_FILE from .env and loads every file it names before it answers anything, so
# one file the directory does not hold fails every docker compose command run in it. What Compose
# prints for that is a single stat line that names neither COMPOSE_FILE nor .env.
#
# Two of the files this script downloads sit in .env.example as a COMPOSE_FILE line to uncomment,
# so an instance set up before this script existed can hold the line and not the file. An upgrade
# reads the running images before it refreshes the stack files, so such an instance stops on the
# first step and no re-run gets any further.
#
# The line stays. Without the file it names the edge container binds 80 and 443 and requests its
# own certificate.
#
# By hand:
#   Select-String COMPOSE_FILE .env
# A value as Compose reads it: no surrounding quotes and no trailing blanks.
# Get-SidraEnvLines already drops a carriage return. Reading it any other way
# invents a filename the operator cannot see and refuses a run that would have
# worked.
function Get-SidraEnvScalar([string]$EnvPath, [string]$Name) {
	$raw = (Get-SidraEnvValue $EnvPath $Name).TrimEnd()
	if ($raw.Length -ge 2) {
		if (($raw[0] -eq '"' -and $raw[-1] -eq '"') -or ($raw[0] -eq "'" -and $raw[-1] -eq "'")) {
			return $raw.Substring(1, $raw.Length - 2)
		}
	}
	return $raw
}

function Get-SidraComposeValue([string]$EnvPath, [string]$Name) {
	$value = [string][Environment]::GetEnvironmentVariable($Name)
	if ($value.Length -eq 0 -and (Test-Path -LiteralPath $EnvPath)) {
		$value = Get-SidraEnvScalar $EnvPath $Name
	}
	return $value
}

function Get-SidraComposeSetting([string]$EnvPath) {
	$value = ''
	$source = 'the environment'
	if ($null -ne $env:COMPOSE_FILE) {
		$value = [string]$env:COMPOSE_FILE
	}
	if ($value.Length -eq 0) {
		$value = Get-SidraEnvScalar $EnvPath 'COMPOSE_FILE'
		$source = $EnvPath
	}
	$separator = ''
	if ($null -ne $env:COMPOSE_PATH_SEPARATOR) {
		$separator = [string]$env:COMPOSE_PATH_SEPARATOR
	}
	if ($separator.Length -eq 0) {
		$separator = Get-SidraEnvScalar $EnvPath 'COMPOSE_PATH_SEPARATOR'
	}
	if ($separator.Length -eq 0) {
		$separator = [System.IO.Path]::PathSeparator
	}
	return [pscustomobject]@{Value = $value; Source = $source; Separator = $separator}
}

function Resolve-SidraComposeBase([string]$TargetDir, [string]$EnvPath) {
	$setting = Get-SidraComposeSetting $EnvPath
	$script:SidraComposeBaseFrom = ''
	foreach ($name in $setting.Value.Split([string[]]$setting.Separator, [System.StringSplitOptions]::None)) {
		if ($name.Length -eq 0) {
			continue
		}
		$base = $name
		foreach ($prefix in @('./', '.\')) {
			if ($base.StartsWith($prefix, [System.StringComparison]::Ordinal)) {
				$base = $base.Substring($prefix.Length)
			}
		}
		foreach ($root in @("$TargetDir/", "$TargetDir\")) {
			if ($base.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) {
				$base = $base.Substring($root.Length)
			}
		}
		$script:SidraComposeBaseFrom = "COMPOSE_FILE from $($setting.Source)"
		if ($base.Contains('/') -or $base.Contains('\')) {
			Stop-Sidra "$($script:SidraComposeBaseFrom) names $name first, and that file is not directly in $TargetDir. This script refreshes only the files in the directory it acts on, so the upgrade would leave the file Compose loads on the old stack. Move it into $TargetDir and name it there, or upgrade by hand." $SidraExitPrerequisite
		}
		$script:SidraComposeBase = $base
		return
	}
	$found = Get-SidraComposeNameIn $TargetDir
	if ($found.Length -gt 0) {
		$script:SidraComposeBase = $found
	} else {
		$script:SidraComposeBase = 'docker-compose.yml'
	}
}

function Get-SidraOverlayAbsence([string]$Name) {
	if ($Name -eq 'external-object-store.compose.yml') {
		return 'Without it the bundled seaweedfs starts again and api, worker and media-proxy wait for it.'
	}
	return "Without $Name the edge container binds 80 and 443 and requests its own certificate."
}

function Assert-SidraComposeFiles([string]$TargetDir, [string]$EnvPath) {
	$setting = Get-SidraComposeSetting $EnvPath
	$value = $setting.Value
	$source = $setting.Source
	$separator = $setting.Separator
	if ($value.Length -eq 0) {
		return
	}
	foreach ($name in $value.Split([string[]]$separator, [System.StringSplitOptions]::None)) {
		if ($name.Length -eq 0) {
			continue
		}
		$path = $name
		if (-not [System.IO.Path]::IsPathRooted($path)) {
			$path = Join-Path $TargetDir $name
		}
		if (Test-Path -LiteralPath $path) {
			continue
		}
		if ($SidraStackFiles -contains $name) {
			Stop-Sidra "COMPOSE_FILE from $source names $name and $path is not there, so every docker compose command in $TargetDir fails and this run stops before it changes anything. This script downloads $name, and an instance set up before it existed does not hold that file yet. Put it in place and run this again:`n  Invoke-WebRequest -Uri $SidraRawBase/$Ref/$SidraStackPath/$name -OutFile $path -UseBasicParsing`nLeave the COMPOSE_FILE line as it is. $(Get-SidraOverlayAbsence $name)" $SidraExitPrerequisite
		}
		Stop-Sidra "COMPOSE_FILE from $source names $name and $path is not there, so every docker compose command in $TargetDir fails. This script does not download $name. Put that file back, or take it out of the COMPOSE_FILE line." $SidraExitPrerequisite
	}
}

function Get-SidraSha256([string]$Path) {
	return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Update-SidraInstaller {
	if ($env:SIDRA_INSTALLER_REFRESHED) {
		return
	}
	$self = $PSCommandPath
	if (-not $self) {
		return
	}
	$selfDir = Split-Path -Parent $self
	if ($DryRun) {
		$staging = New-SidraStagingDirectory ([System.IO.Path]::GetTempPath())
	} else {
		$staging = New-SidraStagingDirectory $selfDir
	}
	try {
		$digestPath = Join-Path $staging 'install.ps1.sha256'
		try {
			Invoke-WebRequest -Uri "$SidraInstallerUrl.sha256" -OutFile $digestPath -UseBasicParsing -MaximumRedirection 5 -TimeoutSec 60
		} catch {
			Write-SidraLine "Could not reach $SidraInstallerUrl.sha256, so this run goes on with $self."
			return
		}
		$published = ([System.IO.File]::ReadAllText($digestPath).Trim() -split '\s+')[0].ToLowerInvariant()
		if ($published -notmatch '^[0-9a-f]{64}$') {
			Stop-Sidra "$SidraInstallerUrl.sha256 holds no sha256 digest. Nothing was changed." $SidraExitDownload
		}
		if ((Get-SidraSha256 $self) -eq $published) {
			return
		}
		$fresh = Join-Path $staging 'install.ps1'
		try {
			Invoke-WebRequest -Uri $SidraInstallerUrl -OutFile $fresh -UseBasicParsing -MaximumRedirection 5 -TimeoutSec 120
		} catch {
			Stop-Sidra "Download failed for $SidraInstallerUrl. Nothing was changed." $SidraExitDownload
		}
		if ((Get-SidraSha256 $fresh) -ne $published) {
			Stop-Sidra "$SidraInstallerUrl does not match the digest in $SidraInstallerUrl.sha256. Nothing was changed." $SidraExitDownload
		}
		Write-SidraLine "$self differs from the installer $SidraInstallerUrl serves. The stack files an upgrade downloads can require .env keys that only the current installer writes."
		if ($DryRun) {
			Write-SidraLine 'The run asks to replace it with the current installer before it changes anything. The plan below is the one this copy would follow.'
			return
		}
		if ($NonInteractive -or [Console]::IsInputRedirected) {
			Stop-Sidra "Nothing was changed. Download the current installer and run it:`n  Invoke-WebRequest -Uri $SidraInstallerUrl -OutFile install.ps1 -UseBasicParsing" $SidraExitRefused
		}
		$answer = Read-Host -Prompt "Replace $self with the current installer and run that? [y/N]"
		if ($null -eq $answer -or $answer.Trim() -notmatch '^(y|yes)$') {
			Stop-Sidra "Kept $self. Nothing was changed. Read the current installer at $SidraInstallerUrl and run it once it is in place." $SidraExitRefused
		}
		Move-Item -LiteralPath $fresh -Destination $self -Force
	} finally {
		Remove-SidraStagingDirectory $staging
	}
	Write-SidraLine "Replaced $self. Running it."
	$env:SIDRA_INSTALLER_REFRESHED = '1'
	$global:LASTEXITCODE = 0
	& $self @SidraScriptArguments
	exit $LASTEXITCODE
}

function Invoke-SidraInstall {
	if ($Help) {
		Show-SidraUsage
		exit 0
	}
	if ($Rest.Count -gt 0) {
		Write-SidraProblem "Unknown argument: $($Rest[0])"
		Show-SidraUsage
		exit $SidraExitUsage
	}
	if ($Tls -ne 'bundled' -and $Tls -ne 'proxy') {
		Stop-Sidra "-Tls takes bundled or proxy. Got: $Tls" $SidraExitUsage
	}
	Assert-SidraRef $Ref
	Assert-SidraEdgeBind $EdgeBind
	if ($ImageTag.Length -eq 0) {
		Stop-Sidra '-ImageTag must not be empty.' $SidraExitUsage
	}
	if ($Update -and $Rollback) {
		Stop-Sidra '-Update and -Rollback do not combine.' $SidraExitUsage
	}
	if ($NoStart -and ($Update -or $Rollback)) {
		Stop-Sidra '-NoStart belongs to an install. An upgrade that does not recreate is not an upgrade.' $SidraExitUsage
	}
	if ($SkipBackupAcceptDataLoss -and -not $Update) {
		Stop-Sidra '-SkipBackupAcceptDataLoss belongs to -Update.' $SidraExitUsage
	}
	if ($NoVolumeBackup -and -not $Update) {
		Stop-Sidra '-NoVolumeBackup belongs to -Update.' $SidraExitUsage
	}
	if ($SkipBackupAcceptDataLoss -and $NoVolumeBackup) {
		Stop-Sidra '-SkipBackupAcceptDataLoss already skips the volume copy.' $SidraExitUsage
	}
	if ($NoVolumeCompression -and -not $Update) {
		Stop-Sidra '-NoVolumeCompression belongs to -Update.' $SidraExitUsage
	}
	if ($NoVolumeCompression -and ($SkipBackupAcceptDataLoss -or $NoVolumeBackup)) {
		Stop-Sidra '-NoVolumeCompression changes the volume copy, which this run skips.' $SidraExitUsage
	}

	Invoke-SidraPreflight

	if ($Update) {
		Update-SidraInstaller
	}

	$targetPath = $Dir
	$adoptedCwd = $false
	$fellBack = $false
	if ($targetPath.Length -eq 0) {
		$here = (Get-Location).Path
		$hereEnv = Join-Path $here '.env'
		$hereIsSidra = (Test-Path -LiteralPath $hereEnv) -and (@(Get-SidraEnvLines $hereEnv | Where-Object {$_.StartsWith('SIDRA_')}).Count -gt 0)
		$hereCompose = Get-SidraComposeNameIn $here
		if (($Update -or $Rollback) -and $hereCompose.Length -gt 0 -and (Get-SidraFileLength (Join-Path $here $hereCompose)) -gt 0 -and $hereIsSidra) {
			$targetPath = $here
			$adoptedCwd = $true
		} else {
			$targetPath = Join-Path $HOME 'sidra'
			$fellBack = $Update -or $Rollback
		}
	}
	$targetDir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($targetPath)
	$envPath = Join-Path $targetDir '.env'
	$backupPath = $BackupDir
	if ($backupPath.Length -eq 0) {
		$backupPath = Join-Path $targetDir 'backups'
	}
	$backupRoot = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($backupPath)
	if ($adoptedCwd) {
		Write-SidraLine "Acting on the instance in $targetDir, the working directory. Pass -Dir to name another."
	}
	if ($fellBack) {
		Write-SidraLine "The working directory holds no instance, so this acts on $targetDir. Pass -Dir to name another."
	}

	if ($Update -or $Rollback) {
		Assert-SidraInstance $targetDir $envPath
		if ($Ref.Length -eq 0) {
			$script:Ref = Get-SidraRefForTag (Get-SidraEnvValue $envPath 'SIDRA_IMAGE_TAG')
			Assert-SidraDerivedRef $Ref $envPath
		}
		Assert-SidraComposeFiles $targetDir $envPath
		$project = Get-SidraComposeProject $targetDir
		if ($project.Length -eq 0) {
			Stop-Sidra "$($script:SidraComposeBase) in $targetDir declares no project name, so the volume names cannot be derived." $SidraExitPrerequisite
		}
		Push-Location -LiteralPath $targetDir
		try {
			if ($DryRun) {
				if ($Rollback) {
					Show-SidraRollbackPlan $targetDir $envPath $backupRoot
				} else {
					Show-SidraUpdatePlan $targetDir $envPath $backupRoot
				}
				exit 0
			}
			if ($Rollback) {
				Invoke-SidraRollback $targetDir $envPath $backupRoot
			}
			Invoke-SidraUpgrade $targetDir $envPath $backupRoot $project
		} finally {
			Pop-Location
		}
		return
	}

	$allowPrompt = $true
	if ($NonInteractive) {
		$allowPrompt = $false
	}
	if ($DryRun) {
		$allowPrompt = $false
	}
	if ([Console]::IsInputRedirected) {
		$allowPrompt = $false
	}

	$domainValue = Resolve-SidraValue $Domain 'Hostname the instance answers on' '-Domain' $allowPrompt
	$emailValue = $Email
	Assert-SidraDomain $domainValue
	if ($emailValue.Length -gt 0) {
		Assert-SidraEmail $emailValue
	}

	if ($Ref.Length -eq 0) {
		$script:Ref = Get-SidraRefForTag $ImageTag
		Assert-SidraDerivedRef $Ref $envPath
	}

	if ($DryRun) {
		Write-SidraLine 'Plan:'
		Write-SidraLine "  Directory:  $targetDir"
		Write-SidraLine "  Ref:        $Ref"
		Write-SidraLine "  Image tag:  $ImageTag"
		Write-SidraLine "  TLS mode:   $Tls"
		if ($Tls -eq 'proxy') {
			Write-SidraLine "  Edge bind:  $EdgeBind"
		}
		Write-SidraLine "  Domain:     $domainValue"
		if ($emailValue.Length -gt 0) {
			Write-SidraLine "  Email:      $emailValue"
		} else {
			Write-SidraLine "  Email:      admin@$domainValue, derived by compose"
		}
		Write-SidraLine "  Files:      $($SidraStackFiles -join ', ')"
		Write-SidraLine "  Secrets:    $($SidraSecretKeys.Count) generated into .env"
		Write-SidraLine 'Nothing was written.'
		exit 0
	}

	if (-not (Test-Path -LiteralPath $targetDir)) {
		New-Item -ItemType Directory -Path $targetDir -Force | Out-Null
	}
	if (Test-Path -LiteralPath $envPath) {
		Stop-Sidra "$envPath already exists. Run this script with -Update to upgrade the instance and keep every secret." $SidraExitRefused
	}

	$staging = New-SidraStagingDirectory $targetDir
	try {
		Get-SidraStackFiles $staging $Ref
		Move-SidraStackFiles $staging $targetDir
	} finally {
		Remove-SidraStagingDirectory $staging
	}

	Push-Location -LiteralPath $targetDir
	try {
		$vapid = New-SidraVapidPair
		$lines = @()
		foreach ($entry in $SidraNonSecretKeys) {
			$value = ''
			if ($entry.Kind -eq 'literal') {
				$value = $entry.Value
			} elseif ($entry.Kind -eq 'domain') {
				$value = $domainValue
			} elseif ($entry.Kind -eq 'email') {
				if ($emailValue.Length -eq 0) {
					continue
				}
				$value = $emailValue
			} elseif ($entry.Kind -eq 'image_tag') {
				$value = $ImageTag
			} else {
				Stop-Sidra "Unknown source for $($entry.Name)." $SidraExitUsage
			}
			$lines += "$($entry.Name)=$value"
		}
		if ($Tls -eq 'proxy') {
			$lines += 'COMPOSE_FILE=docker-compose.yml:docker-compose.proxy.yml'
			$lines += "SIDRA_EDGE_BIND=$EdgeBind"
		}
		foreach ($entry in $SidraSecretKeys) {
			$value = ''
			if ($entry.Kind -eq 'hex') {
				$value = ConvertTo-SidraHex (New-SidraRandomBytes 32)
			} elseif ($entry.Kind -eq 'base64') {
				$value = [System.Convert]::ToBase64String((New-SidraRandomBytes 32))
			} elseif ($entry.Kind -eq 'vapid_public') {
				$value = $vapid.Public
			} elseif ($entry.Kind -eq 'vapid_private') {
				$value = $vapid.Private
			} else {
				Stop-Sidra "Unknown generator for $($entry.Name)." $SidraExitSecret
			}
			$lines += "$($entry.Name)=$value"
		}
		Write-SidraEnvFile $envPath $lines
		Write-SidraLine "Wrote $envPath with $($lines.Count) values, readable by the current account only."

		if ($NoStart) {
			Write-SidraLine "Run docker compose up -d in $targetDir to start the instance."
			Write-SidraFirstRun $envPath
			Write-SidraLine "Secrets are in $envPath. Back that file up."
			exit 0
		}

		Write-SidraLine 'Pulling images. The first start pulls eighteen of them, which takes several minutes.'
		if ((Invoke-SidraDocker @('compose', 'pull')) -ne 0) {
			Stop-Sidra 'docker compose pull failed. Nothing was started.' $SidraExitDownload
		}
		if ((Invoke-SidraDocker @('compose', 'up', '-d')) -ne 0) {
			Stop-Sidra 'docker compose up -d failed.' $SidraExitUnhealthy
		}
		Wait-SidraStack 'Waiting for the stack to report healthy.'
		$readyOrigin = Get-SidraPublicOrigin $envPath
		if ($readyOrigin.Length -eq 0) {
			$readyOrigin = "https://$domainValue"
		}
		Test-SidraPublicHealth $readyOrigin
		Write-SidraLine "Instance ready at $readyOrigin"
		Write-SidraFirstRun $envPath
		Write-SidraLine "Secrets are in $envPath. Back that file up."
	} finally {
		Pop-Location
	}
}

try {
	Invoke-SidraInstall
} catch [System.Management.Automation.PipelineStoppedException] {
	Write-SidraProblem 'Interrupted.'
	exit $SidraExitInterrupted
}
