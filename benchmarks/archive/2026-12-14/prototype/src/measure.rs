// SPDX-License-Identifier: Apache-2.0

use std::{
    collections::VecDeque,
    env, fs,
    io::{BufWriter, Write},
    path::PathBuf,
    str::FromStr,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use anyhow::{Context, Result, ensure};
use gpui::{ListOffset, Pixels, Size};
use serde_json::json;

use crate::media::MediaStats;

pub fn setting<T: FromStr>(name: &str, default: T) -> Result<T> {
    match env::var(name) {
        Ok(value) => value
            .parse()
            .map_err(|_| anyhow::anyhow!("Invalid {name}: {value}")),
        Err(env::VarError::NotPresent) => Ok(default),
        Err(error) => Err(error.into()),
    }
}

fn unix_ms() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_millis()
}

fn position(seconds: f64, speed: f64, span: f64) -> f32 {
    let period = span * 2.0;
    let phase = seconds * speed % period;
    phase.min(period - phase) as f32
}

struct Frame {
    ms: f64,
    target: f32,
    first: usize,
    offset: f32,
}

#[derive(Default)]
struct Samples {
    rows: VecDeque<Frame>,
    count: u64,
    max_first: usize,
    bounded: bool,
}

impl Samples {
    const LIMIT: usize = 8192;

    fn new(scroll: Duration) -> Self {
        let bounded = scroll > Duration::from_secs(120);
        Self {
            rows: VecDeque::with_capacity(if bounded { Self::LIMIT } else { 0 }),
            bounded,
            ..Self::default()
        }
    }

    fn add(&mut self, row: Frame) {
        if self.bounded && self.rows.len() == Self::LIMIT {
            self.rows.pop_front();
        }
        self.count += 1;
        self.max_first = self.max_first.max(row.first);
        self.rows.push_back(row);
    }
}

pub struct Run {
    directory: PathBuf,
    pub clear: bool,
    idle: Duration,
    scroll: Duration,
    settle: Duration,
    speed: f64,
    span: f64,
    start: Instant,
    frames: Samples,
    pub observed_paints: usize,
    pub text_paints: usize,
}

impl Run {
    pub fn load() -> Result<Option<Self>> {
        let Some(directory) = env::var_os("PHOENIX_RUN").map(PathBuf::from) else {
            return Ok(None);
        };
        ensure!(
            directory.is_dir(),
            "PHOENIX_RUN must be an existing directory"
        );
        let speed = setting("PHOENIX_SPEED", 1200.0_f64)?;
        ensure!(speed.is_finite() && speed >= 0.0, "Invalid PHOENIX_SPEED");
        let span = setting("PHOENIX_SPAN", 60_000.0_f64)?;
        ensure!(span.is_finite() && span > 0.0, "Invalid PHOENIX_SPAN");
        let scroll = Duration::from_millis(setting("PHOENIX_SCROLL_MS", 30_000_u64)?);
        Ok(Some(Self {
            directory,
            clear: setting("PHOENIX_CLEAR", 0_u8)? == 1,
            idle: Duration::from_millis(setting("PHOENIX_IDLE_MS", 10_000_u64)?),
            scroll,
            settle: Duration::from_millis(setting("PHOENIX_SETTLE_MS", 12_000_u64)?),
            speed,
            span,
            start: Instant::now(),
            frames: Samples::new(scroll),
            observed_paints: 0,
            text_paints: 0,
        }))
    }

    fn publish(&self, name: &str, content: serde_json::Value) -> Result<()> {
        let tmp = self.directory.join(format!("{name}.part"));
        fs::write(&tmp, serde_json::to_vec(&content)?)?;
        fs::rename(&tmp, self.directory.join(name)).with_context(|| format!("Writing {name}"))
    }

    pub fn ready(&mut self, viewport: Size<Pixels>, scale: f32, total: usize) -> Result<Duration> {
        self.start = Instant::now();
        self.publish(
            "ready.json",
            json!({
                "ready_ms": unix_ms(), "width": f32::from(viewport.width),
                "height": f32::from(viewport.height), "rows": total, "scale": scale,
            }),
        )?;
        Ok(self.idle.saturating_sub(self.start.elapsed()))
    }

    /// The position belongs to the last completed layout. The requested delta is
    /// for the frame about to be drawn. These have separate columns on purpose.
    pub fn advance(&mut self, first: ListOffset) -> (f32, bool) {
        let elapsed = self.start.elapsed().saturating_sub(self.idle);
        let target = position(
            elapsed.min(self.scroll).as_secs_f64(),
            self.speed,
            self.span,
        );
        let distance = target
            - self
                .frames
                .rows
                .back()
                .map(|frame| frame.target)
                .unwrap_or(0.0);
        self.frames.add(Frame {
            ms: elapsed.as_secs_f64() * 1_000.0,
            target,
            first: first.item_ix,
            offset: first.offset_in_item.into(),
        });
        (distance, elapsed >= self.scroll)
    }

    pub fn record(&self) -> Result<Duration> {
        let writer = |name: &str| fs::File::create(self.directory.join(name)).map(BufWriter::new);
        let mut frames = writer("frames.csv")?;
        let mut visible = writer("visible.csv")?;
        writeln!(frames, "elapsed_ms,offset_px")?;
        writeln!(visible, "elapsed_ms,first_row,offset_in_row_px")?;
        for frame in &self.frames.rows {
            writeln!(frames, "{:.4},{:.3}", frame.ms, frame.target)?;
            writeln!(
                visible,
                "{:.4},{},{:.3}",
                frame.ms, frame.first, frame.offset
            )?;
        }
        frames.flush()?;
        visible.flush()?;
        Ok((self.idle + self.scroll + self.settle).saturating_sub(self.start.elapsed()))
    }

    pub fn done(&self, top: ListOffset, media: &MediaStats, rendered: usize) -> Result<()> {
        self.publish(
            "done.json",
            json!({
                "done_ms": unix_ms(), "frames": self.frames.count, "frames_saved": self.frames.rows.len(),
                "first_row": top.item_ix, "max_first_row": self.frames.max_first.max(top.item_ix),
                "rows_built": rendered, "observed_paints": self.observed_paints,
                "text_only_paints": self.text_paints, "media": media,
            }),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn monotonic_time_reverses_without_overshoot() {
        assert_eq!(position(0.0, 1200.0, 60_000.0), 0.0);
        assert_eq!(position(49.5, 1200.0, 60_000.0), 59_400.0);
        assert_eq!(position(50.0, 1200.0, 60_000.0), 60_000.0);
        assert_eq!(position(51.25, 1200.0, 60_000.0), 58_500.0);
        assert_eq!(position(101.0, 1200.0, 60_000.0), 1200.0);
        assert_eq!(position(345.0, 1000.0, 344_000.0), 343_000.0);
    }

    #[test]
    fn long_runs_keep_a_fixed_tail_and_the_global_peak() {
        let mut tail = Samples::new(Duration::from_millis(120_001));
        let mut short = Samples::new(Duration::from_secs(120));
        for i in 0..18_000 {
            for buffer in [&mut tail, &mut short] {
                buffer.add(Frame {
                    ms: i as f64,
                    first: 18_000 - i,
                    target: 0.,
                    offset: 0.,
                });
            }
        }
        assert_eq!(short.rows.len(), 18_000);
        assert_eq!(tail.rows.capacity(), Samples::LIMIT);
        assert_eq!(tail.rows.len(), Samples::LIMIT);
        assert_eq!(tail.count, 18_000);
        assert_eq!(tail.max_first, 18_000);
        assert_eq!(tail.rows.front().unwrap().ms, 9_808.0);
        assert_eq!(tail.rows.back().unwrap().ms, 17_999.0);
        assert!(
            tail.rows
                .iter()
                .zip(tail.rows.iter().skip(1))
                .all(|(a, b)| a.ms < b.ms)
        );
    }
}
