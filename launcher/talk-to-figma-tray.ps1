#Requires -Version 5.1
<#
.SYNOPSIS
  Compact Windows System Tray controller for Claude Talk to Figma Relay (:3055).
  Starts the relay hidden on launch and stops it completely on Quit.
#>

param(
    [int]$Port = 3055,
    [int]$IdleTimeoutMs = 0
)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class NativeTrayIcon {
    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool DestroyIcon(IntPtr hIcon);
}
"@

$ErrorActionPreference = "SilentlyContinue"

# Single-instance guard so accidental double-clicks never spawn duplicate trays
$createdNew = $false
$mutex = New-Object System.Threading.Mutex($true, "Local\TalkToFigmaRelayTray", [ref]$createdNew)
if (-not $createdNew) {
    exit 0
}

[System.Windows.Forms.Application]::EnableVisualStyles()

$LauncherDir = $PSScriptRoot
$RepoDir = Split-Path -Parent $LauncherDir
$LogFile = Join-Path $LauncherDir "talk-to-figma-relay.log"
$ErrFile = Join-Path $LauncherDir "talk-to-figma-relay.err.log"
$StatusUrl = "http://localhost:$Port/status"
$StatusApiUrl = "http://localhost:$Port/status?format=json&ui=1"
$script:UpdateReleaseUrl = $null

$script:RelayProcess = $null
$script:ExternalRelayDetected = $false

function Resolve-BunPath {
    $cmd = Get-Command bun -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source) { return $cmd.Source }
    $fallback = Join-Path $env:USERPROFILE ".bun\bin\bun.exe"
    if (Test-Path $fallback) { return $fallback }
    return $null
}

function New-StatusIcon {
    param([string]$HexColor)

    $bmp = New-Object System.Drawing.Bitmap(16, 16)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.Clear([System.Drawing.Color]::Transparent)

    $outerBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(42, 42, 46))
    $g.FillEllipse($outerBrush, 1, 1, 14, 14)

    $fillColor = [System.Drawing.ColorTranslator]::FromHtml($HexColor)
    $dotBrush = New-Object System.Drawing.SolidBrush($fillColor)
    $g.FillEllipse($dotBrush, 3, 3, 10, 10)

    $outerBrush.Dispose()
    $dotBrush.Dispose()
    $g.Dispose()

    $hIcon = $bmp.GetHicon()
    $icon = [System.Drawing.Icon]::FromHandle($hIcon).Clone()
    [void][NativeTrayIcon]::DestroyIcon($hIcon)
    $bmp.Dispose()
    return $icon
}

function New-StatusDotBitmap {
    param([string]$HexColor)

    $bmp = New-Object System.Drawing.Bitmap(16, 16)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.Clear([System.Drawing.Color]::Transparent)

    $fillColor = [System.Drawing.ColorTranslator]::FromHtml($HexColor)
    $dotBrush = New-Object System.Drawing.SolidBrush($fillColor)
    $g.FillEllipse($dotBrush, 3, 3, 10, 10)

    $dotBrush.Dispose()
    $g.Dispose()
    return $bmp
}

$IconLive = New-StatusIcon "#14AE5C"
$IconStarting = New-StatusIcon "#F2994A"
$IconStopped = New-StatusIcon "#F24822"

$DotLive = New-StatusDotBitmap "#14AE5C"
$DotStarting = New-StatusDotBitmap "#F2994A"
$DotStopped = New-StatusDotBitmap "#F24822"

function Set-TrayTooltip {
    param([System.Windows.Forms.NotifyIcon]$IconObj, [string]$Text)
    if ($Text.Length -gt 63) {
        $IconObj.Text = $Text.Substring(0, 60) + "..."
    } else {
        $IconObj.Text = $Text
    }
}

function Get-RelayStatus {
    try {
        return Invoke-RestMethod -Uri $StatusApiUrl -TimeoutSec 1 -ErrorAction Stop
    } catch {
        return $null
    }
}

function Start-Relay {
    if ($script:RelayProcess -and -not $script:RelayProcess.HasExited) {
        return
    }

    $existing = Get-RelayStatus
    if ($existing) {
        $script:ExternalRelayDetected = $true
        return
    }

    $script:ExternalRelayDetected = $false
    $bunPath = Resolve-BunPath
    if (-not $bunPath) {
        $notifyIcon.Icon = $IconStopped
        Set-TrayTooltip $notifyIcon "Talk to Figma: bun.exe not found"
        $statusItem.Image = $DotStopped
        $statusItem.Text = "Error: bun.exe not found in PATH"
        return
    }

    "" | Out-File -FilePath $LogFile -Encoding utf8
    "" | Out-File -FilePath $ErrFile -Encoding utf8

    $bunArgs = "run dist/socket.js --port=$Port"
    if ($IdleTimeoutMs -gt 0) {
        $bunArgs += " --idle-timeout=$IdleTimeoutMs"
    }

    $script:RelayProcess = Start-Process `
        -FilePath $bunPath `
        -ArgumentList $bunArgs `
        -WorkingDirectory $RepoDir `
        -WindowStyle Hidden `
        -RedirectStandardOutput $LogFile `
        -RedirectStandardError $ErrFile `
        -PassThru
}

function Stop-Relay {
    if ($script:RelayProcess -and -not $script:RelayProcess.HasExited) {
        try {
            $script:RelayProcess.Kill()
            $script:RelayProcess.WaitForExit(3000) | Out-Null
        } catch {}
    }
    $script:RelayProcess = $null

    # Also stop an externally started / auto-spawned relay if still listening on :$Port
    $remaining = Get-RelayStatus
    if ($remaining) {
        try {
            Invoke-RestMethod -Method Post -Uri "http://localhost:$Port/shutdown" -TimeoutSec 2 -ErrorAction Stop | Out-Null
            Start-Sleep -Milliseconds 250
        } catch {}
    }
    $script:ExternalRelayDetected = $false
}

function Refresh-TrayState {
    $status = Get-RelayStatus
    if ($status -and $status.status -eq "running") {
        $plugins = 0
        $agents = 0
        $queued = 0
        $agentNames = New-Object System.Collections.Generic.List[string]
        if ($status.queue) {
            $plugins = [int]$status.queue.pluginCount
            $agents = [int]$status.queue.agentCount
            if ($status.queue.channels) {
                foreach ($ch in $status.queue.channels) {
                    $queued += [int]$ch.queueDepth
                    if ($ch.agents) {
                        foreach ($ag in $ch.agents) {
                            if ($ag.name) {
                                [void]$agentNames.Add([string]$ag.name)
                            }
                        }
                    }
                }
            }
        }
        $uniqueNames = @($agentNames | Select-Object -Unique)
        if ($agents -eq 0) {
            $agentLabel = "0 sessions"
        } elseif ($agents -eq 1 -and $uniqueNames.Count -ge 1) {
            $agentLabel = $uniqueNames[0]
        } elseif ($uniqueNames.Count -gt 0) {
            $agentLabel = "$agents sessions (" + ($uniqueNames -join ", ") + ")"
        } else {
            $agentLabel = "$agents sessions"
        }
        $notifyIcon.Icon = $IconLive
        Set-TrayTooltip $notifyIcon "Talk to Figma :$Port - $plugins plugin, $agentLabel"
        $statusItem.Image = $DotLive
        $statusItem.Text = "Live on :$Port · $plugins plugin · $agentLabel · Q:$queued"
        $versionItem.Text = if ($status.version) { "Version v$($status.version)" } else { "Version —" }

        if ($status.update -and $status.update.hasUpdate -and $status.update.latestVersion -and $status.update.releaseUrl) {
            $script:UpdateReleaseUrl = [string]$status.update.releaseUrl
            $updateMenuItem.Text = "Update available ($($status.update.latestVersion))"
            $updateMenuItem.Visible = $true
        } else {
            $updateMenuItem.Visible = $false
        }
    } elseif ($script:RelayProcess -and -not $script:RelayProcess.HasExited) {
        $notifyIcon.Icon = $IconStarting
        Set-TrayTooltip $notifyIcon "Talk to Figma :$Port - Starting..."
        $statusItem.Image = $DotStarting
        $statusItem.Text = "Starting relay on :$Port..."
    } else {
        $notifyIcon.Icon = $IconStopped
        Set-TrayTooltip $notifyIcon "Talk to Figma :$Port - Stopped"
        $statusItem.Image = $DotStopped
        $statusItem.Text = "Relay stopped (check log)"
    }
}

# Build Context Menu
$menu = New-Object System.Windows.Forms.ContextMenuStrip

$statusItem = New-Object System.Windows.Forms.ToolStripMenuItem("Starting relay on :$Port...")
$statusItem.Enabled = $true
$statusItem.Font = New-Object System.Drawing.Font($statusItem.Font, [System.Drawing.FontStyle]::Bold)
$statusItem.Image = $DotStarting
$statusItem.Add_Click({
    Start-Process $StatusUrl
})

$versionItem = New-Object System.Windows.Forms.ToolStripMenuItem("Version —")
$versionItem.Enabled = $false

$openStatusItem = New-Object System.Windows.Forms.ToolStripMenuItem("Open Status Page")
$openStatusItem.Add_Click({
    Start-Process $StatusUrl
})

$updateMenuItem = New-Object System.Windows.Forms.ToolStripMenuItem("Update available")
$updateMenuItem.Visible = $false
$updateMenuItem.Add_Click({
    if ($script:UpdateReleaseUrl) {
        Start-Process $script:UpdateReleaseUrl
    }
})

$openLogItem = New-Object System.Windows.Forms.ToolStripMenuItem("Open Relay Log")
$openLogItem.Add_Click({
    if (Test-Path $LogFile) {
        Start-Process "notepad.exe" -ArgumentList "`"$LogFile`""
    }
})

$restartItem = New-Object System.Windows.Forms.ToolStripMenuItem("Restart Relay")
$restartItem.Add_Click({
    $notifyIcon.Icon = $IconStarting
    $statusItem.Image = $DotStarting
    $statusItem.Text = "Restarting relay..."
    Stop-Relay
    Start-Sleep -Milliseconds 250
    Start-Relay
    Refresh-TrayState
})

$quitItem = New-Object System.Windows.Forms.ToolStripMenuItem("Quit (Stop Relay)")
$quitItem.Add_Click({
    $timer.Stop()
    Stop-Relay
    $notifyIcon.Visible = $false
    $notifyIcon.Dispose()
    $IconLive.Dispose()
    $IconStarting.Dispose()
    $IconStopped.Dispose()
    $DotLive.Dispose()
    $DotStarting.Dispose()
    $DotStopped.Dispose()
    [System.Windows.Forms.Application]::Exit()
})

[void]$menu.Items.Add($statusItem)
[void]$menu.Items.Add($versionItem)
[void]$menu.Items.Add($updateMenuItem)
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
[void]$menu.Items.Add($openStatusItem)
[void]$menu.Items.Add($openLogItem)
[void]$menu.Items.Add($restartItem)
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
[void]$menu.Items.Add($quitItem)

# Tray Icon
$notifyIcon = New-Object System.Windows.Forms.NotifyIcon
$notifyIcon.Icon = $IconStarting
$notifyIcon.ContextMenuStrip = $menu
$notifyIcon.Visible = $true
Set-TrayTooltip $notifyIcon "Talk to Figma :$Port - Starting..."

$notifyIcon.Add_DoubleClick({
    Start-Process $StatusUrl
})

# Start Relay immediately
Start-Relay
Start-Sleep -Milliseconds 400
Refresh-TrayState

$notifyIcon.ShowBalloonTip(2000, "Talk to Figma Relay", "Running on port $Port. Right-click tray icon to manage or quit.", [System.Windows.Forms.ToolTipIcon]::Info)

# Poll status every 3 seconds
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 3000
$timer.Add_Tick({
    Refresh-TrayState
})
$timer.Start()

try {
    [System.Windows.Forms.Application]::Run()
} finally {
    $timer.Stop()
    Stop-Relay
    if ($notifyIcon) {
        $notifyIcon.Visible = $false
        $notifyIcon.Dispose()
    }
    if ($mutex) {
        $mutex.ReleaseMutex()
        $mutex.Dispose()
    }
}
