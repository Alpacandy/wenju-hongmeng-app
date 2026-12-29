param(
    [string]$InstanceName = 'WenjuPC',
    [string]$Studio = "$env:ProgramFiles\Huawei\DevEco Studio",
    [int]$MinWidth = 1311,
    [int]$MinHeight = 825,
    [int]$WaitReadySeconds = 120,
    [switch]$LaunchIfStopped,
    [switch]$ColdBoot,
    [switch]$LaunchApp,
    [string]$BundleName = 'com.alpaca.wenju',
    [string]$AbilityName = 'EntryAbility',
    [string]$SnapshotOut = ''
)

$ErrorActionPreference = 'Stop'
$hdc = Join-Path $Studio 'sdk\default\openharmony\toolchains\hdc.exe'
$emuExe = Join-Path $Studio 'tools\emulator\Emulator.exe'
if (!(Test-Path -LiteralPath $hdc)) { throw "hdc.exe not found at $hdc" }

Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class EmulatorWinUtil {
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] public static extern IntPtr GetThreadDesktop(uint dwThreadId);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern bool GetUserObjectInformationW(IntPtr hObj, int nIndex, StringBuilder pvInfo, int nLength, out int lpnLengthNeeded);
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(int value);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
    [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left, Top, Right, Bottom; }

    public static string GetDesktopName() {
        var td = GetThreadDesktop(GetCurrentThreadId());
        var sb = new StringBuilder(256);
        int need;
        GetUserObjectInformationW(td, 2, sb, 256, out need);
        return sb.ToString();
    }

    public static void EnableDpiAwareness() {
        try {
            if (!SetProcessDpiAwarenessContext(-4)) { SetProcessDPIAware(); }
        } catch {
            try { SetProcessDPIAware(); } catch {}
        }
    }

    public static List<IntPtr> FindProcessWindows(HashSet<uint> pids) {
        var hits = new List<IntPtr>();
        EnumWindows((h, lp) => {
            uint pid;
            GetWindowThreadProcessId(h, out pid);
            if (pids.Contains(pid)) {
                var sb = new StringBuilder(256);
                GetWindowText(h, sb, 256);
                RECT r;
                GetWindowRect(h, out r);
                // Windows reports the minimized title bar instead of the normal window bounds.
                bool minimizedEmulator = IsIconic(h) && sb.ToString().Equals("Emulator", StringComparison.OrdinalIgnoreCase);
                bool fullWindow = (r.Right - r.Left) > 200 && (r.Bottom - r.Top) > 150;
                if (IsWindowVisible(h) && sb.Length > 0 && (fullWindow || minimizedEmulator)) {
                    hits.Add(h);
                }
            }
            return true;
        }, IntPtr.Zero);
        return hits;
    }
}
"@

[EmulatorWinUtil]::EnableDpiAwareness()
$desktopName = [EmulatorWinUtil]::GetDesktopName()
$emuProcs = @(Get-Process -Name 'Emulator' -ErrorAction SilentlyContinue)

if ($emuProcs.Count -eq 0) {
    if (-not $LaunchIfStopped) {
        throw "Emulator process is not running. Re-run with -LaunchIfStopped or start '$InstanceName' from DevEco Studio."
    }
    if (!(Test-Path -LiteralPath $emuExe)) { throw "Emulator.exe not found at $emuExe" }
    $bootMode = if ($ColdBoot) { 'coldboot' } else { 'snapshot' }
    Write-Output "Starting emulator '$InstanceName' (-bootMode $bootMode) on desktop '$desktopName'..."
    Start-Process -FilePath $emuExe -ArgumentList @('-start', $InstanceName, '-bootMode', $bootMode) | Out-Null
    Start-Sleep -Seconds 3
    $emuProcs = @(Get-Process -Name 'Emulator' -ErrorAction SilentlyContinue)
}

$deadline = (Get-Date).AddSeconds($WaitReadySeconds)
$target = ''
$bootReady = $false
while ((Get-Date) -lt $deadline) {
    $targetsOut = & $hdc list targets 2>&1
    $connectedLine = @($targetsOut | Where-Object { $_ -and $_ -notmatch 'Empty' })
    if ($connectedLine.Count -gt 0) {
        $target = ($connectedLine[0] -split '\s+')[0].Trim()
        $bootVal = (& $hdc -t $target shell 'param get bootevent.boot.completed' 2>&1 | Out-String).Trim()
        if ($bootVal -match 'true') {
            $bootReady = $true
            break
        }
    }
    Start-Sleep -Seconds 2
}

if (-not $bootReady) {
    throw "Timed out after ${WaitReadySeconds}s waiting for HDC target and bootevent.boot.completed=true."
}
Write-Output "HDC ready: target=$target bootCompleted=true desktop=$desktopName"

$pidSet = New-Object 'System.Collections.Generic.HashSet[uint32]'
foreach ($p in $emuProcs) { [void]$pidSet.Add([uint32]$p.Id) }
$hwnds = [EmulatorWinUtil]::FindProcessWindows($pidSet)

if ($hwnds.Count -eq 0) {
    $pidsText = ($emuProcs | ForEach-Object { $_.Id }) -join ','
    if ($desktopName -ne 'Default') {
        Write-Output "DESKTOP_ISOLATION: Emulator PID(s) [$pidsText] live on the interactive desktop while this shell runs in '$desktopName'. Run this script from an interactive Windows terminal to resize the outer Qt window to >= ${MinWidth}x${MinHeight}."
    } else {
        Write-Warning "Emulator PID(s) [$pidsText] running on '$desktopName', but no visible Emulator top-level window was enumerated."
    }
} else {
    $hwnd = $hwnds[0]
    if ([EmulatorWinUtil]::IsIconic($hwnd)) {
        [void][EmulatorWinUtil]::ShowWindow($hwnd, 9)
        Start-Sleep -Milliseconds 300
    }
    $screen = [System.Windows.Forms.Screen]::FromHandle($hwnd)
    $wa = $screen.WorkingArea
    $targetH = [Math]::Min($wa.Height - 16, [Math]::Max($MinHeight, [int]([Math]::Floor($wa.Height * 0.94))))
    $targetW = [Math]::Min($wa.Width - 24, [Math]::Max($MinWidth, [int]([Math]::Round(($targetH - 33) * 1.5 + 123))))
    if ($targetW -lt $MinWidth -and ($wa.Width -ge $MinWidth)) { $targetW = $MinWidth }
    if ($targetH -lt $MinHeight -and ($wa.Height -ge $MinHeight)) { $targetH = $MinHeight }
    $x = [int]($wa.Left + [Math]::Max(0, ($wa.Width - $targetW) / 2))
    $y = [int]($wa.Top + [Math]::Max(0, ($wa.Height - $targetH) / 2))

    $winDpi = [EmulatorWinUtil]::GetDpiForWindow($hwnd)
    if ($winDpi -le 0) { $winDpi = 96 }
    $logicalWaH = [int][Math]::Floor($wa.Height * 96.0 / $winDpi)
    $effectiveMinH = if ($winDpi -gt 96) { [Math]::Min($MinHeight, [Math]::Max(780, $logicalWaH - 20)) } else { $MinHeight }
    $effectiveMinW = if ($winDpi -gt 96) { [Math]::Min($MinWidth, [int][Math]::Round(($effectiveMinH - 33) * 1.5 + 123)) } else { $MinWidth }

    [void][EmulatorWinUtil]::SetWindowPos($hwnd, [IntPtr]::Zero, $x, $y, $targetW, $targetH, 0x0044)
    $stable = $true
    $finalW = 0
    $finalH = 0
    for ($check = 0; $check -lt 3; $check++) {
        Start-Sleep -Milliseconds 700
        $rect = New-Object EmulatorWinUtil+RECT
        [void][EmulatorWinUtil]::GetWindowRect($hwnd, [ref]$rect)
        $finalW = $rect.Right - $rect.Left
        $finalH = $rect.Bottom - $rect.Top
        if ($finalW -lt ($effectiveMinW - 12) -or $finalH -lt ($effectiveMinH - 12)) {
            $stable = $false
            [void][EmulatorWinUtil]::SetWindowPos($hwnd, [IntPtr]::Zero, $x, $y, $targetW, $targetH, 0x0044)
        }
    }
    $note = if ($finalW -lt $MinWidth -or $finalH -lt $MinHeight) { "; capped by Qt5 Emulator ceiling at ${winDpi} DPI (logicalWorkH=${logicalWaH}), guest OS remains 3120x2080" } else { "" }
    Write-Output "Outer Qt window verified: ${finalW}x${finalH} (workArea=$($wa.Width)x$($wa.Height), dpi=$winDpi, minFloor=${effectiveMinW}x${effectiveMinH}, stable=$stable${note})"
    if (-not $stable) {
        throw "Outer Qt window did not hold minimum floor ${effectiveMinW}x${effectiveMinH} (actual=${finalW}x${finalH})."
    }
}

if ($LaunchApp) {
    $startOut = ''
    for ($try = 0; $try -lt 5; $try++) {
        $startOut = (& $hdc -t $target shell "aa start -a $AbilityName -b $BundleName" 2>&1 | Out-String).Trim()
        if ($LASTEXITCODE -eq 0 -and $startOut -match 'start ability successfully') { break }
        if ($startOut -match '10106102|screen is locked') {
            & $hdc -t $target shell 'power-shell wakeup; uinput -T -m 1560 1800 1560 400 350' | Out-Null
            Start-Sleep -Seconds 2
        } else { break }
    }
    Write-Output "App start: $startOut"
    if ($LASTEXITCODE -ne 0 -or $startOut -notmatch 'start ability successfully') { throw $startOut }
    $readyBy = (Get-Date).AddSeconds($WaitReadySeconds)
    $stableSamples = 0
    while ((Get-Date) -lt $readyBy) {
        $appPid = (& $hdc -t $target shell "pidof $BundleName" | Out-String).Trim()
        $windows = (& $hdc -t $target shell 'hidumper -s WindowManagerService -a -a' | Out-String)
        $focus = [regex]::Match($windows, '(?m)^Focus window:\s*(\d+)')
        if ($appPid -match '^\d+$' -and $focus.Success -and
            $windows -match "(?m)^\S+\s+\d+\s+$appPid\s+$($focus.Groups[1].Value)\s+") {
            $stableSamples++
            if ($stableSamples -ge 3) { break }
        } else { $stableSamples = 0 }
        Start-Sleep -Milliseconds 650
    }
    if ($stableSamples -lt 3) { throw "No stable focused window for $BundleName on $target." }
    Write-Output "Guest app ready: bundle=$BundleName pid=$appPid window=$($focus.Groups[1].Value)"
}

if ($SnapshotOut) {
    $outDir = [IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($SnapshotOut))
    if ($outDir) { [void][IO.Directory]::CreateDirectory($outDir) }
    $remoteSnap = '/data/local/tmp/wenju_ensure_snap.jpeg'
    $snapCmdOut = (& $hdc -t $target shell "rm -f $remoteSnap; snapshot_display -f $remoteSnap" 2>&1 | Out-String).Trim()
    & $hdc -t $target file recv $remoteSnap $SnapshotOut | Out-Null
    Write-Output "Guest snapshot saved to $SnapshotOut ($snapCmdOut)"
}
