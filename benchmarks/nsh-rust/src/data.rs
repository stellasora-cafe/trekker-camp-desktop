// SPDX-License-Identifier: Apache-2.0

use serde::Deserialize;
use std::{
    collections::HashMap,
    env, fs,
    io::{Error, ErrorKind, Result},
    path::{Component, Path, PathBuf},
    sync::OnceLock,
    time::Duration,
};

use url::Url;

#[derive(Debug, Deserialize)]
pub struct Note {
    pub id: String,
    pub name: String,
    pub username: String,
    pub avatar: String,
    pub text: String,
    pub emoji: String,
    pub media: String,
    pub time: String,
    pub replies: u32,
    pub renotes: u32,
    pub reactions: u32,
}

pub struct Run {
    pub directory: PathBuf,
    pub idle: Duration,
    pub scroll: Duration,
    pub settle: Duration,
    pub speed: f64,
    pub span: f64,
    pub clear: bool,
}

pub struct Scenario {
    pub width: i32,
    pub height: i32,
    pub rows: Vec<Note>,
    pub assets: HashMap<String, String>,
    pub run: Option<Run>,
}

static DATA: OnceLock<Scenario> = OnceLock::new();

pub fn scenario() -> &'static Scenario {
    DATA.get()
        .expect("the host loads the scene before creating the window")
}

fn option<T: std::str::FromStr>(key: &str, default: T) -> Result<T> {
    match env::var(key) {
        Ok(value) => value
            .parse()
            .map_err(|_| Error::new(ErrorKind::InvalidInput, key.to_owned())),
        Err(_) => Ok(default),
    }
}

fn local_uri(folder: &Path, name: &str) -> Result<String> {
    let resource = Path::new(name);
    if resource
        .components()
        .any(|part| !matches!(part, Component::Normal(_)))
    {
        return Err(Error::new(ErrorKind::InvalidInput, name.to_owned()));
    }
    let path = folder.join(resource);
    if !path.is_file() {
        return Err(Error::new(ErrorKind::NotFound, path.display().to_string()));
    }
    Url::from_file_path(&path)
        .map(String::from)
        .map_err(|_| Error::new(ErrorKind::InvalidInput, path.display().to_string()))
}

pub fn load() -> Result<(Vec<u8>, Vec<u8>)> {
    let folder = env::var_os("PHOENIX_INPUT")
        .ok_or_else(|| Error::new(ErrorKind::InvalidInput, "PHOENIX_INPUT"))?;
    let folder = std::path::absolute(folder)?;
    let rows: Vec<Note> = serde_json::from_slice(&fs::read(folder.join("notes.json"))?)?;
    if rows.is_empty() {
        return Err(Error::new(
            ErrorKind::InvalidData,
            "notes.json must contain at least one note",
        ));
    }
    // Keep only one file URI per asset. NSH schedules decoding when a recycled row needs it.
    let mut assets = HashMap::new();
    for row in &rows {
        for name in [&row.avatar, &row.emoji, &row.media] {
            if !name.is_empty() && !assets.contains_key(name) {
                assets.insert(name.clone(), local_uri(&folder, name)?);
            }
        }
    }

    let run = if let Some(directory) = env::var_os("PHOENIX_RUN") {
        let span: f64 = option("PHOENIX_SPAN", 60_000.)?;
        if span <= 0. || !span.is_finite() {
            return Err(Error::new(ErrorKind::InvalidInput, "PHOENIX_SPAN"));
        }
        Some(Run {
            directory: directory.into(),
            idle: Duration::from_millis(option("PHOENIX_IDLE_MS", 10_000)?),
            scroll: Duration::from_millis(option("PHOENIX_SCROLL_MS", 30_000)?),
            settle: Duration::from_millis(option("PHOENIX_SETTLE_MS", 12_000)?),
            speed: option("PHOENIX_SPEED", 1200.0)?,
            span,
            clear: env::var_os("PHOENIX_CLEAR").is_some_and(|v| v == "1"),
        })
    } else {
        None
    };

    let fonts = (
        fs::read(folder.join("MiSans-Regular.ttf"))?,
        fs::read(folder.join("MiSans-Bold.ttf"))?,
    );
    let data = Scenario {
        width: option("PHOENIX_WIDTH", 1440)?,
        height: option("PHOENIX_HEIGHT", 900)?,
        rows,
        assets,
        run,
    };
    DATA.set(data)
        .map_err(|_| Error::other("the scene is already loaded"))?;
    Ok(fonts)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn relative_assets_stay_in_the_scene() {
        assert_eq!(
            local_uri(Path::new("."), "../avatar.png")
                .unwrap_err()
                .kind(),
            ErrorKind::InvalidInput
        );
        assert_eq!(
            local_uri(Path::new("."), "/avatar.png").unwrap_err().kind(),
            ErrorKind::InvalidInput
        );
        let uri = local_uri(&env::current_dir().unwrap(), "Cargo.toml").unwrap();
        assert!(uri.starts_with("file:///"));
        assert!(uri.ends_with("/Cargo.toml"));
    }
}
