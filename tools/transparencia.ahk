#Requires AutoHotkey v2.0
#SingleInstance Force
; Interpreter Pro: ayudante de transparencia para la ventana de subtítulos.
; Déjalo abierto. La opacidad se elige en Ajustes → Ventana flotante → "Opacidad de la ventana".
; La página la anuncia en el título de su ventana ("Interpreter Pro · opacidad 70%") y este script la aplica
; a la ventana de subtítulos (la ventana flotante de Chrome o Edge, o la ventana emergente "Subtítulos").
; Atajos manuales sobre la ventana activa: Ctrl+Alt+Flecha abajo (más transparente), Ctrl+Alt+Flecha arriba (menos), Ctrl+Alt+0 (opaca).

global opacidad := 100
global ultimaMarca := ""

; La primera vez se añade al inicio de Windows, para no tener que abrirlo nunca más.
acceso := A_Startup "\Interpreter Pro - transparencia.lnk"
if !FileExist(acceso) {
    try FileCreateShortcut(A_ScriptFullPath, acceso, A_ScriptDir)
    TrayTip("Listo: la transparencia de Interpreter Pro ya funciona y se abrirá sola al encender la computadora.", "Interpreter Pro")
}
A_IconTip := "Interpreter Pro: transparencia de subtítulos"
SetTimer(Sincronizar, 300)

Sincronizar() {
    global opacidad, ultimaMarca
    marca := ""
    for hwnd in WinGetList() {
        try t := WinGetTitle(hwnd)
        catch
            continue
        if RegExMatch(t, "Interpreter Pro.{0,4}opacidad (\d+)%", &m) {
            marca := m[1]
            break
        }
    }
    if (marca = "") {
        ; La página no pide transparencia (o está al 100 %): solo se deshace si antes la había pedido.
        if (ultimaMarca != "") {
            ultimaMarca := ""
            opacidad := 100
            Aplicar()
        }
        return
    }
    if (marca != ultimaMarca) {
        ultimaMarca := marca
        opacidad := Integer(marca)
    }
    Aplicar() ; también para una ventana de subtítulos que se acaba de abrir
}

; La ventana de subtítulos: la emergente titulada "Subtítulos · Interpreter Pro" o una ventana de Chrome/Edge
; siempre visible (las ventanas flotantes de imagen dentro de imagen).
EsSubtitulos(hwnd) {
    try {
        t := WinGetTitle(hwnd)
        if InStr(t, "Interpreter Pro") && InStr(t, "Subt")
            return true
        if (WinGetClass(hwnd) = "Chrome_WidgetWin_1") && (WinGetExStyle(hwnd) & 0x8) && WinGetMinMax(hwnd) != -1
            return true
    }
    return false
}

Aplicar() {
    for hwnd in WinGetList("ahk_class Chrome_WidgetWin_1") {
        if !EsSubtitulos(hwnd)
            continue
        valor := opacidad >= 100 ? "" : Round(opacidad * 2.55)
        try {
            if (WinGetTransparent(hwnd) != valor)
                WinSetTransparent(valor = "" ? "Off" : valor, hwnd)
        }
    }
}

^!Down::Ajustar(-10)
^!Up::Ajustar(10)
^!0::WinSetTransparent("Off", "A")

Ajustar(paso) {
    actual := WinGetTransparent("A")
    if (actual = "")
        actual := 255
    nuevo := Min(255, Max(40, actual + Round(paso * 2.55)))
    WinSetTransparent(nuevo >= 255 ? "Off" : nuevo, "A")
    ToolTip("Opacidad " Round(nuevo / 255 * 100) " %")
    SetTimer(() => ToolTip(), -900)
}
