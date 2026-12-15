// SPDX-License-Identifier: Apache-2.0

use std::{
    cell::Cell,
    collections::HashMap,
    path::Path,
    rc::Rc,
    sync::Arc,
    time::{Duration, Instant},
};

use gpui::{
    App, AppContext, Corners, Entity, ImageCache, ImageCacheError, ImageCacheItem, IntoElement,
    RenderImage, Resource, Styled, Window, canvas, px,
};
use serde::Serialize;

// The budgets are for this view's decoded frames, separate from the renderer's textures.
const MAX_IMAGES: usize = 32;
const MAX_BYTES: usize = 16 * 1024 * 1024;

#[derive(Default, Serialize)]
pub struct MediaStats {
    requests: u64,
    evictions: u64,
    failures: u64,
    cached: usize,
    peak_entries: usize,
    decoded_bytes: usize,
    peak_decoded_bytes: usize,
    gif_paints: u64,
    gif_transitions: u64,
    paint_errors: u64,
}

struct Slot {
    load: ImageCacheItem,
    last_use: u64,
    bytes: Option<usize>,
    last_frame: Option<usize>,
}

pub struct Media {
    items: HashMap<Resource, Slot>,
    epoch: Instant,
    serial: u64,
    wakeup: Rc<Cell<bool>>,
    pub stats: MediaStats,
}

impl Media {
    pub fn new(cx: &mut App) -> Entity<Self> {
        let cache = cx.new(|_| Self {
            items: HashMap::new(),
            epoch: Instant::now(),
            serial: 0,
            wakeup: Rc::new(Cell::new(false)),
            stats: MediaStats::default(),
        });
        cx.observe_release(&cache, |cache, cx| {
            for (_, slot) in cache.items.drain() {
                if let Some(Ok(image)) = slot.load.get() {
                    cx.drop_image(image, None);
                }
            }
        })
        .detach();
        cache
    }

    fn remove(&mut self, resource: &Resource, window: &mut Window, cx: &mut App) {
        if let Some(slot) = self.items.remove(resource) {
            self.stats.evictions += 1;
            self.stats.decoded_bytes -= slot.bytes.unwrap_or(0);
            self.stats.cached = self.items.len();
            if let Some(Ok(image)) = slot.load.get() {
                cx.drop_image(image, Some(window));
            }
        }
    }

    pub fn clear(&mut self, window: &mut Window, cx: &mut App) {
        for key in self.items.keys().cloned().collect::<Vec<_>>() {
            self.remove(&key, window, cx);
        }
    }

    /// A visible animated picture asks for one wake-up at its next frame boundary.
    /// The benchmark must keep animating if focus moves to the sampler.
    fn draw_frame(
        &mut self,
        resource: &Resource,
        image: &RenderImage,
        window: &mut Window,
        cx: &mut App,
    ) -> usize {
        if image.frame_count() <= 1 {
            return 0;
        }
        let frame_delay = |i| {
            Duration::from(image.delay(i))
                .max(Duration::from_millis(10))
                .as_millis()
        };
        let total: u128 = (0..image.frame_count()).map(frame_delay).sum();
        let mut t = self.epoch.elapsed().as_millis() % total;
        let mut index = 0;
        while t >= frame_delay(index) {
            t -= frame_delay(index);
            index += 1;
        }
        if !self.wakeup.replace(true) {
            let pending = self.wakeup.clone();
            let timer = cx
                .background_executor()
                .timer(Duration::from_millis((frame_delay(index) - t) as u64));
            window
                .spawn(cx, async move |cx| {
                    timer.await;
                    pending.set(false);
                    let _ = cx.update(|window, _| window.refresh());
                })
                .detach();
        }
        self.stats.gif_paints += 1;
        if let Some(slot) = self.items.get_mut(resource)
            && slot
                .last_frame
                .replace(index)
                .is_some_and(|previous| previous != index)
        {
            self.stats.gif_transitions += 1;
        }
        index
    }
}

impl ImageCache for Media {
    fn load(
        &mut self,
        resource: &Resource,
        window: &mut Window,
        cx: &mut App,
    ) -> Option<Result<Arc<RenderImage>, ImageCacheError>> {
        self.serial += 1;
        let slot = self.items.entry(resource.clone()).or_insert_with(|| {
            self.stats.requests += 1;
            Slot {
                load: ImageCacheItem::new(resource, cx),
                last_use: 0,
                bytes: None,
                last_frame: None,
            }
        });
        slot.last_use = self.serial;
        let image = slot.load.use_image(window);
        if slot.bytes.is_none()
            && let Some(result) = &image
        {
            let bytes = match result {
                Ok(image) => (0..image.frame_count())
                    .filter_map(|i| image.as_bytes(i))
                    .map(<[u8]>::len)
                    .sum(),
                Err(_) => {
                    self.stats.failures += 1;
                    0
                }
            };
            slot.bytes = Some(bytes);
            self.stats.decoded_bytes += bytes;
        }

        while self.items.len() > 1
            && (self.items.len() > MAX_IMAGES || self.stats.decoded_bytes > MAX_BYTES)
        {
            let key = self
                .items
                .iter()
                .min_by_key(|(_, slot)| slot.last_use)
                .unwrap()
                .0
                .clone();
            self.remove(&key, window, cx);
        }
        self.stats.cached = self.items.len();
        self.stats.peak_entries = self.stats.peak_entries.max(self.stats.cached);
        self.stats.peak_decoded_bytes = self.stats.peak_decoded_bytes.max(self.stats.decoded_bytes);
        image
    }
}

pub fn picture(file: Arc<Path>, cache: Entity<Media>) -> impl IntoElement {
    let resource = Resource::Path(file);
    let loader = cache.clone();
    let source = resource.clone();
    canvas(
        move |bounds, window, cx| {
            let visible = bounds.intersect(&window.content_mask().bounds);
            if visible.size.width <= px(0.) || visible.size.height <= px(0.) {
                return None;
            }
            loader
                .update(cx, |store, cx| store.load(&source, window, cx))
                .and_then(Result::ok)
        },
        move |bounds, image, window, cx| {
            if let Some(image) = image {
                cache.update(cx, |store, cx| {
                    let frame = store.draw_frame(&resource, &image, window, cx);
                    if window
                        .paint_image(bounds, bounds, Corners::all(px(8.)), image, frame, false)
                        .is_err()
                    {
                        store.stats.paint_errors += 1;
                    }
                });
            }
        },
    )
    .w(px(320.))
    .h(px(180.))
    .max_w_full()
    .flex_none()
}
