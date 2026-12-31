pub use tinyasr::*;
#[unsafe(no_mangle)] pub extern "C" fn reserva(n: usize) -> *mut u8 { unsafe { std::alloc::alloc(std::alloc::Layout::from_size_align(n.max(1), 16).unwrap()) } }
#[unsafe(no_mangle)] pub extern "C" fn suelta(p: *mut u8, n: usize) { unsafe { std::alloc::dealloc(p, std::alloc::Layout::from_size_align(n.max(1), 16).unwrap()) } }
