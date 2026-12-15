// SPDX-License-Identifier: Apache-2.0

//! Compiled only in the local Windows verification project.
use nsh_core::prelude::*;

#[link(name = "imecheck", kind = "static")]
unsafe extern "C" {
    fn phoenix_ime_step(name: *const u8, size: u32, out: *mut u8, len: u32) -> i32;
}

/// Background-window IMM and TSF diagnostics.
#[module]
pub struct PhoenixIme;

#[module]
impl PhoenixIme {
    /// Read the test machine's four local weights. No font is copied to the project.
    pub fn font(name: String) -> Result<Vec<u8>, String> {
        if !matches!(name.as_str(), "Regular" | "Medium" | "Semibold" | "Bold") {
            return Err("Unknown test weight".into());
        }
        let path = std::env::var_os("PHOENIX_TEST_FONTS").ok_or("No input font directory")?;
        std::fs::read(std::path::PathBuf::from(path).join(format!("MiSans-{name}.woff2")))
            .map_err(|error| error.to_string())
    }

    /// Dispatch one predefined test step on this host's UI thread.
    pub async fn step(name: String) -> Result<String, String> {
        run_on_main_thread(move || {
            let mut out = [0u8; 512];
            // The synchronous helper receives the slice lengths and retains no pointers.
            let n = unsafe {
                phoenix_ime_step(
                    name.as_ptr(),
                    name.len() as u32,
                    out.as_mut_ptr(),
                    out.len() as u32,
                )
            };
            if n < 0 || n as usize >= out.len() {
                return Err(format!("IME step {name} failed ({n})"));
            }
            Ok(String::from_utf8_lossy(&out[..n as usize]).into_owned())
        })
        .await
        .map_err(|_| "UI thread unavailable".to_owned())?
    }
}
