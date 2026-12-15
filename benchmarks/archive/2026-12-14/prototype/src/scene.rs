// SPDX-License-Identifier: Apache-2.0

use std::{
    cell::{Cell, RefCell},
    collections::HashSet,
    rc::Rc,
    time::Duration,
};

use gpui::{
    App, Bounds, Context, Div, Entity, FontWeight, ListAlignment, ListState, Pixels, Render, Role,
    TitlebarOptions, Window, WindowBounds, WindowOptions, canvas, div, font, list, prelude::*, px,
    rgb, size,
};
use gpui_base::{
    Root, Textarea,
    input::{InputAccessibility, TextareaState},
};

use crate::{
    card::{self, ACCENT, FONT, INK, MUTED, RULE},
    feed::{Input, Note},
    measure::Run,
    media::Media,
};

pub fn open(input: Input, cx: &mut App) {
    gpui_base::init(cx);
    let Input {
        notes,
        fonts,
        viewport,
        run,
    } = input;
    let text = cx.text_system();
    text.add_fonts(fonts)
        .expect("Could not register the MiSans files");
    for weight in [FontWeight::NORMAL, FontWeight::BOLD] {
        let mut face = font(FONT);
        face.weight = weight;
        let id = text.resolve_font(&face);
        let actual = text
            .get_font_for_id(id)
            .expect("MiSans resolved through fallback");
        assert_eq!(actual.family.as_ref(), FONT, "Unexpected font family");
    }
    let options = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(Bounds::centered(None, viewport, cx))),
        window_min_size: Some(size(px(480.), px(360.))),
        titlebar: Some(TitlebarOptions {
            title: Some("旅人营地 Phoenix · GPUI".into()),
            appears_transparent: false,
            ..Default::default()
        }),
        app_id: Some("cafe.stellasora.camp.phoenix.gpui".into()),
        inactive_frame_interval: None,
        focus: run.is_none(),
        ..Default::default()
    };
    cx.on_window_closed(|cx, _| {
        if cx.windows().is_empty() {
            cx.quit();
        }
    })
    .detach();
    let opening = cx.open_window(options, move |window, cx| {
        let scene = cx.new(|cx| Timeline::new(notes, run, window, cx));
        cx.new(|cx| Root::new(scene, window, cx))
    });
    cx.spawn(async move |_| {
        opening.await.expect("Could not open the Phoenix window");
    })
    .detach();
}

#[derive(Default)]
struct Witness {
    items: RefCell<HashSet<usize>>,
    paints: Cell<usize>,
    text_paints: Cell<usize>,
}

struct Timeline {
    notes: Rc<Vec<Note>>,
    list: ListState,
    media: Entity<Media>,
    editor: Entity<TextareaState>,
    width: Pixels,
    witness: Rc<Witness>,
    run: Option<Run>,
    clear: bool,
}

impl Timeline {
    fn new(
        notes: Vec<Note>,
        run: Option<Run>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Self {
        let editor = cx.new(|cx| {
            let prompt = "在想些什么呢？";
            let mut editor = TextareaState::new(window, cx)
                .rows(2)
                .soft_wrap(true)
                .placeholder(prompt);
            editor.set_accessibility(
                InputAccessibility::new(Some(Role::MultilineTextInput))
                    .with_label(Some("帖子正文".into()))
                    .with_placeholder(Some(prompt.into()))
                    .with_accessibility_id(Some("post-text".into())),
            );
            editor
        });
        if run.is_some() {
            Self::schedule(window, cx, Duration::ZERO, Self::ready);
        }
        Self {
            list: ListState::new(notes.len(), ListAlignment::Top, px(96.)),
            media: Media::new(cx),
            editor,
            notes: Rc::new(notes),
            width: px(0.),
            witness: Rc::new(Witness::default()),
            run,
            clear: false,
        }
    }

    fn schedule(
        window: &mut Window,
        cx: &mut Context<Self>,
        delay: Duration,
        action: fn(&mut Self, &mut Window, &mut Context<Self>),
    ) {
        let view = cx.weak_entity();
        let frame = move |window: &mut Window, cx: &mut App| {
            let _ = view.update(cx, |this, cx| action(this, window, cx));
        };
        if delay.is_zero() {
            window.on_next_frame(frame);
        } else {
            let timer = cx.background_executor().timer(delay);
            window
                .spawn(cx, async move |cx| {
                    timer.await;
                    cx.on_next_frame(frame);
                })
                .detach();
        }
    }

    fn ready(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.witness.paints.get() == 0 || self.list.bounds_for_item(0).is_none() {
            Self::schedule(window, cx, Duration::ZERO, Self::ready);
            return;
        }
        let wait = self
            .run
            .as_mut()
            .unwrap()
            .ready(
                window.viewport_size(),
                window.scale_factor(),
                self.notes.len(),
            )
            .expect("Writing the first paint marker");
        Self::schedule(window, cx, wait, Self::step);
    }

    fn step(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let run = self.run.as_mut().unwrap();
        let (distance, finished) = run.advance(self.list.logical_scroll_top());
        self.list.scroll_by(px(distance));
        cx.notify();
        if !finished {
            Self::schedule(window, cx, Duration::ZERO, Self::step);
            return;
        }
        let wait = run.record().expect("Writing frame samples");
        if run.clear {
            self.clear = true;
            self.media.update(cx, |cache, cx| cache.clear(window, cx));
            window.refresh();
            Self::schedule(window, cx, Duration::ZERO, Self::redraw);
        }
        Self::schedule(window, cx, wait, Self::finish);
    }

    fn redraw(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.witness.text_paints.get() < 2 {
            window.refresh();
            Self::schedule(window, cx, Duration::ZERO, Self::redraw);
        }
    }

    fn finish(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.clear && self.witness.text_paints.get() < 2 {
            Self::schedule(window, cx, Duration::ZERO, Self::finish);
            return;
        }
        let run = self.run.as_mut().unwrap();
        run.observed_paints = self.witness.paints.get();
        run.text_paints = self.witness.text_paints.get();
        run.done(
            self.list.logical_scroll_top(),
            &self.media.read(cx).stats,
            self.witness.items.borrow().len(),
        )
        .expect("Writing final measurement");
        cx.quit();
    }

    fn panel(&self) -> Div {
        let header = div()
            .h(px(50.))
            .w_full()
            .flex_none()
            .flex()
            .items_center()
            .justify_center()
            .gap(px(24.))
            .border_b_1()
            .border_color(rgb(RULE))
            .child(
                div()
                    .h_full()
                    .flex()
                    .items_center()
                    .px(px(12.))
                    .font_weight(FontWeight::BOLD)
                    .text_color(rgb(ACCENT))
                    .border_b_2()
                    .border_color(rgb(ACCENT))
                    .child("首页"),
            )
            .child(div().text_color(rgb(MUTED)).child("关注"));
        let input = div()
            .h(px(72.))
            .w_full()
            .flex_none()
            .px(px(24.))
            .py(px(14.))
            .border_t_1()
            .border_color(rgb(RULE))
            .child(Textarea::new(&self.editor));
        let notes = self.notes.clone();
        let media = self.media.clone();
        let witness = self.witness.clone();
        let width = self.width;
        let timeline = list(self.list.clone(), move |i, window, cx| {
            witness.items.borrow_mut().insert(i);
            card::note_card(&notes[i], width, &media, window, cx)
        })
        .w_full()
        .flex_1()
        .min_h_0();
        div()
            .size_full()
            .flex()
            .flex_col()
            .child(header)
            .child(timeline)
            .child(input)
    }
}

impl Render for Timeline {
    fn render(&mut self, window: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let width = (window.viewport_size().width - px(48.)).min(px(792.));
        if self.width != width {
            if self.width > px(0.) {
                self.list.remeasure();
            }
            self.width = width;
        }
        let cleared = self.clear;
        let observed = self.witness.clone();
        let paint = canvas(
            |_, _, _| (),
            move |_, (), _, _| {
                observed.paints.set(observed.paints.get() + 1);
                if cleared {
                    observed.text_paints.set(observed.text_paints.get() + 1);
                }
            },
        )
        .absolute()
        .inset_0();
        let panel = if self.clear {
            div()
                .p(px(32.))
                .child("旅人营地")
                .child(self.notes[0].text.clone())
        } else {
            self.panel()
        };
        div()
            .size_full()
            .relative()
            .flex()
            .flex_col()
            .items_center()
            .bg(rgb(0xeef2f8))
            .p(px(24.))
            .text_size(px(14.))
            .line_height(px(20.))
            .text_color(rgb(INK))
            .font_family(FONT)
            .child(
                div()
                    .h_full()
                    .w_full()
                    .max_w(px(792.))
                    .rounded(px(12.))
                    .overflow_hidden()
                    .bg(rgb(0xffffff))
                    .child(panel),
            )
            .child(paint)
    }
}
