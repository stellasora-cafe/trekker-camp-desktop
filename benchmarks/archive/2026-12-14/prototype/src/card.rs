// SPDX-License-Identifier: Apache-2.0

use gpui::{
    AnyElement, App, Div, Entity, FontWeight, ObjectFit, Pixels, Role, TextStyle, Window, div, img,
    prelude::*, px, rgb,
};
use gpui_base::SelectableText;

use crate::{
    feed::Note,
    media::{self, Media},
};

pub const FONT: &str = "MiSans";
pub const INK: u32 = 0x4b5082;
pub const MUTED: u32 = 0x606597;
pub const RULE: u32 = 0xe9eef6;
pub const ACCENT: u32 = 0x09a6ad;
const ROW: f32 = 20.0;
const ICON: f32 = 22.0;

fn action(label: &'static str, count: u32) -> Div {
    let count = if count == 0 {
        String::new()
    } else {
        format!(" {count}")
    };
    div().min_w(px(36.)).child(format!("{label}{count}"))
}

// The input preserves the original text verbatim. The public fixture carries a
// separate trailing emoji token. Match the wrapped text's final baseline.
fn body(note: &Note, width: Pixels, cache: &Entity<Media>, window: &Window) -> Div {
    let content = div()
        .w_full()
        .relative()
        .child(SelectableText::new("body", note.text.clone()));
    let Some(emoji) = &note.emoji else {
        return content;
    };
    let text_style = TextStyle {
        font_family: FONT.into(),
        ..Default::default()
    };
    let lines = window.text_system().shape_text(
        note.text.clone(),
        px(14.),
        &[text_style.to_run(note.text.len())],
        Some(width),
        None,
    );
    let mut x = px(0.);
    let mut y = px(0.);
    if let Ok(lines) = lines {
        for line in lines {
            x = line
                .position_for_index(line.len(), px(ROW))
                .map_or(px(0.), |p| p.x);
            y += line.size(px(ROW)).height;
        }
    }
    if x + px(ICON + 2.) <= width && y > px(0.) {
        y -= px(ROW);
        x += px(2.);
    } else {
        x = px(0.);
    }
    content.min_h(y + px(ICON)).child(
        img(emoji.clone())
            .image_cache(cache)
            .absolute()
            .left(x)
            .top(y)
            .size(px(ICON)),
    )
}

pub fn note_card(
    note: &Note,
    width: Pixels,
    cache: &Entity<Media>,
    window: &mut Window,
    _cx: &mut App,
) -> AnyElement {
    let author = div()
        .flex()
        .items_center()
        .gap(px(7.))
        .h(px(ROW))
        .child(div().font_weight(FontWeight::BOLD).child(note.name.clone()))
        .child(div().text_color(rgb(MUTED)).child(note.handle.clone()))
        .child(div().flex_1())
        .child(
            div()
                .text_size(px(13.))
                .text_color(rgb(MUTED))
                .child(note.time.clone()),
        );
    let actions = div()
        .flex()
        .h(px(28.))
        .items_center()
        .gap(px(27.))
        .text_size(px(13.))
        .text_color(rgb(MUTED))
        .child(action("回复", note.counts[0]))
        .child(action("转发", note.counts[1]))
        .child(action("回应", note.counts[2]))
        .child(action("更多", 0));
    let contents = div()
        .flex()
        .flex_col()
        .min_w_0()
        .flex_1()
        .child(author)
        .child(body(note, width - px(136.), cache, window))
        .when_some(note.media.as_ref(), |contents, path| {
            contents.child(
                div()
                    .mt(px(8.))
                    .child(media::picture(path.clone(), cache.clone())),
            )
        })
        .child(actions);
    div()
        .id(note.id.clone())
        .role(Role::Article)
        .aria_label(format!(
            "{} {}，{}，{}{}{}",
            note.name,
            note.handle,
            note.time,
            note.text,
            if note.emoji.is_some() {
                "，营地表情"
            } else {
                ""
            },
            if note.media.is_some() {
                "，附图"
            } else {
                ""
            }
        ))
        .bg(rgb(0xffffff))
        .w_full()
        .flex()
        .items_start()
        .px(px(32.))
        .pt(px(28.))
        .pb(px(20.))
        .gap(px(14.))
        .border_b_1()
        .border_color(rgb(RULE))
        .child(
            img(note.avatar.clone())
                .image_cache(cache)
                .size(px(58.))
                .object_fit(ObjectFit::Cover)
                .flex_none()
                .rounded_full(),
        )
        .child(contents)
        .into_any_element()
}
