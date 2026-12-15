// SPDX-License-Identifier: Apache-2.0

//! The system holds one random key per app data directory. Large drafts stay
//! in authenticated files, bound to the directory, site, profile and user.

use chacha20poly1305::{
    KeyInit, XChaCha20Poly1305, XNonce,
    aead::{Aead, Payload},
};
use sha2::{Digest, Sha256};
use std::{fs, io::ErrorKind, path::Path, sync::Mutex};
use zeroize::{Zeroize, Zeroizing};

const SERVICE: &str = "cafe.stellasora.camp.phoenix.vault.v1";
const UNAVAILABLE: &str = "系统密钥库不可用或访问被拒绝";
const MISSING: &str = "系统密钥库中缺少本机加密密钥";
const INVALID: &str = "无法解密本机数据";
const ENCRYPT_ERROR: &str = "无法加密本机数据";
type Secret = Zeroizing<Vec<u8>>;

fn new_key(directory: Option<&Path>) -> Result<Secret, String> {
    // A missing key for existing records may indicate a different keyring.
    // Never silently replace it, even when the first attempted write is new.
    let directory = directory.ok_or(MISSING)?;
    match fs::read_dir(directory) {
        Ok(entries) => {
            for entry in entries {
                if entry.map_err(|_| UNAVAILABLE)?.path().extension() == Some("dat".as_ref()) {
                    return Err(MISSING.into());
                }
            }
        }
        Err(error) if error.kind() == ErrorKind::NotFound => {}
        Err(_) => return Err(UNAVAILABLE.into()),
    }
    let mut key = Zeroizing::new(vec![0; 32]);
    getrandom::fill(&mut key).map_err(|_| ENCRYPT_ERROR)?;
    Ok(key)
}

#[cfg(target_os = "linux")]
fn platform_key(account: &str, create_in: Option<&Path>) -> Result<Secret, String> {
    use secret_service::{EncryptionType, blocking::SecretService};
    use std::collections::HashMap;

    let service = SecretService::connect(EncryptionType::Dh).map_err(|_| UNAVAILABLE)?;
    let collection = service.get_default_collection().map_err(|_| UNAVAILABLE)?;
    collection.ensure_unlocked().map_err(|_| UNAVAILABLE)?;
    let attributes = HashMap::from([("application", SERVICE), ("profile", account)]);
    let items = collection
        .search_items(attributes.clone())
        .map_err(|_| UNAVAILABLE)?;
    match items.as_slice() {
        [item] => {
            item.ensure_unlocked().map_err(|_| UNAVAILABLE)?;
            Ok(Zeroizing::new(item.get_secret().map_err(|_| UNAVAILABLE)?))
        }
        [] => {
            let key = new_key(create_in)?;
            collection
                .create_item(
                    "旅人营地 Phoenix",
                    attributes,
                    &key,
                    false,
                    "application/octet-stream",
                )
                .map_err(|_| UNAVAILABLE)?;
            Ok(key)
        }
        _ => Err(UNAVAILABLE.into()),
    }
}

#[cfg(target_os = "macos")]
fn platform_key(account: &str, create_in: Option<&Path>) -> Result<Secret, String> {
    use security_framework::passwords::{PasswordOptions, generic_password, set_generic_password};
    use security_framework_sys::base::errSecItemNotFound;

    let options = PasswordOptions::new_generic_password(SERVICE, account);
    match generic_password(options) {
        Ok(key) => Ok(Zeroizing::new(key)),
        Err(error) if error.code() == errSecItemNotFound => {
            let key = new_key(create_in)?;
            set_generic_password(SERVICE, account, &key).map_err(|_| UNAVAILABLE)?;
            Ok(key)
        }
        Err(_) => Err(UNAVAILABLE.into()),
    }
}

fn cipher(directory: &Path, create: bool) -> Result<XChaCha20Poly1305, String> {
    // Concurrent session and draft writes must agree on the first key.
    // Look it up again on each operation so a locked keyring takes effect.
    static ACCESS: Mutex<()> = Mutex::new(());
    let _guard = ACCESS.lock().map_err(|_| UNAVAILABLE)?;
    let account: String = Sha256::digest(directory.as_os_str().as_encoded_bytes())
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    let key = platform_key(&account, create.then_some(directory))?;
    XChaCha20Poly1305::new_from_slice(&key).map_err(|_| UNAVAILABLE.into())
}

pub fn seal(directory: &Path, context: &str, plaintext: String) -> Result<Vec<u8>, String> {
    let plaintext = Zeroizing::new(plaintext);
    encrypt(&cipher(directory, true)?, context, &plaintext)
}

pub fn unseal(directory: &Path, context: &str, bytes: &[u8]) -> Result<String, String> {
    decrypt(&cipher(directory, false)?, context, bytes)
}

fn encrypt(cipher: &XChaCha20Poly1305, context: &str, plaintext: &str) -> Result<Vec<u8>, String> {
    let mut nonce = XNonce::default();
    getrandom::fill(nonce.as_mut_slice()).map_err(|_| ENCRYPT_ERROR)?;
    let payload = Payload {
        msg: plaintext.as_bytes(),
        aad: context.as_bytes(),
    };
    let encrypted = cipher.encrypt(&nonce, payload).map_err(|_| ENCRYPT_ERROR)?;
    Ok([nonce.as_slice(), &encrypted].concat())
}

fn decrypt(cipher: &XChaCha20Poly1305, context: &str, bytes: &[u8]) -> Result<String, String> {
    let (nonce, msg) = bytes.split_at_checked(24).ok_or(INVALID)?;
    let nonce = XNonce::try_from(nonce).map_err(|_| INVALID)?;
    let payload = Payload {
        msg,
        aad: context.as_bytes(),
    };
    let plain = cipher.decrypt(&nonce, payload).map_err(|_| INVALID)?;
    String::from_utf8(plain).map_err(|e| {
        e.into_bytes().zeroize();
        INVALID.into()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn records_reject_tampering_wrong_keys_and_cross_account_copies() {
        let cipher = XChaCha20Poly1305::new_from_slice(&[1; 32]).unwrap();
        let other = XChaCha20Poly1305::new_from_slice(&[2; 32]).unwrap();
        let draft = "测试草稿 🌟".repeat(4096);
        let mut sealed = encrypt(&cipher, "first", &draft).unwrap();
        assert_ne!(sealed, encrypt(&cipher, "first", &draft).unwrap());
        assert_eq!(decrypt(&cipher, "first", &sealed).unwrap(), draft);
        assert!(decrypt(&other, "first", &sealed).is_err());
        assert!(decrypt(&cipher, "second", &sealed).is_err());
        assert!(decrypt(&cipher, "first", &sealed[..16]).is_err());
        sealed[25] ^= 1;
        assert!(decrypt(&cipher, "first", &sealed).is_err());
    }

    #[test]
    fn missing_keys_cannot_be_replaced_during_load_or_over_existing_records() {
        let dir =
            std::env::temp_dir().join(format!("phoenix-vault-{}-missing", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let record = dir.join("protected.dat");
        fs::write(&record, [1]).unwrap();
        assert!(new_key(None).is_err());
        assert!(new_key(Some(&dir)).is_err());
        fs::remove_file(record).unwrap();
        assert_eq!(new_key(Some(&dir)).unwrap().len(), 32);
        fs::remove_dir(dir).unwrap();
    }
}
