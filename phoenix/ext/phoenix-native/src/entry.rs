// SPDX-License-Identifier: Apache-2.0

#[cfg(windows)]
use crate::dpapi;
#[cfg(any(target_os = "linux", target_os = "macos"))]
use crate::system_vault;
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
};

const NO_STORAGE: &str = "本机数据目录不可用";
const READ_ERROR: &str = "无法读取本机加密数据";
const WRITE_ERROR: &str = "无法保存本机加密数据";
const CLEAR_ERROR: &str = "无法删除本机加密数据";

pub struct Entry {
    directory: PathBuf,
    path: PathBuf,
    context: String,
}

impl Entry {
    pub fn current(scope: &str) -> Result<Self, String> {
        let root = nsh_core::data_dir().ok_or(NO_STORAGE)?;
        Self::in_directory(&root, scope)
    }

    fn in_directory(root: &Path, scope: &str) -> Result<Self, String> {
        if scope.is_empty() || !root.is_absolute() {
            return Err(NO_STORAGE.into());
        }
        // Resolve the directory in the host. The JS key only selects a fixed-width
        // filename in this vault, never a path or an extension supplied by the caller.
        let directory = root.join("phoenix-vault");
        let name: String = Sha256::digest(scope.as_bytes())
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect();
        let context = format!("{}\0{scope}", directory.display());
        Ok(Self {
            path: directory.join(name).with_extension("dat"),
            directory,
            context,
        })
    }

    pub fn load(&self) -> Result<Option<String>, String> {
        match fs::read(&self.path) {
            #[cfg(windows)]
            Ok(bytes) => dpapi::unseal(&self.context, &bytes).map(Some),
            #[cfg(any(target_os = "linux", target_os = "macos"))]
            Ok(bytes) => system_vault::unseal(&self.directory, &self.context, &bytes).map(Some),
            Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
            Err(_) => Err(READ_ERROR.into()),
        }
    }

    pub fn save(&self, plaintext: String) -> Result<(), String> {
        #[cfg(windows)]
        let sealed = dpapi::seal(&self.context, plaintext)?;
        #[cfg(any(target_os = "linux", target_os = "macos"))]
        let sealed = system_vault::seal(&self.directory, &self.context, plaintext)?;
        fs::create_dir_all(&self.directory).map_err(|_| WRITE_ERROR)?;
        let temporary = self.path.with_extension("tmp");
        let write = || -> std::io::Result<()> {
            let mut file = File::create(&temporary)?;
            file.write_all(&sealed)?;
            file.sync_all()?;
            drop(file);
            fs::rename(&temporary, &self.path)
        };
        if write().is_err() {
            let _ = fs::remove_file(temporary);
            return Err(WRITE_ERROR.into());
        }
        Ok(())
    }

    pub fn clear(&self) -> Result<(), String> {
        // A process stopped during a save can leave a protected temporary record.
        for path in [&self.path, &self.path.with_extension("tmp")] {
            match fs::remove_file(path) {
                Ok(()) => {}
                Err(e) if e.kind() == ErrorKind::NotFound => {}
                Err(_) => return Err(CLEAR_ERROR.into()),
            }
        }
        Ok(())
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    use std::os::windows::fs::OpenOptionsExt;

    fn scratch(label: &str) -> PathBuf {
        let root =
            std::env::temp_dir().join(format!("phoenix-vault-{}-{label}", std::process::id()));
        fs::create_dir(&root).unwrap();
        root
    }

    #[test]
    fn scopes_cannot_redirect_paths_or_move_data_between_profiles() {
        let root = scratch("first");
        let other = scratch("second");
        let key = r"..\..\session:1";
        let entry = Entry::in_directory(&root, key).unwrap();
        let copied = Entry::in_directory(&other, key).unwrap();
        let value = "会话与草稿 🌠";
        assert_eq!(entry.path.parent().unwrap(), root.join("phoenix-vault"));
        assert_eq!(entry.load().unwrap(), None);
        entry.save(value.into()).unwrap();
        let reopened = Entry::in_directory(&root, key).unwrap();
        assert_eq!(reopened.load().unwrap().as_deref(), Some(value));
        let bytes = fs::read(&entry.path).unwrap();
        assert!(
            !bytes
                .windows(value.len())
                .any(|part| part == value.as_bytes())
        );
        fs::create_dir(&copied.directory).unwrap();
        fs::write(&copied.path, bytes).unwrap();
        assert!(copied.load().is_err());
        for (item, root) in [(entry, root), (copied, other)] {
            item.clear().unwrap();
            item.clear().unwrap();
            fs::remove_dir(&item.directory).unwrap();
            fs::remove_dir(root).unwrap();
        }
    }

    #[test]
    fn a_failed_replacement_keeps_the_last_saved_draft() {
        let root = scratch("locked");
        let entry = Entry::in_directory(&root, "draft").unwrap();
        entry.save("first".into()).unwrap();
        entry.save("second".into()).unwrap();
        let lock = File::options()
            .read(true)
            .share_mode(0)
            .open(&entry.path)
            .unwrap();
        assert_eq!(entry.load().unwrap_err(), READ_ERROR);
        assert_eq!(entry.save("third".into()).unwrap_err(), WRITE_ERROR);
        assert_eq!(entry.clear().unwrap_err(), CLEAR_ERROR);
        drop(lock);
        assert_eq!(entry.load().unwrap().as_deref(), Some("second"));
        let temporary = entry.path.with_extension("tmp");
        assert!(!temporary.exists());
        fs::copy(&entry.path, &temporary).unwrap();
        entry.clear().unwrap();
        assert!(!temporary.exists());
        fs::remove_dir(&entry.directory).unwrap();
        fs::remove_dir(root).unwrap();
    }
}
