# TinyASR (corrector de turnos en la CPU, solo en la página de pruebas)

- `tinyasr.wasm`: motor TinyASR (Telegram, licencia Apache 2.0, ver `LICENSE`) compilado a WebAssembly, sin cambios. Es
  la carpeta `vendor/tinyasr` del paquete `tinyasr` 0.3.0 de PyPI (revisión c2e03f26442ab2e4b9e14c3919a85eede2f86d84).
  El resto de ese paquete, el enlace con Python, es GPL y no se usa.
- `src/lib.rs`, `Cargo.toml`: lo único añadido, dos funciones para reservar y soltar memoria desde JavaScript.
- Se compila, con el paquete descomprimido dos carpetas más arriba, con:
  `RUSTFLAGS="-C target-feature=+simd128,+relaxed-simd" cargo build --release --target wasm32-unknown-unknown`
- Los modelos (Apache 2.0; el detector de voz Silero, MIT) no están aquí: se descargan de Hugging Face la primera vez,
  con la revisión y la huella fijas en `js/tinyasr-worker.js`.
