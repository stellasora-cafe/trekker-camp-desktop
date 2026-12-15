// SPDX-License-Identifier: Apache-2.0

use std::{ptr, slice};

use windows_sys::Win32::{
    Foundation::LocalFree,
    Security::Cryptography::{
        CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN, CryptProtectData, CryptUnprotectData,
    },
};
use zeroize::{Zeroize, Zeroizing};

const INVALID_ENTRY: &str = "无法读取当前用户的本机加密数据";

fn blob(bytes: &[u8]) -> Result<CRYPT_INTEGER_BLOB, String> {
    Ok(CRYPT_INTEGER_BLOB {
        cbData: bytes.len().try_into().map_err(|_| "本机数据过大")?,
        pbData: bytes.as_ptr().cast_mut(),
    })
}

fn transform(scope: &str, input: &[u8], encrypt: bool) -> Result<Vec<u8>, String> {
    if scope.is_empty() || input.is_empty() {
        return Err(INVALID_ENTRY.into());
    }
    let context = format!("cafe.stellasora.camp.phoenix\0{scope}");
    let entropy = blob(context.as_bytes())?;
    let data = blob(input)?;
    let mut output = CRYPT_INTEGER_BLOB::default();

    // SAFETY: The two input buffers live through these synchronous calls.
    // DPAPI reads both buffers and allocates the output with LocalAlloc.
    let ok = unsafe {
        if encrypt {
            CryptProtectData(
                &data,
                ptr::null(),
                &entropy,
                ptr::null(),
                ptr::null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        } else {
            CryptUnprotectData(
                &data,
                ptr::null_mut(),
                &entropy,
                ptr::null(),
                ptr::null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        }
    };
    if ok == 0 || output.pbData.is_null() {
        return Err(if encrypt {
            "Windows 无法保护本机数据"
        } else {
            INVALID_ENTRY
        }
        .into());
    }

    // SAFETY: A successful call hands us exclusive ownership of cbData bytes.
    // Copy the result once, wipe DPAPI's buffer, then release it with LocalFree.
    unsafe {
        let bytes = slice::from_raw_parts_mut(output.pbData, output.cbData as usize);
        let owned = bytes.to_vec();
        bytes.zeroize();
        LocalFree(output.pbData.cast());
        Ok(owned)
    }
}

pub fn seal(scope: &str, plaintext: String) -> Result<Vec<u8>, String> {
    let plaintext = Zeroizing::new(plaintext);
    transform(scope, plaintext.as_bytes(), true)
}

pub fn unseal(scope: &str, ciphertext: &[u8]) -> Result<String, String> {
    let data = transform(scope, ciphertext, false)?;
    String::from_utf8(data).map_err(|err| {
        err.into_bytes().zeroize();
        INVALID_ENTRY.into()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trip_and_isolation() {
        let value = "回复草稿 🌠\n第二行";
        let sealed = seal("profile-a:site-a:user-a", value.into()).unwrap();
        assert_eq!(unseal("profile-a:site-a:user-a", &sealed).unwrap(), value);
        assert_ne!(
            sealed,
            seal("profile-a:site-a:user-a", value.into()).unwrap()
        );
        for other in [
            "profile-b:site-a:user-a",
            "profile-a:site-b:user-a",
            "profile-a:site-a:user-b",
        ] {
            assert!(unseal(other, &sealed).is_err());
        }
    }

    #[test]
    fn rejects_corrupt_or_empty_records() {
        assert!(seal("session", String::new()).is_err());
        assert!(seal("", "value".into()).is_err());
        assert!(unseal("session", b"invalid!").is_err());
        let mut damaged = seal("session", "device-session-sample".into()).unwrap();
        damaged.truncate(damaged.len() / 2);
        assert!(unseal("session", &damaged).is_err());
    }
}
