using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Shell;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace InterpreterPro;

// Ventana flotante de los subtítulos dentro del programa: siempre encima de las demás aplicaciones y con
// transparencia real, algo que el navegador no permite. La página la abre con window.open (js/main.js,
// openFloating) y la sigue controlando como cualquier ventana emergente; el programa solo pone la ventana.
//
// WebView2CompositionControl dibuja la página dentro de la propia ventana de WPF (en lugar de una ventana hija), así
// que la ventana puede ser transparente píxel a píxel: lo que la página deja transparente deja ver lo que hay
// detrás. El fondo de los subtítulos tiene la transparencia que se elige en Ajustes.
internal sealed class FloatWindow : Window
{
    readonly WebView2CompositionControl web = new();
    IntPtr hwnd;

    public CoreWebView2? Core => web.CoreWebView2;

    public FloatWindow(double width, double height)
    {
        Title = "Subtítulos · Interpreter Pro";
        if (MainWindow.AppIcon != null) Icon = MainWindow.AppIcon;
        Width = Math.Max(260, width);
        Height = Math.Max(120, height);
        MinWidth = 220; MinHeight = 90;
        WindowStyle = WindowStyle.None;
        AllowsTransparency = true;
        Background = Brushes.Transparent;
        Topmost = true;
        ShowInTaskbar = true;
        ResizeMode = ResizeMode.CanResize;
        WindowStartupLocation = WindowStartupLocation.Manual;
        // Abajo y en el centro de la pantalla, como Live Captions en modo flotante.
        var area = SystemParameters.WorkArea;
        Left = area.Left + (area.Width - Width) / 2;
        Top = area.Bottom - Height - 24;
        // Bordes para cambiar el tamaño, sin marco ni barra de título de Windows.
        WindowChrome.SetWindowChrome(this, new WindowChrome
        {
            CaptionHeight = 0,
            ResizeBorderThickness = new Thickness(6),
            GlassFrameThickness = new Thickness(0),
            CornerRadius = new CornerRadius(0),
            UseAeroCaptionButtons = false,
        });
        web.DefaultBackgroundColor = System.Drawing.Color.Transparent;
        Content = web;
        SourceInitialized += (_, _) => hwnd = new WindowInteropHelper(this).Handle;
        Closed += (_, _) => web.Dispose();
    }

    // Segunda ventana: a la derecha de la primera si cabe; si no, a la izquierda, encima o debajo.
    public void PlaceNextTo(FloatWindow first)
    {
        const double gap = 8;
        var area = SystemParameters.WorkArea;
        Left = first.Left; Top = first.Top;
        if (first.Left + first.ActualWidth + gap + Width <= area.Right) Left = first.Left + first.ActualWidth + gap;
        else if (first.Left - gap - Width >= area.Left) Left = first.Left - gap - Width;
        else if (first.Top - gap - Height >= area.Top) Top = first.Top - gap - Height;
        else Top = first.Top + first.ActualHeight + gap;
    }

    public async Task Init(CoreWebView2Environment env)
    {
        await web.EnsureCoreWebView2Async(env);
        var core = web.CoreWebView2;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.AreDefaultContextMenusEnabled = true;
        // La página cierra la ventana (Acoplar, o al cerrar la principal): se cierra también aquí.
        core.WindowCloseRequested += (_, _) => Dispatcher.BeginInvoke(Close);
    }

    // La página pide mover la ventana al pulsar en su barra: se pasa el arrastre a Windows.
    [DllImport("user32.dll")] static extern bool ReleaseCapture();
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int msg, IntPtr w, IntPtr l);
    const int WM_NCLBUTTONDOWN = 0xA1;
    const int HTCAPTION = 2;

    public void BeginDrag()
    {
        if (hwnd == IntPtr.Zero) return;
        try
        {
            web.ReleaseMouseCapture();
            ReleaseCapture();
            SendMessage(hwnd, WM_NCLBUTTONDOWN, (IntPtr)HTCAPTION, IntPtr.Zero);
        }
        catch { /* el botón ya se soltó */ }
    }
}
