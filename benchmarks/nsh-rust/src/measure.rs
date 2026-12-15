// SPDX-License-Identifier: Apache-2.0

use crate::data::{Run, scenario};
use nsh_core::{element::desktop, prelude::*};
use serde_json::json;
use std::{
    cell::Cell,
    collections::VecDeque,
    fs,
    io::{BufWriter, Result, Write},
    rc::Rc,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

const TAIL: usize = 8192;

struct Frames {
    samples: VecDeque<(f64, f64)>,
    total: usize,
    capped: bool,
}

impl Frames {
    fn new(duration: Duration) -> Self {
        let capped = duration > Duration::from_secs(120);
        Self {
            samples: VecDeque::with_capacity(if capped { TAIL } else { 0 }),
            total: 0,
            capped,
        }
    }

    fn push(&mut self, elapsed: Duration, offset: f64) {
        if self.capped && self.samples.len() == TAIL {
            self.samples.pop_front();
        }
        self.samples
            .push_back((elapsed.as_secs_f64() * 1_000., offset));
        self.total += 1;
    }
}

#[derive(Default)]
pub struct Observations {
    pub viewport: Cell<(f32, f32)>,
    pub slots: Cell<usize>,
    pub visible_changes: Cell<usize>,
    pub first_visible: Cell<(usize, usize)>,
    pub last_visible: Cell<(usize, usize)>,
    pub max_visible: Cell<usize>,
    pub loads: Cell<u32>,
    pub media_loads: Cell<u32>,
    pub errors: Cell<u32>,
    pub max_offset: Cell<f32>,
    pub offset: Cell<f32>,
    pub composition_changes: Cell<u32>,
    pub committed_chars: Cell<usize>,
}

impl Observations {
    pub fn visible(&self, items: &ViewableItems) {
        let range = items.indices();
        if range.is_empty() {
            return;
        }
        let current = (*range.start(), *range.end());
        if self.visible_changes.get() == 0 {
            self.first_visible.set(current);
        }
        self.visible_changes.update(|n| n + 1);
        self.last_visible.set(current);
        self.max_visible.update(|old| old.max(current.1));
    }
}

fn unix_ms() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
}

fn projected(elapsed: Duration, speed: f64, span: f64) -> f64 {
    let cycle = 2. * span;
    let phase = (elapsed.as_secs_f64() * speed) % cycle;
    phase.min(cycle - phase)
}

fn mark(run: &Run, name: &str, value: serde_json::Value) -> Result<()> {
    let path = run.directory.join(name);
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, serde_json::to_vec(&value)?)?;
    fs::rename(&tmp, &path)
}

async fn measure(
    run: &'static Run,
    list: ElementRef,
    images: Signal<bool>,
    stats: Rc<Observations>,
) -> Result<()> {
    let mounted = Instant::now();
    while stats.visible_changes.get() == 0 || stats.viewport.get().0 == 0. {
        if mounted.elapsed() > Duration::from_secs(10) {
            return Err(std::io::Error::other("no viewable rows after mount"));
        }
        next_frame().await;
    }
    // A viewability report follows layout. Wait until the next display frame
    // before telling the harness that a real first viewport has been built.
    next_frame().await;
    let (width, height) = stats.viewport.get();
    let ready = Instant::now();
    mark(
        run,
        "ready.json",
        json!({
            "ready_ms": unix_ms(), "width": width, "height": height, "rows": scenario().rows.len(),
            "first_visible": stats.first_visible.get(), "image_loads": stats.media_loads.get(),
            "total_image_loads": stats.loads.get(), "font": "MiSans",
            "scale": pixel_ratio(),
        }),
    )?;
    timer(run.idle.saturating_sub(ready.elapsed())).await;

    let mut frames = Frames::new(run.scroll);
    let start = Instant::now();
    while start.elapsed() < run.scroll {
        let now = next_frame().await;
        let dt = now.saturating_duration_since(start);
        let distance = projected(dt.min(run.scroll), run.speed, run.span);
        list.scroll_to_offset(px(distance as f32), false);
        frames.push(dt, distance);
    }

    // Let the row at the final offset commit before the optional teardown.
    next_frame().await;
    if run.clear {
        images.set(false);
        next_frame().await;
    }
    let stopped = Instant::now();
    {
        let mut file = BufWriter::new(fs::File::create(run.directory.join("frames.csv"))?);
        writeln!(file, "elapsed_ms,offset_px")?;
        for (ms, offset) in &frames.samples {
            writeln!(file, "{ms:.4},{offset:.3}")?;
        }
        file.flush()?;
    }
    timer(run.settle.saturating_sub(stopped.elapsed())).await;
    mark(
        run,
        "done.json",
        json!({
            "done_ms": unix_ms(), "frames": frames.total, "sample_frames": frames.samples.len(), "cleared": run.clear,
            "slots": stats.slots.get(), "visible_changes": stats.visible_changes.get(),
            "max_visible_index": stats.max_visible.get(), "last_visible": stats.last_visible.get(),
            "max_scroll_px": stats.max_offset.get(), "last_scroll_px": stats.offset.get(),
            "image_loads": stats.media_loads.get(), "total_image_loads": stats.loads.get(), "image_errors": stats.errors.get(),
            "width": stats.viewport.get().0, "height": stats.viewport.get().1,
            "committed_chars": stats.committed_chars.get(), "composition_changes": stats.composition_changes.get(),
        }),
    )
}

pub fn start(list: ElementRef, images: Signal<bool>, stats: Rc<Observations>) {
    if let Some(run) = &scenario().run {
        spawn(async move {
            if let Err(error) = measure(run, list, images, stats).await {
                let _ = fs::write(run.directory.join("failed.txt"), error.to_string());
            }
            desktop::quit();
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn long_run_records_the_tail_in_temporal_order_without_growing() {
        let mut short = Frames::new(Duration::from_millis(120_000));
        let mut long = Frames::new(Duration::from_millis(120_001));
        let capacity = long.samples.capacity();
        for i in 0..20_000_u64 {
            short.push(Duration::from_millis(i), i as f64);
            long.push(Duration::from_millis(i), i as f64);
        }
        assert_eq!(short.samples.len(), 20_000);
        assert_eq!(long.total, 20_000);
        assert_eq!(long.samples.len(), TAIL);
        assert_eq!(long.samples.capacity(), capacity);
        assert!(
            long.samples
                .iter()
                .eq(short.samples.iter().skip(short.total - TAIL))
        );
    }

    #[test]
    fn time_controls_motion_with_two_reversals() {
        for (seconds, expected) in [
            (0, 0.),
            (10, 12_000.),
            (50, 60_000.),
            (55, 54_000.),
            (100, 0.),
            (105, 6_000.),
        ] {
            assert_eq!(
                projected(Duration::from_secs(seconds), 1200., 60_000.),
                expected
            );
        }
    }

    #[test]
    fn full_media_scene_does_not_reverse_at_the_default_span() {
        for (seconds, expected) in [(10, 172_000.), (20, 344_000.), (30, 172_000.), (40, 0.)] {
            assert_eq!(
                projected(Duration::from_secs(seconds), 17_200., 344_000.),
                expected
            );
        }
    }
}
