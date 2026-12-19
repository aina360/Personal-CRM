# Sets up the attendance sync on the office PC. Run it as the Windows user who
# is signed in during the day. Run it again to change the key or the address.
param(
  [Parameter(Mandatory = $true)][string]$CrmUrl,
  [string]$IasFolder = 'C:\iAS',
  [string]$InstallTo = 'C:\AinaAttendanceSync'
)

$ErrorActionPreference = 'Stop'
$source = Split-Path -Parent $MyInvocation.MyCommand.Path
$CrmUrl = $CrmUrl.TrimEnd('/')
if ($CrmUrl -notmatch '^https://' -and $CrmUrl -notmatch '^http://(localhost|127\.0\.0\.1)(:\d+)?$') { throw 'The CRM address must start with https://' }
if (-not (Test-Path (Join-Path $IasFolder 'Data'))) { throw "No iAS download folder at $IasFolder\Data. Pass the right one with -IasFolder." }

$key = Read-Host 'Paste the key from the CRM (Attendance machine page)' -AsSecureString
if ($key.Length -eq 0) { throw 'No key was entered.' }

New-Item -ItemType Directory -Force $InstallTo | Out-Null
Copy-Item (Join-Path $source 'sync.ps1') $InstallTo -Force
@{ crmUrl = $CrmUrl; iasFolder = $IasFolder; key = (ConvertFrom-SecureString $key) } | ConvertTo-Json |
  Set-Content (Join-Path $InstallTo 'config.json') -Encoding UTF8

Write-Host 'Sending the punches so far...'
$script = Join-Path $InstallTo 'sync.ps1'
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $script
$worked = $LASTEXITCODE -eq 0
Get-Content (Join-Path $InstallTo 'sync.log') -Tail 1 -ErrorAction SilentlyContinue
if (-not $worked) { throw 'That did not work, so nothing was scheduled. Fix the problem above and run this again.' }

# conhost --headless runs it without a window flashing up every 5 minutes.
$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$script`""
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5)
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
Register-ScheduledTask -TaskName 'Aina Attendance Sync' -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
Write-Host 'Done. Punches now go to the CRM every 5 minutes while you are signed in to Windows.'
