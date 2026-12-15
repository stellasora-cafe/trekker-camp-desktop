// SPDX-License-Identifier: Apache-2.0

use nsh_core::prelude::*;

/// Export display preferences to a file chosen by the account owner.
#[module]
pub struct PhoenixProfiles;

#[module]
impl PhoenixProfiles {
    /// Offer the Web preference file in the system's save dialog. The JS
    /// caller can suggest a file name, never a write destination.
    pub async fn save(file_name: String, contents: String) -> Result<bool, String> {
        #[cfg(any(windows, target_os = "linux", target_os = "macos"))]
        {
            if !file_name.ends_with(".misskeypreferences")
                || file_name.contains(['/', '\\', ':', '\0'])
            {
                return Err("文件名无效".into());
            }
            let Some(file) = rfd::AsyncFileDialog::new()
                .set_file_name(file_name)
                .add_filter("设置的配置文件", &["misskeypreferences"])
                .save_file()
                .await
            else {
                return Ok(false);
            };
            file.write(contents.as_bytes())
                .await
                .map_err(|_| "无法写入文件".to_owned())?;
            Ok(true)
        }
        #[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
        {
            let _ = (file_name, contents);
            Err("当前平台不支持文件导出".into())
        }
    }
}
