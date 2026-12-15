// SPDX-License-Identifier: Apache-2.0

//! Phoenix's isolated reading workload, mounted by the Rust native host.

pub mod data;
mod measure;

use data::{Note, scenario};
use measure::Observations;
use nsh_base::input;
use nsh_core::{
    desktop::WindowAttributes,
    element::{ImageSrc, desktop},
    prelude::*,
};
use std::rc::Rc;

const FOREGROUND: u32 = 0x4b5082;
const SECONDARY: u32 = 0x606597;
const ACCENT: u32 = 0x09a6ad;
const DIVIDER: u32 = 0xe9eef6;
const PANEL: u32 = 0xffffff;
const BACKGROUND: u32 = 0xeef2f8;

fn row(at: Position) -> &'static Note {
    &scenario().rows[at.index()]
}

#[derive(Clone, Copy)]
enum Picture {
    Avatar,
    Emoji,
    Media,
}

impl Picture {
    fn source(self, record: &Note) -> &str {
        match self {
            Self::Avatar => &record.avatar,
            Self::Emoji => &record.emoji,
            Self::Media => &record.media,
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::Avatar => "作者头像",
            Self::Emoji => "营地表情",
            Self::Media => "旅途相册",
        }
    }
}

fn picture(at: Position, kind: Picture, stats: &Rc<Observations>) -> nsh_core::element::Image {
    let loaded = stats.clone();
    let errors = stats.clone();
    image(move || {
        let path = kind.source(row(at));
        ImageSrc::from(
            scenario()
                .assets
                .get(path)
                .map(String::as_str)
                .unwrap_or_default(),
        )
    })
    .label(kind.label())
    .when(matches!(kind, Picture::Emoji), |img| {
        img.copy_text(":camp:")
    })
    .fade_duration(0.)
    .role(AccessibilityRole::Image)
    .object_fit(ResizeMode::Cover)
    .on_load(move |_: &Size<DevicePixels>| {
        loaded.loads.update(|count| count + 1);
        if matches!(kind, Picture::Media) {
            loaded.media_loads.update(|count| count + 1);
        }
    })
    .on_error(move |_: &str| errors.errors.update(|count| count + 1))
}

fn heading(at: Position) -> impl IntoElement {
    view()
        .flex_row()
        .items_center()
        .h(px(20.))
        .gap(px(7.))
        .child(
            text(move || row(at).name.as_str())
                .font_weight(FontWeight::BOLD)
                .number_of_lines(1_u32),
        )
        .child(
            text(move || format!("@{}", row(at).username))
                .text_color(rgb(SECONDARY))
                .number_of_lines(1_u32),
        )
        .child(view().flex_1())
        .child(
            text(move || row(at).time.as_str())
                .text_size(px(13.))
                .text_color(rgb(SECONDARY)),
        )
}

/// The measured segment shape is a plain run and an optional inline emoji.
/// Content is pre-segmented by the fixture and carries no parser dependency.
fn body(at: Position, stats: Rc<Observations>) -> impl IntoElement {
    let emoji = stats.clone();
    view()
        .child(
            text(move || row(at).text.as_str())
                .line_height(px(20.))
                .child(when(
                    move || !row(at).emoji.is_empty(),
                    move || picture(at, Picture::Emoji, &emoji).w(px(22.)).h(px(22.)),
                )),
        )
        .child(when(
            move || !row(at).media.is_empty(),
            move || {
                picture(at, Picture::Media, &stats)
                    .w(px(320.))
                    .max_w(relative(1.))
                    .h(px(180.))
                    .mt(px(6.))
                    .rounded(px(6.))
            },
        ))
}

fn counted(label: &'static str, n: u32) -> SharedString {
    if n > 0 {
        format!("{label} {n}").into()
    } else {
        label.into()
    }
}

fn actions(at: Position) -> impl IntoElement {
    view()
        .flex_row()
        .items_center()
        .gap(px(27.))
        .h(px(28.))
        .text_size(px(13.))
        .text_color(rgb(SECONDARY))
        .child(text(move || counted("回复", row(at).replies)))
        .child(text(move || counted("转发", row(at).renotes)))
        .child(text(move || counted("回应", row(at).reactions)))
        .child(text("更多"))
}

fn note_card(at: Position, stats: &Rc<Observations>) -> View {
    stats.slots.update(|count| count + 1);
    view()
        .bg(rgb(PANEL))
        .flex_row()
        .gap(px(14.))
        .pt(px(28.))
        .pb(px(20.))
        .px(px(32.))
        .border_b_1()
        .border_color(rgb(DIVIDER))
        .selectable(true)
        .child(
            picture(at, Picture::Avatar, stats)
                .w(px(58.))
                .h(px(58.))
                .rounded(px(29.))
                .flex_none(),
        )
        .child(
            view()
                .flex_1()
                .min_w(px(0.))
                .child(heading(at))
                .child(body(at, stats.clone()))
                .child(actions(at)),
        )
}

fn timeline(handle: &ElementRef, stats: Rc<Observations>) -> List {
    let seen = stats.clone();
    let scroll = stats.clone();
    list(scenario().rows.len(), move |at| note_card(at, &stats))
        .key_at(|index| &scenario().rows[index].id)
        .estimated_item_size(px(200.))
        .element_ref(handle)
        .test_id("timeline")
        .on_viewable_items_change(move |items: &ViewableItems| seen.visible(items))
        .on_scroll(move |event: &ScrollEvent| {
            scroll.offset.set(event.offset.y.0);
            scroll.max_offset.update(|p| p.max(event.offset.y.0));
        })
        .flex_1()
}

fn composer(stats: Rc<Observations>) -> impl IntoElement {
    let changes = stats.clone();
    let value = signal(String::new());
    view()
        .h(px(72.))
        .flex_none()
        .px(px(24.))
        .justify_center()
        .bg(rgb(PANEL))
        .border_t_1()
        .border_color(rgb(DIVIDER))
        .child(
            input()
                .test_id("post-text")
                .role(AccessibilityRole::Textbox)
                .label("帖子正文")
                .value(value)
                .placeholder("在想些什么呢？")
                .placeholder_color(rgb(SECONDARY))
                .caret_color(rgb(ACCENT))
                .font_family("MiSans")
                .text_color(rgb(FOREGROUND))
                .text_size(px(14.))
                .line_height(px(21.))
                .bg(rgb(BACKGROUND))
                .rounded(px(8.))
                .px(px(14.))
                .py(px(11.))
                .h(px(44.))
                .multiline(true)
                .submit_behavior(SubmitBehavior::Newline)
                .on_change(move |s: &str| {
                    changes.committed_chars.set(s.chars().count());
                    value.set(s.to_owned());
                })
                .on_composition_change(move |_: &Composition| {
                    stats.composition_changes.update(|n| n + 1)
                }),
        )
}

fn content() -> impl IntoElement {
    let stats = Rc::new(Observations::default());
    let viewport = stats.clone();
    let rows = stats.clone();
    let images = signal(true);
    let handle = element_ref();
    measure::start(handle.clone(), images, stats.clone());
    view()
        .flex_1()
        .p(px(24.))
        .items_center()
        .bg(rgb(BACKGROUND))
        .text_color(rgb(FOREGROUND))
        .text_size(px(14.))
        .font_family("MiSans")
        .on_layout(move |area: &Bounds<Points>| {
            viewport
                .viewport
                .set((area.size.width.0, area.size.height.0))
        })
        .child(
            view()
                .flex_1()
                .w_full()
                .max_w(px(792.))
                .rounded(px(12.))
                .overflow_hidden()
                .bg(rgb(PANEL))
                .child(
                    view()
                        .flex_row()
                        .items_center()
                        .justify_center()
                        .gap(px(32.))
                        .flex_none()
                        .h(px(50.))
                        .border_b_1()
                        .border_color(rgb(DIVIDER))
                        .window_drag(true)
                        .role(AccessibilityRole::Header)
                        .child(
                            text("首页")
                                .text_color(rgb(ACCENT))
                                .font_weight(FontWeight::BOLD),
                        )
                        .child(text("关注").text_color(rgb(SECONDARY))),
                )
                .child(
                    when(images, move || timeline(&handle, rows.clone()))
                        .otherwise(|| view().flex_1().child(text("已卸载媒体"))),
                )
                .child(composer(stats)),
        )
}

#[component]
pub fn App() -> impl IntoElement {
    let scene = scenario();
    let mut attrs = WindowAttributes::default();
    if scene.run.is_some() {
        attrs.activate = Some(false);
    }
    desktop::window()
        .id("main")
        .title("Phoenix NSH Rust")
        .default_size(size(px(scene.width as f32), px(scene.height as f32)))
        .attributes(attrs)
        .restore_bounds(false)
        .content(content)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn replies_show_counts_only_when_positive() {
        assert_eq!(counted("回复", 0).as_str(), "回复");
        assert_eq!(counted("回复", 28).as_str(), "回复 28");
    }
}
