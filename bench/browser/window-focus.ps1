# Check only the window marked by the runner. Never log other window titles.
$ErrorActionPreference = "Stop"
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class BenchmarkWindow {
    private delegate bool Visitor(IntPtr window, IntPtr arg);
    [DllImport("user32.dll")] private static extern bool EnumWindows(Visitor visit, IntPtr arg);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] private static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr window);

    private static IntPtr target;
    private static int checks, misses;
    private static Timer timer;
    private static readonly object sync = new object();
    private static void Check(object state) {
        lock (sync) {
            if (target == IntPtr.Zero) return;
            checks++;
            if (GetForegroundWindow() != target || IsIconic(target) || !IsWindowVisible(target)) misses++;
        }
    }
    public static string Start(string token) {
        IntPtr found = IntPtr.Zero;
        for (int i = 0; i < 60 && found == IntPtr.Zero; i++) {
            EnumWindows((window, arg) => {
                var text = new StringBuilder(256);
                GetWindowText(window, text, text.Capacity);
                if (!text.ToString().Contains(token)) return true;
                found = window;
                return false;
            }, IntPtr.Zero);
            if (found == IntPtr.Zero) Thread.Sleep(25);
        }
        if (found == IntPtr.Zero) return "missing";
        bool active = GetForegroundWindow() == found;
        if (!active) SetForegroundWindow(found);
        // Wait before timing so a user can activate the marked test window.
        // Once timing starts, even a single missed check still rejects the run.
        int seconds;
        if (!int.TryParse(Environment.GetEnvironmentVariable("PIXIFUL_FOCUS_WAIT_SECONDS"), out seconds) || seconds < 1 || seconds > 600) seconds = 10;
        for (int i = 0; i < seconds * 20 && GetForegroundWindow() != found; i++) Thread.Sleep(50);
        if (GetForegroundWindow() != found) return "inactive";
        lock (sync) {
            checks = misses = 0;
            target = found;
            timer = new Timer(Check, null, 0, 10);
        }
        return active ? "active" : "activated";
    }
    public static string End() {
        lock (sync) {
            Check(null);
            target = IntPtr.Zero;
            if (timer != null) timer.Dispose();
            return checks + " " + misses;
        }
    }
}
'@
while ($null -ne ($token = [Console]::ReadLine())) {
    if ($token -eq "end") { [Console]::WriteLine([BenchmarkWindow]::End()) }
    elseif ($token -match '^Pixiful-[a-f0-9]{16}$') { [Console]::WriteLine([BenchmarkWindow]::Start($token)) }
    else { throw "Invalid benchmark window token" }
}
