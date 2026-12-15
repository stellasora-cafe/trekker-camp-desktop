// SPDX-License-Identifier: Apache-2.0

//! Native services for Phoenix.

use nsh_core::prelude::*;

#[cfg(windows)]
mod dpapi;
#[cfg(any(windows, target_os = "linux", target_os = "macos"))]
mod entry;
mod media;
mod mfm;
mod profiles;
mod qr;
#[cfg(any(target_os = "linux", target_os = "macos"))]
mod system_vault;

#[native_module("phoenix-native")]
fn native(registry: &mut Registry) {
    registry.module::<PhoenixVault>();
    registry.module::<media::PhoenixMedia>();
    registry.module::<mfm::PhoenixMfm>();
    registry.module::<qr::PhoenixQr>();
    registry.module::<profiles::PhoenixProfiles>();
}

/// Protect local sessions and drafts using the current system account.
#[module]
pub struct PhoenixVault;

#[module]
impl PhoenixVault {
    /// Return the value held for this scope in the current app's data directory.
    pub async fn load(scope: String) -> Result<Option<String>, String> {
        #[cfg(any(windows, target_os = "linux", target_os = "macos"))]
        {
            let entry = entry::Entry::current(&scope)?;
            blocking(move || entry.load())
                .await
                .map_err(|_| "本机凭据保护服务不可用".to_owned())?
        }
        #[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
        {
            let _ = scope;
            Err("当前平台仅支持临时登录".into())
        }
    }

    /// Encrypt and replace a single entry. Resolve only after writing it to disk.
    pub async fn save(scope: String, plaintext: String) -> Result<(), String> {
        #[cfg(any(windows, target_os = "linux", target_os = "macos"))]
        {
            let entry = entry::Entry::current(&scope)?;
            blocking(move || entry.save(plaintext))
                .await
                .map_err(|_| "本机凭据保护服务不可用".to_owned())?
        }
        #[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
        {
            let _ = (scope, plaintext);
            Err("当前平台仅支持临时登录".into())
        }
    }

    /// Remove this entry, including when the protected contents are unreadable.
    pub async fn clear(scope: String) -> Result<(), String> {
        #[cfg(any(windows, target_os = "linux", target_os = "macos"))]
        {
            let entry = entry::Entry::current(&scope)?;
            blocking(move || entry.clear())
                .await
                .map_err(|_| "本机凭据保护服务不可用".to_owned())?
        }
        #[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
        {
            let _ = scope;
            Err("当前平台仅支持临时登录".into())
        }
    }
}
