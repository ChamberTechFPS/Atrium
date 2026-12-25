//! A minimized Atrium is waiting behind a game, so it hands its memory back.
use tauri::{Manager, WebviewWindow, Window, WindowEvent};
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2Controller, ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
};
use windows_core::{Interface, Result, BOOL};

/// Rest while the window is minimized, wake when it isn't. A refusal, such as from an older
/// WebView2, leaves the page as it was.
pub fn follow(window: &Window, event: &WindowEvent) {
    if !matches!(event, WindowEvent::Resized(_) | WindowEvent::Focused(_)) {
        return;
    }
    let (Ok(minimized), Some(view)) = (
        window.is_minimized(),
        window.app_handle().get_webview_window(window.label()),
    ) else {
        return;
    };
    let _ = set(&view, !minimized);
}

fn set(view: &WebviewWindow, visible: bool) -> tauri::Result<()> {
    view.with_webview(move |view| {
        let _ = unsafe { show(&view.controller(), visible) };
    })
}

/// WebView2 isn't told that its window was minimized. Hidden, the page gets `visibilitychange`
/// and stops drawing. It isn't suspended, so a recording goes on and its tones still sound.
unsafe fn show(controller: &ICoreWebView2Controller, visible: bool) -> Result<()> {
    let mut now = BOOL::default();
    controller.IsVisible(&mut now)?;
    if now.as_bool() == visible {
        return Ok(());
    }
    controller.SetIsVisible(visible)?;
    let page: ICoreWebView2_19 = controller.CoreWebView2()?.cast()?;
    page.SetMemoryUsageTargetLevel(if visible {
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
    } else {
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
    })
}
