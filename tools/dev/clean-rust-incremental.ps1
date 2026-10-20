[CmdletBinding(SupportsShouldProcess = $true, ConfirmImpact = 'High')]
param(
	[switch]$Apply
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if ($env:OS -ne 'Windows_NT') {
	throw 'This helper uses Windows process and NTFS checks and must run in Windows PowerShell or PowerShell 7 on Windows.'
}

$repositoryRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$incrementalPath = [System.IO.Path]::GetFullPath((Join-Path $repositoryRoot 'target\debug\incremental'))
$expectedPath = [System.IO.Path]::GetFullPath((Join-Path $repositoryRoot 'target\debug\incremental'))
$relativePath = 'target/debug/incremental'

function Get-CleanupConsumerState {
	$activeProcesses = @(
		Get-CimInstance -ClassName Win32_Process | Where-Object {
			$_.Name -in @('cargo.exe', 'cargo-watch.exe', 'rustc.exe')
		}
	)

	$containerIds = @()
	$containerState = 'unknown'
	$composeFilePath = Join-Path $repositoryRoot '.devcontainer\docker-compose.yml'
	$dockerCommand = Get-Command docker -ErrorAction SilentlyContinue
	if ($null -ne $dockerCommand -and (Test-Path -LiteralPath $composeFilePath -PathType Leaf)) {
		$containerIds = @(& $dockerCommand.Source compose -f $composeFilePath ps --status running -q workspace 2>$null)
		if ($LASTEXITCODE -eq 0) {
			$containerState = if ($containerIds.Count -gt 0) { 'running' } else { 'stopped' }
		}
	}

	$blockers = [System.Collections.Generic.List[string]]::new()
	if ($activeProcesses.Count -gt 0) {
		$blockers.Add("Cargo-related host processes are active: $($activeProcesses.Name -join ', ')")
	}
	if ($containerState -eq 'running') {
		$blockers.Add('The local devcontainer workspace is running and shares this target directory.')
	} elseif ($containerState -eq 'unknown') {
		$blockers.Add('The devcontainer state could not be verified; install/run Docker and retry.')
	}

	return [pscustomobject]@{
		ActiveProcessCount = $activeProcesses.Count
		ContainerState = $containerState
		Blockers = @($blockers)
	}
}

if (-not [string]::Equals($incrementalPath, $expectedPath, [System.StringComparison]::OrdinalIgnoreCase)) {
	throw "Refusing unexpected cleanup path: $incrementalPath"
}

if (-not (Test-Path -LiteralPath $incrementalPath -PathType Container)) {
	Write-Output 'No Cargo incremental cache exists at target/debug/incremental.'
	return
}

$rootItem = Get-Item -LiteralPath $incrementalPath -Force
if (($rootItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
	throw "Refusing to follow a reparse point: $incrementalPath"
}

$reparseItems = @(Get-ChildItem -LiteralPath $incrementalPath -Force -Recurse -ErrorAction Stop | Where-Object {
	($_.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0
})
if ($reparseItems.Count -gt 0) {
	throw "Refusing cleanup because the cache contains $($reparseItems.Count) reparse points."
}

$ignored = & git -C $repositoryRoot check-ignore --quiet -- $relativePath
if ($LASTEXITCODE -ne 0) {
	throw "Git does not confirm that $relativePath is ignored."
}

$trackedFiles = @(& git -C $repositoryRoot ls-files -- $relativePath)
if ($LASTEXITCODE -ne 0) {
	throw "Could not verify tracked-file status for $relativePath."
}
if ($trackedFiles.Count -gt 0) {
	throw "Refusing cleanup because Git tracks files under $relativePath."
}

$files = @(Get-ChildItem -LiteralPath $incrementalPath -File -Force -Recurse -ErrorAction Stop)
$logicalBytes = ($files | Measure-Object -Property Length -Sum).Sum
if ($null -eq $logicalBytes) {
	$logicalBytes = 0
}
$driveName = [System.IO.Path]::GetPathRoot($incrementalPath).Substring(0, 1)
$freeBefore = (Get-PSDrive -Name $driveName).Free

$consumerState = Get-CleanupConsumerState
$blockers = @($consumerState.Blockers)

$sizeGiB = [math]::Round(([double]$logicalBytes / 1GB), 2)
Write-Output "Candidate: $incrementalPath"
Write-Output "Files: $($files.Count); logical size: $logicalBytes bytes ($sizeGiB GiB). Physical savings may be lower."
Write-Output "Ignored and untracked: confirmed; reparse points: none."
Write-Output "Devcontainer workspace: $($consumerState.ContainerState); active Cargo processes: $($consumerState.ActiveProcessCount)."

if (-not $Apply) {
	Write-Output 'Preview only. To remove this generated cache after stopping all users, run: .\tools\dev\clean-rust-incremental.ps1 -Apply'
	if ($blockers.Count -gt 0) {
		Write-Output ("Cleanup currently blocked: " + ($blockers -join ' '))
	}
	return
}

if ($blockers.Count -gt 0) {
	throw ("Refusing cleanup. " + ($blockers -join ' '))
}

if ($PSCmdlet.ShouldProcess($incrementalPath, 'Remove ignored Cargo incremental build cache')) {
	$consumerState = Get-CleanupConsumerState
	if ($consumerState.Blockers.Count -gt 0) {
		throw ("Refusing cleanup after confirmation. " + ($consumerState.Blockers -join ' '))
	}

	Remove-Item -LiteralPath $incrementalPath -Recurse -Force
	$freeAfter = (Get-PSDrive -Name $driveName).Free
		$reclaimedBytes = [math]::Max([long]0, [long]($freeAfter - $freeBefore))
	Write-Output "Removed $($files.Count) generated files. D: free space increased by $reclaimedBytes bytes."
}
