param(
    [string]$OutputDir = $PSScriptRoot
)

$LauncherDir = $PSScriptRoot
$VbsPath = Join-Path $LauncherDir "launch-talk-to-figma.vbs"
$ShortcutPath = Join-Path $OutputDir "Talk to Figma Relay.lnk"

$sh = New-Object -ComObject WScript.Shell
$sc = $sh.CreateShortcut($ShortcutPath)
$sc.TargetPath = "$env:SystemRoot\System32\wscript.exe"
$sc.Arguments = "`"$VbsPath`""
$sc.WorkingDirectory = $LauncherDir
$sc.IconLocation = "$env:SystemRoot\System32\SHELL32.dll,13"
$sc.WindowStyle = 1
$sc.Description = "Start Talk to Figma Relay in System Tray (port 3055)"
$sc.Save()

Write-Host "Created shortcut: $ShortcutPath -> $VbsPath"
