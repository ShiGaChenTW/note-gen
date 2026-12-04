use tauri::{AppHandle, Emitter, Manager, WindowEvent};
use tauri_plugin_store::StoreExt;

pub const AUTOSTART_ARG: &str = "--autostart";

#[cfg(target_os = "macos")]
fn forward_editor_history(window: &tauri::Window, redo: bool) {
    let command = if redo { "redo" } else { "undo" };
    // With multiwebview enabled, Wry sends these Command shortcuts to the
    // native menu instead of JavaScript. Re-enter the focused view's keymap so
    // editor history, custom bindings and disabled defaults keep their meaning.
    let script = format!(
        r#"(() => {{
            if (!document.hasFocus()) return;
            const target = document.activeElement || document.body;
            if (!target) return;
            const event = new KeyboardEvent('keydown', {{
                key: {redo} ? 'Z' : 'z', code: 'KeyZ', keyCode: 90, which: 90,
                metaKey: true, shiftKey: {redo},
                bubbles: true, cancelable: true, composed: true
            }});
            if (!target.dispatchEvent(event)) return;
            // An empty or disabled editor history must not fall through to
            // WebKit's separate DOM history. Inputs inside node views still
            // need their own native history.
            if (!target.matches('input, textarea')
                && target.closest('.ProseMirror, .cm-content')) return;
            document.execCommand({command:?});
        }})();"#
    );

    for webview in window.webviews() {
        let _ = webview.eval(script.clone());
    }
}

/// Fork（almanac ALMNC-122.6）：前端指令清單（src/lib/commands/app-commands.ts）產生的選單項目。
#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppMenuItemSpec {
    pub id: String,
    pub label: String,
    pub accelerator: String,
    /// app | file | view | help
    pub menu: String,
    pub separator_before: bool,
}

#[derive(Debug, Clone, Default, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppMenuTitles {
    pub file: Option<String>,
    pub edit: Option<String>,
    pub view: Option<String>,
    pub window: Option<String>,
    pub help: Option<String>,
    pub close_tab: Option<String>,
}

#[cfg(target_os = "macos")]
fn build_app_menu(
    app: &AppHandle,
    items: &[AppMenuItemSpec],
    titles: &AppMenuTitles,
) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};

    let menu = Menu::default(app)?;
    let native_close_text = PredefinedMenuItem::close_window(app, None)?.text()?;
    let native_undo_text = PredefinedMenuItem::undo(app, None)?.text()?;
    let native_redo_text = PredefinedMenuItem::redo(app, None)?.text()?;
    let undo = MenuItem::with_id(
        app,
        "editor-undo",
        &native_undo_text,
        true,
        Some("CommandOrControl+Z"),
    )?;
    let redo = MenuItem::with_id(
        app,
        "editor-redo",
        &native_redo_text,
        true,
        Some("CommandOrControl+Shift+Z"),
    )?;
    let close_tab = MenuItem::with_id(
        app,
        "close-editor-tab",
        titles.close_tab.as_deref().unwrap_or("Close"),
        true,
        Some("CommandOrControl+W"),
    )?;
    let mut inserted_close_tab = false;

    // The default macOS menu includes native Close items in both File and Window.
    // Remove both so neither can hide the main window before the webview handles Cmd+W.
    for item in menu.items()? {
        let Some(submenu) = item.as_submenu() else {
            continue;
        };
        for (index, child) in submenu.items()?.iter().enumerate().rev() {
            let Some(predefined) = child.as_predefined_menuitem() else {
                continue;
            };
            let text = predefined.text()?;
            if text == native_undo_text {
                submenu.remove(predefined)?;
                submenu.insert(&undo, index)?;
                continue;
            }
            if text == native_redo_text {
                submenu.remove(predefined)?;
                submenu.insert(&redo, index)?;
                continue;
            }
            if text != native_close_text {
                continue;
            }
            submenu.remove(predefined)?;
            if !inserted_close_tab {
                submenu.insert(&close_tab, index)?;
                inserted_close_tab = true;
            }
        }
    }

    // Menu::default 在 macOS 的順序：App、File、Edit、View、Window、Help。
    let submenus: Vec<_> = menu
        .items()?
        .into_iter()
        .filter_map(|item| item.as_submenu().cloned())
        .collect();
    if submenus.len() < 6 {
        return Ok(menu);
    }
    let [app_menu, file_menu, edit_menu, view_menu, window_menu, help_menu] = [
        &submenus[0],
        &submenus[1],
        &submenus[2],
        &submenus[3],
        &submenus[4],
        &submenus[5],
    ];
    for (submenu, title) in [
        (file_menu, &titles.file),
        (edit_menu, &titles.edit),
        (view_menu, &titles.view),
        (window_menu, &titles.window),
        (help_menu, &titles.help),
    ] {
        if let Some(title) = title {
            submenu.set_text(title)?;
        }
    }

    let build = |spec: &AppMenuItemSpec| {
        MenuItem::with_id(
            app,
            spec.id.as_str(),
            spec.label.as_str(),
            true,
            Some(spec.accelerator.as_str()),
        )
    };

    // App 選單：「關於」之後接設定
    let mut position = 1;
    for spec in items.iter().filter(|spec| spec.menu == "app") {
        app_menu.insert(&PredefinedMenuItem::separator(app)?, position)?;
        app_menu.insert(&build(spec)?, position + 1)?;
        position += 2;
    }
    // 檔案、顯示：清單項目放最前面，和原本的項目之間加分隔線
    for (submenu, name) in [(file_menu, "file"), (view_menu, "view")] {
        let mut position = 0;
        for spec in items.iter().filter(|spec| spec.menu == name) {
            if spec.separator_before && position > 0 {
                submenu.insert(&PredefinedMenuItem::separator(app)?, position)?;
                position += 1;
            }
            submenu.insert(&build(spec)?, position)?;
            position += 1;
        }
        if position > 0 && !submenu.items()?.is_empty() && submenu.items()?.len() > position {
            submenu.insert(&PredefinedMenuItem::separator(app)?, position)?;
        }
    }
    for spec in items.iter().filter(|spec| spec.menu == "help") {
        help_menu.append(&build(spec)?)?;
    }
    Ok(menu)
}

#[cfg(target_os = "macos")]
pub fn setup_editor_menu(app: &AppHandle) -> tauri::Result<()> {
    let menu = build_app_menu(app, &[], &AppMenuTitles::default())?;
    app.set_menu(menu)?;
    app.on_menu_event(|app, event| {
        let id = event.id().as_ref();
        let Some(window) = app
            .windows()
            .values()
            .find(|window| window.is_focused().unwrap_or(false))
            .cloned()
        else {
            return;
        };
        // 指令清單的項目：交回主視窗的前端，在目前焦點上重送同樣的按鍵（app-command-service.tsx）
        if id.starts_with("app-command:") {
            if window.label() == "main" {
                let _ = window.emit_to("main", "app-menu-command", id.to_string());
            }
            return;
        }
        if !matches!(id, "close-editor-tab" | "editor-undo" | "editor-redo") {
            return;
        }
        if id == "editor-undo" || id == "editor-redo" {
            forward_editor_history(&window, id == "editor-redo");
            return;
        }
        if window.label() == "main" {
            let _ = window.emit_to("main", "editor-close-tab-requested", ());
        } else {
            let _ = window.close();
        }
    });
    Ok(())
}

/// Fork（almanac ALMNC-122.6）：前端依指令清單重建原生選單（V3 才有清單項目；classic 傳空清單回到預設）。
#[tauri::command]
pub fn set_app_menu(
    app: AppHandle,
    items: Vec<AppMenuItemSpec>,
    titles: AppMenuTitles,
) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let menu = build_app_menu(&app, &items, &titles).map_err(|error| error.to_string())?;
        app.set_menu(menu).map_err(|error| error.to_string())?;
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, items, titles);
    }
    Ok(())
}

pub fn setup_window_events(app: &AppHandle) -> tauri::Result<()> {
    if let Some(window) = app.get_webview_window("main") {
        let window_clone = window.clone();
        let app_handle = app.clone();
        window.on_window_event(move |event| {
            handle_window_event(event, &window_clone, &app_handle);
        });
    }
    Ok(())
}

fn handle_window_event(
    event: &WindowEvent,
    window: &tauri::WebviewWindow,
    app_handle: &AppHandle,
) {
    #[cfg(target_os = "windows")]
    if matches!(event, WindowEvent::Focused(true)) {
        restore_windows_webview_focus(window);
    }

    let WindowEvent::CloseRequested { api, .. } = event else {
        return;
    };

    match get_close_behavior(app_handle).as_str() {
        "quit" => {
            api.prevent_close();
            app_handle.exit(0);
        }
        "ask" => {
            api.prevent_close();
            let _ = window.emit("close-behavior-requested", ());
        }
        _ => {
            api.prevent_close();
            let _ = window.hide();
        }
    }
}

#[cfg(target_os = "windows")]
fn restore_windows_webview_focus(window: &tauri::WebviewWindow) {
    use webview2_com::Microsoft::Web::WebView2::Win32::COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC;
    use windows61::{core::BOOL, Win32::UI::Input::KeyboardAndMouse::GetFocus};

    let Ok(hwnd) = window.hwnd() else {
        return;
    };
    let parent_hwnd = hwnd.0 as usize;
    let mut webviews = window.as_ref().window().webviews();
    // A visible browser tab sits above the main UI. Try it first, then fall
    // back to the main webview when all browser tabs are hidden.
    webviews.sort_by_key(|webview| webview.label() == window.label());

    for webview in webviews {
        let _ = webview.with_webview(move |platform_webview| unsafe {
            // Multiwebview mode does not forward parent HWND focus to WebView2.
            // Ditto can activate that HWND before sending Ctrl+V. Only restore
            // focus if it is still on the parent; never override a focused child.
            // Check here on the UI thread, including after queued callbacks.
            if GetFocus().0 as usize != parent_hwnd {
                return;
            }
            let controller = platform_webview.controller();
            let mut visible = BOOL::default();
            if controller.IsVisible(&mut visible).is_ok() && visible.as_bool() {
                let _ = controller.MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
            }
        });
    }
}

fn get_close_behavior(app_handle: &AppHandle) -> String {
    app_handle
        .store("store.json")
        .ok()
        .and_then(|store| store.get("closeBehavior"))
        .and_then(|value| value.as_str().map(ToOwned::to_owned))
        .unwrap_or_else(|| "minimize".to_string())
}

fn get_autostart_minimized(app_handle: &AppHandle) -> bool {
    app_handle
        .store("store.json")
        .ok()
        .and_then(|store| store.get("autostartMinimized"))
        .and_then(|value| value.as_bool())
        .unwrap_or(false)
}

fn is_autostart_launch(args: &[String]) -> bool {
    args.iter().any(|arg| arg == AUTOSTART_ARG)
}

pub fn apply_startup_visibility(app_handle: &AppHandle) {
    let args = std::env::args().collect::<Vec<_>>();
    if !is_autostart_launch(&args) || !get_autostart_minimized(app_handle) {
        return;
    }

    if let Some(window) = app_handle.get_webview_window("main") {
        let _ = window.hide();
    }
}

pub fn handle_single_instance(app: &AppHandle, argv: Vec<String>, _cwd: String) {
    if is_autostart_launch(&argv) && get_autostart_minimized(app) {
        crate::file_open::handle_single_instance_open_files(app, argv);
        return;
    }

    if let Some(window) = app.get_webview_window("main") {
        let is_visible = window.is_visible().unwrap_or(false);
        let is_minimized = window.is_minimized().unwrap_or(false);

        if !is_visible {
            let _ = window.show();
            let _ = window.set_focus();
            let _ = window.set_always_on_top(true);
            let _ = window.set_always_on_top(false);
        } else if is_minimized {
            let _ = window.unminimize();
            std::thread::sleep(std::time::Duration::from_millis(100));
            let _ = window.show();
            let _ = window.set_focus();
            let _ = window.set_always_on_top(true);
            let _ = window.set_always_on_top(false);
        } else {
            let _ = window.set_focus();
            let _ = window.set_always_on_top(true);
            let _ = window.set_always_on_top(false);
        }
    }

    crate::file_open::handle_single_instance_open_files(app, argv);
}

#[cfg(target_os = "macos")]
pub fn handle_macos_reopen(app_handle: &AppHandle, has_visible_windows: bool) {
    // Screenshot windows load hidden and can briefly be the only windows being
    // replaced. Their activation must not reopen the normal application UI.
    if crate::screenshot::desktop_screenshot_active() {
        return;
    }
    // Fork（almanac ALMNC-122.12）：關主視窗只是隱藏（背景服務只在主視窗跑，不能結束）。
    // 旁邊還開著獨立筆記或提案視窗時 has_visible_windows 是 true，原本點 Dock 拿不回主視窗；
    // 改成：主視窗被藏起來就一律叫回來（其他視窗維持原狀）。主視窗看得到時照 macOS 預設，只啟用 App。
    let main_hidden = app_handle
        .get_webview_window("main")
        .map(|window| !window.is_visible().unwrap_or(true))
        .unwrap_or(false);
    if !has_visible_windows || main_hidden {
        if let Some(window) = app_handle.get_webview_window("main") {
            let _ = window.show();
            let _ = window.unminimize();
            let _ = window.set_focus();
            let _ = app_handle.show();
        }
    }
}
