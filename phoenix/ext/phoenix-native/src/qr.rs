// SPDX-License-Identifier: Apache-2.0

use nsh_core::prelude::*;
use qrcodegen::{QrCode, QrCodeEcc};

/// Generate the module grid once. The TSX canvas draws the themed corners and logo.
#[module]
pub struct PhoenixQr;

#[module]
impl PhoenixQr {
    /// One string of dark (1) and light (0) modules per row of a high-redundancy QR code.
    pub fn matrix(url: String) -> Vec<String> {
        let Ok(code) = QrCode::encode_text(&url, QrCodeEcc::High) else {
            return Vec::new();
        };
        (0..code.size())
            .map(|y| {
                (0..code.size())
                    .map(|x| if code.get_module(x, y) { '1' } else { '0' })
                    .collect()
            })
            .collect()
    }
}
