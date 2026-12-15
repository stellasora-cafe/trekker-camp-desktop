// SPDX-License-Identifier: Apache-2.0

#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]

#[cfg(target_os = "linux")]
use nsh_platform_linux as platform;
#[cfg(target_os = "macos")]
use nsh_platform_macos as platform;
#[cfg(target_os = "windows")]
use nsh_platform_windows as platform;

use nsh_core::prelude::Appearance;
use phoenix_nsh_rust::{App, data};

const APP_ID: &str = "cafe.stellasora.camp.phoenix.bench.nsh-rust";

fn main() -> std::io::Result<std::process::ExitCode> {
    let (regular, bold) = data::load()?;
    let scene = data::scenario();
    let root = platform::Root::of::<App>()
        .app_id(APP_ID)
        .appearance(Appearance::Light)
        .font(regular)
        .font(bold);
    let exit = platform::run_app(
        platform::AppSource::Rust(root),
        platform::AppOptions {
            title: "Phoenix NSH Rust".to_owned(),
            #[cfg(any(target_os = "linux", target_os = "windows"))]
            app_id: APP_ID.to_owned(),
            #[cfg(target_os = "windows")]
            background: scene.run.is_some(),
            size: (scene.width, scene.height),
            ..Default::default()
        },
    );
    #[cfg(target_os = "linux")]
    let exit = std::process::ExitCode::from(exit);
    Ok(exit)
}
