//! The whale of a procedural island. By default it is the wallpaper: an overlay window, which takes no input, that `host.patch`
//! puts behind the icons of the desktop. `--saver` covers the screen until a key or the mouse, `--window [WxH]` is for development.
fn main() {
    let asked = |name: &str| std::env::args().any(|a| a == name);
    threert_desktop::run(threert_desktop::Spec {
        name: "Island Whale",
        id: "island-whale",
        data_name: "Island Whale",
        version: env!("CARGO_PKG_VERSION"),
        size: (1120.0, 700.0),
        fps: 30.0,
        window: if asked("--saver") || asked("--window") { threert_desktop::WindowKind::Saver } else { threert_desktop::WindowKind::Overlay },
    })
}
