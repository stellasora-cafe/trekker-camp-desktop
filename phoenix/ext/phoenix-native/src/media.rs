// SPDX-License-Identifier: Apache-2.0

use nsh_core::{
    image::{budget, loader},
    prelude::*,
};

const DECODED_BYTES: usize = 24 << 20;
const ENCODED_BYTES: usize = 4 << 20;

/// NSH counts leased images, including any GPU copies charged by the renderer.
/// Encoded bytes have a separate limit and no public total-usage counter.
#[derive(Debug, Clone, Default, JsObject)]
pub struct PhoenixImageStats {
    pub decoded_bytes: usize,
    pub decoded_limit: usize,
    pub encoded_limit: usize,
    pub decoder_threads: usize,
}

/// The app's native image cache, shared by its views and windows.
#[module]
pub struct PhoenixMedia;

#[module]
impl PhoenixMedia {
    /// A zero limit releases each image as soon as the final view drops it.
    pub fn background(hidden: bool) {
        let encoded = if hidden { 0 } else { ENCODED_BYTES };
        let decoded = if hidden { 0 } else { DECODED_BYTES };
        loader::loader().set_encoded_limit(encoded);
        budget().set_limit(decoded);
    }

    /// Drop unused decoded images, encoded bytes and cached request failures.
    pub fn clear() {
        loader::loader().clear();
        budget().clear();
    }

    /// No URLs, keys, paths or media contents cross the bridge.
    pub fn stats() -> PhoenixImageStats {
        PhoenixImageStats {
            decoded_bytes: budget().used(),
            decoded_limit: budget().limit(),
            encoded_limit: loader::loader().encoded_limit(),
            decoder_threads: loader::decoders(),
        }
    }
}
