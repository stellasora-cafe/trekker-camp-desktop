// SPDX-License-Identifier: Apache-2.0

use std::{
    borrow::Cow,
    collections::{HashMap, HashSet},
    env, fs,
    path::{Component, Path, PathBuf},
    sync::Arc,
};

use anyhow::{Context, Result, ensure};
use gpui::{Pixels, SharedString, Size, px, size};
use serde::Deserialize;

use crate::measure::{Run, setting};

#[derive(Deserialize)]
struct Record {
    id: String,
    name: String,
    username: String,
    avatar: String,
    text: String,
    emoji: String,
    media: String,
    time: String,
    replies: u32,
    renotes: u32,
    reactions: u32,
}

pub struct Note {
    pub id: SharedString,
    pub name: SharedString,
    pub handle: SharedString,
    pub avatar: Arc<Path>,
    pub text: SharedString,
    pub emoji: Option<Arc<Path>>,
    pub media: Option<Arc<Path>>,
    pub time: SharedString,
    pub counts: [u32; 3],
}

pub struct Input {
    pub notes: Vec<Note>,
    pub fonts: Vec<Cow<'static, [u8]>>,
    pub viewport: Size<Pixels>,
    pub run: Option<Run>,
}

fn parse_notes(root: &Path, json: &[u8]) -> Result<Vec<Note>> {
    let data = serde_json::from_slice::<Vec<Record>>(json)?;
    ensure!(!data.is_empty(), "No notes in the fixture");
    let mut notes = Vec::with_capacity(data.len());
    let mut seen = HashSet::new();
    let mut paths = HashMap::<String, Arc<Path>>::new();
    let mut path = |name: String| -> Result<Option<Arc<Path>>> {
        if name.is_empty() {
            return Ok(None);
        }
        if let Some(known) = paths.get(&name) {
            return Ok(Some(known.clone()));
        }
        ensure!(
            Path::new(&name)
                .components()
                .all(|part| matches!(part, Component::Normal(_))),
            "Expected a relative resource path, got {name}"
        );
        let resource: Arc<Path> = root.join(&name).into();
        paths.insert(name, resource.clone());
        Ok(Some(resource))
    };

    for record in data {
        ensure!(
            seen.insert(record.id.clone()),
            "Duplicate note {}",
            record.id
        );
        notes.push(Note {
            id: record.id.into(),
            name: record.name.into(),
            handle: format!("@{}", record.username).into(),
            avatar: path(record.avatar)?.context("Missing avatar path")?,
            text: record.text.into(),
            emoji: path(record.emoji)?,
            media: path(record.media)?,
            time: record.time.into(),
            counts: [record.replies, record.renotes, record.reactions],
        });
    }
    Ok(notes)
}

impl Input {
    pub fn load() -> Result<Self> {
        let root = PathBuf::from(
            env::var_os("PHOENIX_INPUT").context("Set PHOENIX_INPUT to the fixture directory")?,
        );
        let width = setting("PHOENIX_WIDTH", 1440_u32)?;
        let height = setting("PHOENIX_HEIGHT", 900_u32)?;
        ensure!(width >= 480 && height >= 360, "Viewport is too small");
        let notes = parse_notes(
            &root,
            &fs::read(root.join("notes.json")).context("Cannot read notes.json")?,
        )?;
        let mut fonts = Vec::new();
        for file in ["MiSans-Regular.ttf", "MiSans-Bold.ttf"] {
            let bytes = fs::read(root.join(file)).with_context(|| format!("Cannot read {file}"))?;
            fonts.push(Cow::Owned(bytes));
        }
        Ok(Self {
            notes,
            fonts,
            viewport: size(px(width as f32), px(height as f32)),
            run: Run::load()?,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ROW: &str = r#"{"id":"post","name":"小青","username":"ao","avatar":"avatars/a.png","text":"叶子\nはっぱ","emoji":"emoji/star.png","media":"","time":"1分钟前","replies":3,"renotes":2,"reactions":1}"#;

    #[test]
    fn preserves_text_and_shares_identical_resources() {
        let two = format!("[{},{}]", ROW, ROW.replace("post", "second"));
        let notes = parse_notes(Path::new("fixture"), two.as_bytes()).unwrap();
        assert_eq!(notes[0].text.as_ref(), "叶子\nはっぱ");
        assert_eq!(notes[0].counts, [3, 2, 1]);
        assert!(notes[0].media.is_none());
        assert!(Arc::ptr_eq(&notes[0].avatar, &notes[1].avatar));
    }

    #[test]
    fn rejects_duplicate_ids_and_external_paths() {
        let duplicate = format!("[{ROW},{ROW}]");
        assert!(parse_notes(Path::new("fixture"), duplicate.as_bytes()).is_err());
        let external = format!("[{ROW}]").replace("avatars/", "../");
        assert!(parse_notes(Path::new("fixture"), external.as_bytes()).is_err());
    }
}
