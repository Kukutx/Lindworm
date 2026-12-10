import { spawn } from 'node:child_process'

// Each second: every browser process started by `root` (directly, or by a browser process it started) that is above
// below-normal priority is set back to below normal. Ends by itself when `root` has ended.
const LOOP = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
public static class KeepLow {
  [StructLayout(LayoutKind.Sequential)]
  struct Info { public IntPtr Exit; public IntPtr Peb; public IntPtr Affinity; public IntPtr Priority; public IntPtr Id; public IntPtr Parent; }
  [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr handle, int kind, ref Info info, int size, out int written);
  static readonly string[] Names = { "chrome", "chrome-headless-shell", "headless_shell", "msedge", "firefox", "Playwright", "WebKitWebProcess", "WebKitNetworkProcess", "WebKitGPUProcess" };
  static int ParentOf(Process p) {
    try { var info = new Info(); int n; return NtQueryInformationProcess(p.Handle, 0, ref info, Marshal.SizeOf(info), out n) == 0 ? info.Parent.ToInt32() : -1; } catch { return -1; }
  }
  public static bool Lower(int root) {
    try { Process.GetProcessById(root); } catch { return false; }
    var parent = new Dictionary<int, int>();
    var procs = new Dictionary<int, Process>();
    foreach (var name in Names) foreach (var p in Process.GetProcessesByName(name)) { parent[p.Id] = ParentOf(p); procs[p.Id] = p; }
    foreach (var id in parent.Keys) {
      int at = id;
      for (int depth = 0; depth < 4 && parent.ContainsKey(at); depth++) {
        if (parent[at] != root) { at = parent[at]; continue; }
        try {
          var p = procs[id];
          if (p.PriorityClass != ProcessPriorityClass.BelowNormal && p.PriorityClass != ProcessPriorityClass.Idle) p.PriorityClass = ProcessPriorityClass.BelowNormal;
        } catch { }
        break;
      }
    }
    return true;
  }
}
'@
while ([KeepLow]::Lower(ROOT)) { Start-Sleep -Milliseconds 1000 }
`

/**
 * Keeps the browsers that process `root` starts at below-normal priority. They inherit it from the runner, but on
 * Windows Chrome and Firefox set their page processes back to normal; elsewhere a lower priority is inherited and
 * kept, so this does nothing there. Returns the function that stops it.
 */
export function keepBrowsersLow(root: number): () => void {
  if (process.platform !== 'win32') return () => {}
  const script = Buffer.from(LOOP.replace('ROOT', String(root)), 'utf16le').toString('base64')
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', script], { stdio: 'ignore', windowsHide: true })
  // Without PowerShell the check still runs, at the priority the browsers choose.
  child.on('error', () => {})
  return () => child.kill()
}
