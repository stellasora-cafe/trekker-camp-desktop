// SPDX-License-Identifier: Apache-2.0

//! A typography and motion probe, compiled separately from the measured client.
//! Each sample begins at a pre-segmented rendering boundary.

#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]

#[cfg(target_os = "linux")]
use nsh_platform_linux as platform;
#[cfg(target_os = "macos")]
use nsh_platform_macos as platform;
#[cfg(target_os = "windows")]
use nsh_platform_windows as platform;

use nsh_core::{
    desktop::{WindowAttributes, WindowFrameStyle},
    element::desktop,
    prelude::*,
};
use phoenix_nsh_rust::data;
use std::{env, time::Duration};

enum Part {
    Literal(&'static str),
    Ruby {
        text: &'static str,
        reading: &'static str,
    },
    Bounce(&'static [Part]),
    Pulse(&'static [Part]),
}

const SENTENCE: &[Part] = &[
    Part::Literal("旅人は"),
    Part::Ruby {
        text: "星空",
        reading: "ほしぞら",
    },
    Part::Literal("の下で"),
    Part::Ruby {
        text: "休憩",
        reading: "きゅうけい",
    },
    Part::Literal("します。"),
];
const EFFECTS: &[Part] = &[
    Part::Literal("今晚"),
    Part::Bounce(&[
        Part::Literal("去看"),
        Part::Pulse(&[Part::Ruby {
            text: "流星",
            reading: "liú xīng",
        }]),
    ]),
    Part::Literal("吧。"),
];

fn plain(parts: &[Part]) -> String {
    let mut result = String::new();
    for part in parts {
        match part {
            Part::Literal(value) | Part::Ruby { text: value, .. } => result.push_str(value),
            Part::Bounce(children) | Part::Pulse(children) => result.push_str(&plain(children)),
        }
    }
    result
}

fn line(parts: &'static [Part], motion: bool) -> Text {
    text("")
        .children(parts.iter().map(|part| {
            match part {
                Part::Literal(value) => text(*value).into_element(),
                Part::Ruby {
                    text: base,
                    reading,
                } => view()
                    .items_center()
                    .align_text_bottom()
                    .copy_text(*base)
                    .accessible(true)
                    .label(format!("{base}（{reading}）"))
                    .role(AccessibilityRole::Text)
                    .child(
                        text(*reading)
                            .text_size(px(13.))
                            .line_height(px(17.))
                            .text_color(rgb(0x606597)),
                    )
                    .child(
                        text(*base)
                            .text_size(px(23.))
                            .line_height(px(29.))
                            .text_color(rgb(0x09a6ad)),
                    )
                    .into_element(),
                Part::Bounce(children) => view()
                    .align_text_bottom()
                    .copy_text(plain(children))
                    .when(motion, |v| v.animate_bounce())
                    .child(line(children, motion))
                    .into_element(),
                Part::Pulse(children) => view()
                    .align_text_bottom()
                    .copy_text(plain(children))
                    .when(motion, |v| v.animate_pulse())
                    .child(line(children, motion))
                    .into_element(),
            }
        }))
        .text_size(px(23.))
        .line_height(px(30.))
}

fn probe() -> impl IntoElement {
    let motion = signal(!reduce_motion());
    let time = env::var("PHOENIX_PROBE_MS")
        .ok()
        .and_then(|s| s.parse::<u64>().ok());
    if let Some(ms) = time {
        set_timeout(Duration::from_millis(ms), desktop::quit);
    }
    view()
        .flex_1()
        .p(px(48.))
        .gap(px(22.))
        .bg(rgb(0xeef2f8))
        .text_color(rgb(0x4b5082))
        .font_family("MiSans")
        .child(
            text("旅人营地 · 行内注音与动画")
                .font_weight(FontWeight::BOLD)
                .text_size(px(20.)),
        )
        .child(
            view()
                .p(px(32.))
                .gap(px(30.))
                .rounded(px(12.))
                .bg(rgb(0xffffff))
                .selectable(true)
                .child(line(SENTENCE, false))
                .child(view().max_w(px(200.)).child(line(SENTENCE, false)))
                .child(dynamic(move || {
                    line(EFFECTS, motion.get() && !reduce_motion())
                })),
        )
        .child(
            view()
                .h(px(42.))
                .px(px(18.))
                .rounded(px(21.))
                .self_start()
                .bg(rgb(0x09a6ad))
                .justify_center()
                .role(AccessibilityRole::Button)
                .on_press(move || motion.update(|v| *v = !*v))
                .child(
                    text(move || {
                        if motion.get() {
                            "暂停动画"
                        } else {
                            "播放动画"
                        }
                    })
                    .text_color(rgb(0xffffff)),
                ),
        )
}

#[component]
fn Segments() -> impl IntoElement {
    let mut attrs = WindowAttributes::default();
    if env::var_os("PHOENIX_PROBE_MS").is_some() {
        attrs.frame = Some(WindowFrameStyle::None);
    }
    desktop::window()
        .id("main")
        .title("Phoenix NSH Segments")
        .default_size(size(px(900.), px(640.)))
        .attributes(attrs)
        .restore_bounds(false)
        .content(probe)
}

fn main() -> std::io::Result<std::process::ExitCode> {
    let (regular, bold) = data::load()?;
    let id = "cafe.stellasora.camp.phoenix.probe.nsh-rust";
    let root = platform::Root::of::<Segments>()
        .app_id(id)
        .appearance(Appearance::Light)
        .font(regular)
        .font(bold);
    Ok(platform::run_app(
        platform::AppSource::Rust(root),
        platform::AppOptions {
            title: "Phoenix NSH Segments".to_owned(),
            #[cfg(any(target_os = "linux", target_os = "windows"))]
            app_id: id.to_owned(),
            #[cfg(target_os = "windows")]
            background: env::var_os("PHOENIX_PROBE_MS").is_some(),
            size: (900, 640),
            ..Default::default()
        },
    ))
}
