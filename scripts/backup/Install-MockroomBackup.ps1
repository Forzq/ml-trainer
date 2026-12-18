[CmdletBinding()]
param(
    [string]$Destination = 'D:\Mockroom-Backups',
    [string]$Python = 'C:\Program Files\Python314\python.exe',
    [string]$Server = 'root@82.147.89.79'
)

$ErrorActionPreference = 'Stop'
$taskName = 'Mockroom VPS backup'
$destinationPath = [IO.Path]::GetFullPath($Destination).TrimEnd('\')
if ($destinationPath -notmatch '^[DF]:\\Mockroom-Backups$') {
    throw 'Choose D:\Mockroom-Backups or F:\Mockroom-Backups.'
}
if (!(Test-Path -LiteralPath $Python -PathType Leaf)) {
    throw 'Python was not found. Pass its full path with -Python.'
}

$directory = New-Item -ItemType Directory -Path $destinationPath -Force
if ($directory.Attributes -band [IO.FileAttributes]::ReparsePoint) {
    throw 'The backup directory must be a regular directory on the selected drive.'
}

# The folder contains account data. Keep it separate from other files on the drive.
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$acl = [IO.Directory]::GetAccessControl($destinationPath, [Security.AccessControl.AccessControlSections]::Access)
$acl.SetAccessRuleProtection($true, $false)
$existingRules = $acl.GetAccessRules($true, $false, [Security.Principal.SecurityIdentifier])
foreach ($rule in $existingRules) {
    $acl.RemoveAccessRuleSpecific($rule)
}
$owners = @($identity.User, [Security.Principal.SecurityIdentifier]::new('S-1-5-18'),
    [Security.Principal.SecurityIdentifier]::new('S-1-5-32-544'))
foreach ($owner in $owners) {
    $rule = [Security.AccessControl.FileSystemAccessRule]::new(
        $owner, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
    $acl.AddAccessRule($rule)
}
[IO.Directory]::SetAccessControl($destinationPath, $acl)

$installedTools = New-Item -ItemType Directory -Path (Join-Path $destinationPath 'tools') -Force
foreach ($file in @('export-beta.py', 'pull-beta.py')) {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination (Join-Path $installedTools.FullName $file)
}
$pullScript = Join-Path $installedTools.FullName 'pull-beta.py'
$taskArgs = '"{0}" --destination "{1}" --host "{2}"' -f $pullScript, $destinationPath, $Server
$pythonWindowless = Join-Path (Split-Path -Parent $Python) 'pythonw.exe'
if (!(Test-Path -LiteralPath $pythonWindowless -PathType Leaf)) { $pythonWindowless = $Python }
$action = New-ScheduledTaskAction -Execute $pythonWindowless -Argument $taskArgs -WorkingDirectory $destinationPath
$atLogon = New-ScheduledTaskTrigger -AtLogOn -User $identity.Name
$hourly = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(5) -RepetitionInterval (New-TimeSpan -Hours 1)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
$principal = New-ScheduledTaskPrincipal -UserId $identity.Name -LogonType Interactive -RunLevel Limited
$definition = New-ScheduledTask -Action $action -Trigger @($atLogon, $hourly) -Settings $settings -Principal $principal -Description 'Pull and validate a daily backup from the Mockroom VPS.'
Register-ScheduledTask -TaskName $taskName -InputObject $definition -Force | Out-Null

& $Python $pullScript --destination $destinationPath --host $Server
if ($LASTEXITCODE -ne 0) { throw "Initial backup failed with exit code $LASTEXITCODE. See backup.log." }
Get-ScheduledTask -TaskName $taskName | Select-Object TaskName, State
