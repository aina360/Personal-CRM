# Sends the attendance machine's punches from TimeWatch iAS to the CRM.
#
# Every time iAS downloads from the machine it saves the log as a text file in
# C:\iAS\Data, one punch per line: "<id> <yyyy-MM-dd HH:mm:ss> <device>".
# This reads those files (never changing them) and sends each punch once.
# install.ps1 sets it up to run every 5 minutes.

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$logFile = Join-Path $here 'sync.log'
$sentFile = Join-Path $here 'sent.txt'

function Write-Log([string]$text) {
  if ((Test-Path $logFile) -and (Get-Item $logFile).Length -gt 1MB) { Move-Item $logFile "$logFile.old" -Force }
  Add-Content -Path $logFile -Value ("{0}  {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $text) -Encoding UTF8
}

try {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $config = Get-Content (Join-Path $here 'config.json') -Raw | ConvertFrom-Json
  # The key is encrypted for this Windows user; nobody else can read it.
  $key = (New-Object Management.Automation.PSCredential 'key', (ConvertTo-SecureString $config.key)).GetNetworkCredential().Password
  $url = "$($config.crmUrl)/api/attendance/machine/punches"
  $headers = @{ Authorization = "Bearer $key" }

  $from = (Invoke-RestMethod -Uri $url -Headers $headers -TimeoutSec 30).from

  # What was sent before. Punches from before $from are never sent, so moving that day back sends them.
  $sent = New-Object 'Collections.Generic.HashSet[string]'
  $readThrough = [DateTime]::MinValue
  if (Test-Path $sentFile) {
    $lines = [IO.File]::ReadAllLines($sentFile)
    # First line: the day and the newest file it covers.
    $head = $lines[0] -split '\|'
    if ($head[0] -eq $from) { $readThrough = [DateTime]::new([long]$head[1], 'Utc') }
    for ($i = 1; $i -lt $lines.Length; $i++) { [void]$sent.Add($lines[$i]) }
  }

  # A file changed in the last few seconds may still be being written: leave it for next time.
  $files = @(Get-ChildItem (Join-Path $config.iasFolder 'Data') -Filter '*.txt' -File | Sort-Object LastWriteTimeUtc)
  $settled = @($files | Where-Object { $_.LastWriteTimeUtc -lt [DateTime]::UtcNow.AddSeconds(-15) })
  $fresh = @($settled | Where-Object { $_.LastWriteTimeUtc -gt $readThrough })

  $new = New-Object 'Collections.Generic.List[string]'
  $seen = New-Object 'Collections.Generic.HashSet[string]'
  foreach ($file in $fresh) {
    foreach ($line in [IO.File]::ReadLines($file.FullName)) {
      if ($line -match '^\s*(\d{1,32})\s+(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})\b' -and $Matches[2] -ge $from) {
        $punch = "$($Matches[1]) $($Matches[2]) $($Matches[3])"
        if (-not $sent.Contains($punch) -and $seen.Add($punch)) { $new.Add($punch) }
      }
    }
  }

  $lastDownload = if ($settled.Count) { $settled[-1].LastWriteTimeUtc.ToString('yyyy-MM-ddTHH:mm:ssZ') } else { $null }
  # Always at least one call, even with nothing new: it tells the CRM the link is alive.
  $at = 0
  do {
    $batch = @(for ($i = $at; $i -lt [Math]::Min($at + 500, $new.Count); $i++) {
        $p = $new[$i] -split ' ', 2
        @{ id = $p[0]; at = $p[1] }
      })
    $body = @{ lastDownloadAt = $lastDownload; punches = $batch } | ConvertTo-Json -Depth 4 -Compress
    [void](Invoke-RestMethod -Uri $url -Method Post -Headers $headers -ContentType 'application/json' -Body $body -TimeoutSec 120)
    $at += 500
  } while ($at -lt $new.Count)

  # Only after everything was accepted. Written beside and swapped in, so a crash can't leave half a file.
  if ($fresh.Count -or -not (Test-Path $sentFile)) {
    $ticks = if ($settled.Count) { $settled[-1].LastWriteTimeUtc.Ticks } else { 0 }
    $out = New-Object 'Collections.Generic.List[string]'
    $out.Add("$from|$ticks")
    $out.AddRange([string[]]@($sent))
    $out.AddRange($new)
    [IO.File]::WriteAllLines("$sentFile.new", $out)
    Move-Item "$sentFile.new" $sentFile -Force
  }
  if ($new.Count) { Write-Log "Sent $($new.Count) punches." }
} catch {
  $status = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 0 }
  if ($status -eq 401) { Write-Log 'The CRM refused the key. Create a new one on Attendance machine in the CRM and run install.ps1 again.' }
  else { Write-Log "Failed: $($_.Exception.Message)" }
  exit 1
}
