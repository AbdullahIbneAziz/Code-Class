<#
.SYNOPSIS
  Creates or updates the Windows Task Scheduler task "CodeClass weekly backup".

.DESCRIPTION
  Runs `npm run backup` every Sunday at 21:00 (this PC's local time) from the project folder
  (.env.local is read relative to it). If the PC was off at 21:00 the backup runs as soon as
  possible after it is next on (StartWhenAvailable). It runs only while you are logged on, so
  no Windows password is stored. Output is appended to backup.log in BACKUP_DIR.

  Run from the project folder:
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts/schedule-backup.ps1 -DryRun    (shows the task, registers nothing)
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts/schedule-backup.ps1            (creates/updates the task)

  BACKUP_PASSWORD is never read or printed here; only the BACKUP_DIR line of .env.local is read.
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
  [switch]$DryRun,
  [string]$LogPath
)

$ErrorActionPreference = 'Stop'
$TaskName = 'CodeClass weekly backup'
$ProjectDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$Dry = $DryRun.IsPresent -or $WhatIfPreference

# Log file: -LogPath, else BACKUP_DIR (environment, then .env.local), else the project folder.
function Get-BackupDir {
  if ($env:BACKUP_DIR) { return $env:BACKUP_DIR }
  $envFile = Join-Path $ProjectDir '.env.local'
  if (Test-Path -LiteralPath $envFile) {
    foreach ($line in Get-Content -LiteralPath $envFile) {
      if ($line -match '^\s*BACKUP_DIR\s*=\s*(.*?)\s*$') {
        return $Matches[1].Trim('"').Trim("'")
      }
    }
  }
  return $null
}

if (-not $LogPath) {
  $dir = Get-BackupDir
  if ($dir) { $LogPath = Join-Path $dir 'backup.log' }
  else { $LogPath = Join-Path $ProjectDir 'backup.log' }
}

# The command line cmd.exe runs: a dated header line, then the backup, all appended to the log.
$cmdArgs = '/c (echo ---- %date% %time% & npm run backup) >> "' + $LogPath + '" 2>&1'

$action    = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument $cmdArgs -WorkingDirectory $ProjectDir
$trigger   = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At 9pm
$settings  = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 2)
$user      = "$env:USERDOMAIN\$env:USERNAME"
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited

Write-Host "Task name        : $TaskName"
Write-Host "Runs             : every Sunday at 21:00 (this PC's local time)"
Write-Host "Missed start     : StartWhenAvailable = $($settings.StartWhenAvailable) (runs as soon as possible after the PC is on)"
Write-Host "Runs as          : $user, only when logged on (no password stored), standard rights"
Write-Host "Start in         : $ProjectDir"
Write-Host "Program          : $($action.Execute)"
Write-Host "Arguments        : $($action.Arguments)"
Write-Host "Log file         : $LogPath"
Write-Host "Time limit       : 2 hours"

if ($Dry) {
  if (-not (Get-BackupDir) -and -not $PSBoundParameters.ContainsKey('LogPath')) {
    Write-Warning 'BACKUP_DIR is not set, so the log falls back to the project folder (set it in .env.local).'
  }
  $dryLogDir = Split-Path -Parent $LogPath
  if ($dryLogDir -and -not (Test-Path -LiteralPath $dryLogDir)) {
    Write-Warning "The log folder does not exist: $dryLogDir. Is Google Drive for Desktop running? The real run would refuse."
  }
  Write-Host ''
  Write-Host 'Dry run: nothing was registered.'
  exit 0
}

$logDir = Split-Path -Parent $LogPath
if ($logDir -and -not (Test-Path -LiteralPath $logDir)) {
  Write-Error "The log folder does not exist: $logDir. Check BACKUP_DIR in .env.local (is Google Drive for Desktop running?) or pass -LogPath."
}

if ($PSCmdlet.ShouldProcess($TaskName, 'Register scheduled task')) {
  $existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'CodeClass: weekly encrypted backup (npm run backup).' -Force | Out-Null
  if ($existing) { Write-Host "Updated the task '$TaskName'." } else { Write-Host "Created the task '$TaskName'." }
  Write-Host "Test it now with:  Start-ScheduledTask -TaskName '$TaskName'   then read $LogPath"
}
