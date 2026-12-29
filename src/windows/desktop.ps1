# Reads where every VS Code window sits, waits for one line saying where some of
# them go, and moves those. Without that line it moves nothing.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try {
  Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

public class Box { public int left, top, width, height; }
public class Place : Box { public string kind; }
public class Seen {
  public long handle; public uint pid; public string title, state;
  public Box frame; public Place place;
}

public static class Desktop {
  delegate bool Each(IntPtr window, IntPtr unused);
  [StructLayout(LayoutKind.Sequential)] struct Point { public int x, y; }
  [StructLayout(LayoutKind.Sequential)] struct Rect { public int left, top, right, bottom; }
  [StructLayout(LayoutKind.Sequential)] struct Placement {
    public int length, flags, show; public Point minimized, maximized; public Rect normal;
  }
  [StructLayout(LayoutKind.Sequential)] struct Monitor {
    public int size; public Rect all, work; public uint flags;
  }

  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr unused);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr window);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextLength(IntPtr window);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Rect rect);
  [DllImport("user32.dll")] static extern bool GetWindowPlacement(IntPtr window, ref Placement placement);
  [DllImport("user32.dll")] static extern bool SetWindowPlacement(IntPtr window, ref Placement placement);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(Point point, uint otherwise);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr window, uint otherwise);
  delegate bool EachMonitor(IntPtr monitor, IntPtr context, IntPtr rect, IntPtr unused);
  [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr context, IntPtr clip, EachMonitor each, IntPtr unused);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr monitor, ref Monitor info);
  [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr monitor, int type, out uint x, out uint y);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out Rect rect, int size);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr process, uint flags, StringBuilder name, ref int size);

  // Windows scales what it says to a program that does not ask for true pixels
  static void AskForPixels() { SetThreadDpiAwarenessContext(new IntPtr(-4)); }

  static bool IsCode(IntPtr window, out uint pid) {
    GetWindowThreadProcessId(window, out pid);
    IntPtr process = OpenProcess(0x1000, false, pid);
    if (process == IntPtr.Zero) return false;
    var name = new StringBuilder(1024); int size = name.Capacity;
    bool isRead = QueryFullProcessImageName(process, 0, name, ref size);
    CloseHandle(process);
    string file = isRead ? Path.GetFileName(name.ToString()).ToLowerInvariant() : "";
    return file == "code.exe" || file == "code - insiders.exe";
  }

  static T Fill<T>(T box, Rect rect) where T : Box {
    box.left = rect.left; box.top = rect.top;
    box.width = rect.right - rect.left; box.height = rect.bottom - rect.top;
    return box;
  }

  // What a person sees, since a window also has an invisible border to drag
  static Rect FrameOf(IntPtr window) {
    Rect frame;
    if (DwmGetWindowAttribute(window, 9, out frame, Marshal.SizeOf(typeof(Rect))) != 0) GetWindowRect(window, out frame);
    return frame;
  }

  static Monitor InfoOf(IntPtr monitor) {
    var info = new Monitor(); info.size = Marshal.SizeOf(typeof(Monitor));
    GetMonitorInfo(monitor, ref info);
    return info;
  }

  static Placement PlacementOf(IntPtr window) {
    var placement = new Placement(); placement.length = Marshal.SizeOf(typeof(Placement));
    GetWindowPlacement(window, ref placement);
    return placement;
  }

  static string StateOf(IntPtr window, Rect frame) {
    if (IsIconic(window)) return "minimized";
    if (IsZoomed(window)) return "maximized";
    return frame.Equals(InfoOf(MonitorFromWindow(window, 2)).all) ? "full" : "normal";
  }

  public static Box Area() { AskForPixels(); return Fill(new Box(), InfoOf(MonitorFromPoint(new Point(), 1)).work); }

  public static List<Box> Screens() {
    AskForPixels();
    var screens = new List<Box>();
    EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (monitor, context, rect, unused) => {
      screens.Add(Fill(new Box(), InfoOf(monitor).all));
      return true;
    }, IntPtr.Zero);
    return screens;
  }

  public static double Scale() {
    AskForPixels();
    uint x, y;
    return GetDpiForMonitor(MonitorFromPoint(new Point(), 1), 0, out x, out y) == 0 ? x / 96.0 : 1;
  }

  public static List<Seen> Look() {
    AskForPixels();
    var seen = new List<Seen>();
    EnumWindows((window, unused) => {
      uint pid;
      int length = GetWindowTextLength(window);
      if (length == 0 || !IsWindowVisible(window) || !IsCode(window, out pid)) return true;
      var title = new StringBuilder(length + 1); GetWindowText(window, title, title.Capacity);
      Rect frame = FrameOf(window);
      string state = StateOf(window, frame);
      bool isMaximized = state == "maximized";
      Place place = Fill(new Place(), isMaximized ? PlacementOf(window).normal : frame);
      place.kind = isMaximized ? "maximized" : "frame";
      seen.Add(new Seen {
        handle = window.ToInt64(), pid = pid, title = title.ToString(),
        state = state, frame = Fill(new Box(), frame), place = place
      });
      return true;
    }, IntPtr.Zero);
    return seen;
  }

  public static bool Put(long handle, uint owner, string kind, int left, int top, int width, int height) {
    AskForPixels();
    var window = new IntPtr(handle); uint pid;
    // Windows gives the number of a closed window to a new one
    if (!IsCode(window, out pid) || pid != owner || IsIconic(window)) return false;
    var placement = PlacementOf(window);
    if (kind == "maximized") {
      placement.normal = new Rect { left = left, top = top, right = left + width, bottom = top + height };
      placement.show = 3;
      return SetWindowPlacement(window, ref placement);
    }
    if (IsZoomed(window)) { placement.show = 4; SetWindowPlacement(window, ref placement); }
    bool isMoved = true;
    // On a screen of another scale the window and its border change size once there
    for (int tries = 0; tries < 3 && isMoved; tries++) {
      Rect frame = FrameOf(window), outer; GetWindowRect(window, out outer);
      if (frame.left == left && frame.top == top && frame.right == left + width && frame.bottom == top + height) break;
      isMoved = SetWindowPos(window, IntPtr.Zero,
        left - (frame.left - outer.left), top - (frame.top - outer.top),
        width + (frame.left - outer.left) + (outer.right - frame.right),
        height + (frame.top - outer.top) + (outer.bottom - frame.bottom), 0x14);
    }
    return isMoved;
  }
}
'@
  [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
  $seen = @{
    screen = @{ area = [Desktop]::Area(); scale = [Desktop]::Scale() }
    screens = @([Desktop]::Screens())
    windows = @([Desktop]::Look())
  }
  [Console]::Out.WriteLine((ConvertTo-Json -InputObject $seen -Depth 4 -Compress))
  $line = [Console]::In.ReadLine()
  if ($line) {
    $moved = @(foreach ($to in (ConvertFrom-Json $line)) {
      if ([Desktop]::Put($to.handle, $to.pid, $to.kind, $to.left, $to.top, $to.width, $to.height)) { $to.handle }
    })
    [Console]::Out.WriteLine((ConvertTo-Json -InputObject @{ moved = $moved } -Compress))
  }
} catch {
  # A plain line, since a computer that blocks scripts can block the console too
  ConvertTo-Json -InputObject @{ error = "$_" } -Compress
}
