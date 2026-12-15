// SPDX-License-Identifier: Apache-2.0

#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

mod card;
mod feed;
mod measure;
mod media;
mod scene;

fn main() -> anyhow::Result<()> {
    let input = feed::Input::load()?;
    gpui_platform::application().run(move |cx| scene::open(input, cx));
    Ok(())
}
