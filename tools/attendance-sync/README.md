# Attendance sync

Sends the office attendance machine's punches to the CRM. It runs on the PC that has **TimeWatch iAS**.

iAS saves every download from the machine as a text file in `C:\iAS\Data`. Every 5 minutes this reads the new files and sends the punches to the CRM. It never changes iAS's files, its database or the machine, and it sends only each punch's ID and time.

## Set up

1. In iAS, turn on automatic download, and keep iAS open during the day.
2. In the CRM: **Admin → Attendance → Settings → Link it to the CRM**. Create the key and copy it.
3. On the office PC, in PowerShell, from this folder:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\install.ps1 -CrmUrl https://your-crm-address
   ```

   Paste the key when asked. It sends the punches so far and then schedules itself.
4. Back in the CRM, match each machine ID to a person.

## If something is wrong

- `C:\AinaAttendanceSync\sync.log` says what happened last.
- The PC was off or offline: nothing to do. The punches go at the next run.
- The key was replaced in the CRM: run `install.ps1` again with the new one.

## Remove

```powershell
Unregister-ScheduledTask -TaskName 'Aina Attendance Sync'
```

Then delete `C:\AinaAttendanceSync`.
