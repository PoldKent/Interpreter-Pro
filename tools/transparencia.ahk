#Requires AutoHotkey v2.0
; Interpreter Pro: cambia la transparencia de la ventana activa (por ejemplo, la de subtítulos).
; Ctrl+Alt+Flecha abajo: más transparente. Ctrl+Alt+Flecha arriba: menos. Ctrl+Alt+0: opaca.
#SingleInstance Force

^!Down::Ajustar(-25)
^!Up::Ajustar(25)
^!0::WinSetTransparent("Off", "A")

Ajustar(paso) {
    actual := WinGetTransparent("A")
    if (actual = "")
        actual := 255
    nuevo := Min(255, Max(40, actual + paso))
    WinSetTransparent(nuevo >= 255 ? "Off" : nuevo, "A")
    ToolTip("Opacidad " Round(nuevo / 255 * 100) " %")
    SetTimer(() => ToolTip(), -900)
}
