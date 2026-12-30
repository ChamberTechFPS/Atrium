//! Ask WebView2 to trim its working set while a game has Atrium minimized.
use tauri::{Manager, Window, WindowEvent};
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
};
use windows_core::Interface;

/// Keep visibility and recording timers unchanged. Older runtimes can ignore this hint.
pub fn follow(window: &Window, event: &WindowEvent) {
    if !matches!(event, WindowEvent::Resized(_) | WindowEvent::Focused(_)) {
        return;
    }
    let Some(view) = window.app_handle().get_webview_window(window.label()) else {
        return;
    };
    let window = window.clone();
    let _ = view.with_webview(move |view| {
        // Sample on the UI thread so a queued minimize cannot override a later restore.
        let Ok(minimized) = window.is_minimized() else {
            return;
        };
        let target = if minimized {
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
        } else {
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
        };
        // SAFETY: the controller stays on its owning thread inside with_webview.
        unsafe {
            if let Ok(page) = view
                .controller()
                .CoreWebView2()
                .and_then(|p| p.cast::<ICoreWebView2_19>())
            {
                let _ = page.SetMemoryUsageTargetLevel(target);
            }
        }
    });
}
