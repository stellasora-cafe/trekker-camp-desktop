// SPDX-License-Identifier: Apache-2.0
//! Isolated interaction exercise using pre-segmented tokens. No MFM parser.

use gpui::{
    Animation, AnimationExt, App, Bounds, Context, Entity, EntityInputHandler, FontWeight,
    MouseButton, MouseDownEvent, MouseMoveEvent, MouseUpEvent, Pixels, PlatformInput, Render, Role,
    TitlebarOptions, Window, WindowBounds, WindowOptions, canvas, div, point, prelude::*, px, rgb,
    size,
};
use gpui_base::{
    Root, SelectableText, TextSelection, TextSelectionHandle, Textarea,
    input::{InputAccessibility, TextareaState},
};
use serde_json::json;
use std::{borrow::Cow, cell::Cell, env, fs, path::PathBuf, rc::Rc, time::Duration};

const SENTENCE: &str = "旅人と星を見に行こう。";
const SAMPLE: [(&str, &str); 4] = [
    ("旅人", "たびびと"),
    ("と", ""),
    ("星", "ほし"),
    ("を見に行こう。", ""),
];

#[derive(Default)]
struct Probe {
    start: Cell<Bounds<Pixels>>,
    end: Cell<Bounds<Pixels>>,
    outer: Cell<u32>,
    inner: Cell<u32>,
}

impl Probe {
    fn selection(&self, window: &mut Window, cx: &mut App) -> String {
        let a = self.start.get();
        let b = self.end.get();
        let from = point(a.left() + px(1.), a.center().y);
        let to = point(b.right() - px(1.), b.center().y);
        for event in [
            PlatformInput::MouseDown(MouseDownEvent {
                button: MouseButton::Left,
                position: from,
                click_count: 1,
                ..Default::default()
            }),
            PlatformInput::MouseMove(MouseMoveEvent {
                pressed_button: Some(MouseButton::Left),
                position: to,
                ..Default::default()
            }),
            PlatformInput::MouseUp(MouseUpEvent {
                button: MouseButton::Left,
                position: to,
                click_count: 1,
                ..Default::default()
            }),
        ] {
            window.dispatch_event(event, cx);
        }
        TextSelection::selected_text(window, cx)
    }
}

struct Experience {
    editor: Entity<TextareaState>,
    witness: Rc<Probe>,
    document: TextSelectionHandle,
}

impl Experience {
    fn new(output: Option<PathBuf>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let editor = cx.new(|cx| {
            let mut state = TextareaState::new(window, cx).rows(3).soft_wrap(true);
            state.set_accessibility(
                InputAccessibility::new(Some(Role::MultilineTextInput))
                    .with_label(Some("帖子正文".into()))
                    .with_accessibility_id(Some("post-text".into())),
            );
            state
        });
        let witness = Rc::new(Probe::default());
        let document = TextSelectionHandle::new(SENTENCE, cx);
        if let Some(output) = output {
            let editor = editor.clone();
            let probe = witness.clone();
            let timer = cx.background_executor().timer(Duration::from_millis(1100));
            let exit = cx.background_executor().timer(Duration::from_secs(10));
            window.spawn(cx,async move |cx|{
                timer.await;
                cx.on_next_frame(move |window,cx|{
                    let selection=probe.selection(window,cx);
                    let ime=editor.update(cx,|state,cx|{
                        state.replace_text_in_range(None,"🌙",window,cx);
                        state.replace_and_mark_text_in_range(None,"lvren",Some(5..5),window,cx);
                        let zh=state.marked_text_range(window,cx);
                        state.replace_text_in_range(None,"旅人",window,cx);
                        state.replace_text_in_range(None,"\n",window,cx);
                        state.replace_and_mark_text_in_range(None,"ほし",Some(2..2),window,cx);
                        let ja=state.marked_text_range(window,cx);
                        state.replace_and_mark_text_in_range(None,"星",Some(1..1),window,cx);
                        let candidate=state.marked_text_range(window,cx);
                        state.unmark_text(window,cx);
                        json!({"zh":zh,"ja":ja,"candidate":candidate,"unmarked":state.marked_text_range(window,cx).is_none(),"value":state.value().as_ref()})
                    });
                    let result=json!({"selected":selection,"expected":SENTENCE,"ime":ime,"float_calls":probe.outer.get(),"pulse_calls":probe.inner.get(),"reduce_motion":cx.reduce_motion()});
                    fs::write(output.join("experience.json"),serde_json::to_vec_pretty(&result).unwrap()).expect("Write probe results");
                });
                exit.await;
                let _=cx.update(|_,cx|cx.quit());
            }).detach();
        }
        Self {
            editor,
            witness,
            document,
        }
    }

    fn ruby(&self) -> impl IntoElement {
        let tokens = SAMPLE.iter().enumerate().map(|(i, &(base, reading))| {
            let probe = self.witness.clone();
            let run = SelectableText::with_handle(("base", i), self.document.clone(), base)
                .document_order(i as u64);
            let bounds = canvas(
                |_, _, _| (),
                move |bounds, (), _, _| {
                    if i == 0 {
                        probe.start.set(bounds);
                    }
                    if i + 1 == SAMPLE.len() {
                        probe.end.set(bounds);
                    }
                },
            )
            .absolute()
            .inset_0();
            div()
                .flex()
                .flex_col()
                .items_center()
                .child(
                    div()
                        .text_size(px(13.))
                        .line_height(px(20.))
                        .text_color(rgb(0x078a91))
                        .h(px(20.))
                        .child(reading),
                )
                .child(div().relative().child(run).child(bounds))
        });
        div()
            .id("ruby")
            .role(Role::Group)
            .aria_label("旅人（たびびと）と星（ほし）を見に行こう。")
            .flex()
            .items_end()
            .text_size(px(26.))
            .line_height(px(38.))
            .children(tokens)
    }

    fn animated(&self) -> impl IntoElement {
        let outer = self.witness.clone();
        let inner = outer.clone();
        let pulse = div()
            .child("星光")
            .text_color(rgb(0x09a6ad))
            .with_animation(
                "pulse",
                Animation::new(Duration::from_millis(1350))
                    .repeat()
                    .with_max_fps(30.),
                move |d, phase| {
                    inner.inner.set(inner.inner.get() + 1);
                    d.opacity(0.7 + 0.3 * (phase * std::f32::consts::TAU).cos())
                },
            );
        div()
            .flex()
            .relative()
            .text_size(px(23.))
            .line_height(px(34.))
            .child("在营地，等一束")
            .child(pulse)
            .child("。")
            .with_animation(
                "float",
                Animation::new(Duration::from_secs(2))
                    .repeat()
                    .with_max_fps(30.),
                move |d, phase| {
                    outer.outer.set(outer.outer.get() + 1);
                    d.top(px(7. * (phase * std::f32::consts::TAU).sin()))
                },
            )
    }
}

impl Render for Experience {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let label = |title: &'static str| {
            div()
                .font_weight(FontWeight::BOLD)
                .text_size(px(14.))
                .text_color(rgb(0x078a91))
                .child(title)
        };
        div()
            .size_full()
            .bg(rgb(0xeef2f8))
            .p(px(36.))
            .font_family("MiSans")
            .text_color(rgb(0x4b5082))
            .child(
                div()
                    .size_full()
                    .flex()
                    .flex_col()
                    .p(px(36.))
                    .gap(px(24.))
                    .bg(rgb(0xffffff))
                    .rounded(px(16.))
                    .child(label("日文注音 · 拖选正文"))
                    .child(self.ruby())
                    .child(label("上下浮动 · 局部明暗变化"))
                    .child(self.animated())
                    .child(label("帖子正文 · 中文和日文"))
                    .child(Textarea::new(&self.editor)),
            )
    }
}

fn main() -> anyhow::Result<()> {
    let root = PathBuf::from(env::var_os("PHOENIX_INPUT").expect("Set PHOENIX_INPUT"));
    let output = env::var_os("PHOENIX_PROBE").map(PathBuf::from);
    if let Some(path) = &output {
        fs::create_dir_all(path)?;
    }
    let fonts = vec![
        Cow::Owned(fs::read(root.join("MiSans-Regular.ttf"))?),
        Cow::Owned(fs::read(root.join("MiSans-Bold.ttf"))?),
    ];
    gpui_platform::application().run(move |cx| {
        gpui_base::init(cx);
        cx.text_system().add_fonts(fonts).unwrap();
        cx.on_window_closed(|cx, _| {
            if cx.windows().is_empty() {
                cx.quit();
            }
        })
        .detach();
        let options = WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(Bounds::centered(
                None,
                size(px(900.), px(640.)),
                cx,
            ))),
            titlebar: Some(TitlebarOptions {
                title: Some("旅人营地 Phoenix · 交互验证".into()),
                ..Default::default()
            }),
            focus: output.is_none(),
            inactive_frame_interval: None,
            ..Default::default()
        };
        let opening = cx.open_window(options, move |window, cx| {
            let view = cx.new(|cx| Experience::new(output, window, cx));
            cx.new(|cx| Root::new(view, window, cx))
        });
        cx.spawn(async move |_| {
            opening.await.expect("Open experience view");
        })
        .detach();
    });
    Ok(())
}
