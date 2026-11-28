# Creates "m3umine" shortcuts on the desktop and in the Start menu.
# They start the launcher through cmd.exe, which is what lets Windows pin them to Start and the taskbar.
$ErrorActionPreference = 'Stop'
$root   = $PSScriptRoot
$target = Join-Path $root 'm3umine.cmd'
$icon   = Join-Path $root 'assets\m3umine.ico'
$shell  = New-Object -ComObject WScript.Shell
$places = @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))

foreach ($dir in $places) {
  $s = $shell.CreateShortcut((Join-Path $dir 'm3umine.lnk'))
  $s.TargetPath       = $env:ComSpec
  $s.Arguments        = "/c `"`"$target`"`""
  $s.WorkingDirectory = $root
  $s.IconLocation     = "$icon,0"
  $s.WindowStyle      = 7
  $s.Description      = 'Open m3umine'
  $s.Save()
}

# Make Windows drop its cached copy of the old icon.
try { & "$env:SystemRoot\System32\ie4uinit.exe" -show } catch { }
