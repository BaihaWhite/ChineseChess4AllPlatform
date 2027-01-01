//! Tauri v2 Rust host for Xiangqi Studio (Desktop & Mobile).
//!
//! Strictly depends only on portable pure-Rust crates (`xiangqi-core`, `xiangqi-protocol`,
//! `xiangqi-nnue`). Remote 4xRTX 3080 `xiangqi-si` servers connect over WebSocket from the UI.

use serde::Serialize;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager, State};
use xiangqi_core::{CoreMove, GameSession};
use xiangqi_nnue::LocalNnueEngine;
use xiangqi_protocol::{BoardSnapshot, SearchInfo, SearchRequest, Wdl};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineRuntimeStatus {
    pub nnue_loaded: bool,
    pub opening_book_entries: usize,
    pub threads: usize,
}

struct AppState {
    session: Mutex<GameSession>,
    engine: Arc<Mutex<LocalNnueEngine>>,
    book_entries: Mutex<usize>,
}

#[tauri::command]
fn get_snapshot(state: State<'_, AppState>) -> Result<BoardSnapshot, String> {
    let mut session = state.session.lock().map_err(|_| "session lock poisoned")?;
    Ok(session.to_snapshot())
}

#[tauri::command]
fn get_engine_status(state: State<'_, AppState>) -> Result<EngineRuntimeStatus, String> {
    let engine = state.engine.lock().map_err(|_| "engine lock poisoned")?;
    let book_entries = *state.book_entries.lock().map_err(|_| "book lock poisoned")?;
    Ok(EngineRuntimeStatus {
        nnue_loaded: engine.is_nnue_loaded(),
        opening_book_entries: book_entries,
        threads: engine.thread_count(),
    })
}

#[tauri::command]
fn new_game(state: State<'_, AppState>) -> Result<BoardSnapshot, String> {
    if let Ok(eng) = state.engine.lock() {
        eng.cancel();
    }
    let mut session = state.session.lock().map_err(|_| "session lock poisoned")?;
    session.reset();
    Ok(session.to_snapshot())
}

#[tauri::command]
fn load_fen(fen: String, state: State<'_, AppState>) -> Result<BoardSnapshot, String> {
    if let Ok(eng) = state.engine.lock() {
        eng.cancel();
    }
    let next = GameSession::from_fen(&fen).map_err(|e| e.to_string())?;
    let mut session = state.session.lock().map_err(|_| "session lock poisoned")?;
    *session = next;
    Ok(session.to_snapshot())
}

#[tauri::command]
fn play_move(
    from_row: u8,
    from_col: u8,
    to_row: u8,
    to_col: u8,
    wdl: Option<Wdl>,
    score_cp: Option<i32>,
    state: State<'_, AppState>,
) -> Result<BoardSnapshot, String> {
    let mv = CoreMove::from_coords(from_row, from_col, to_row, to_col);
    let mut session = state.session.lock().map_err(|_| "session lock poisoned")?;
    session.play_move(mv, wdl, score_cp)?;
    Ok(session.to_snapshot())
}

#[tauri::command]
fn undo_move(plies: usize, state: State<'_, AppState>) -> Result<BoardSnapshot, String> {
    if let Ok(eng) = state.engine.lock() {
        eng.cancel();
    }
    let mut session = state.session.lock().map_err(|_| "session lock poisoned")?;
    session.undo(plies.max(1));
    Ok(session.to_snapshot())
}

#[tauri::command]
fn cancel_ai_search(state: State<'_, AppState>) -> Result<(), String> {
    if let Ok(eng) = state.engine.lock() {
        eng.cancel();
    }
    Ok(())
}

#[tauri::command]
async fn start_ai_search(
    request: SearchRequest,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<SearchInfo, String> {
    let (pos, history_hashes) = {
        let session = state.session.lock().map_err(|_| "session lock poisoned")?;
        (session.position.clone(), session.zobrist_history())
    };

    let mut effective_req = request;
    if effective_req.history_hashes.is_empty() {
        effective_req.history_hashes = history_hashes;
    }

    let engine = Arc::clone(&state.engine);
    let app_handle = app.clone();

    tauri::async_runtime::spawn_blocking(move || {
        let mut eng = engine
            .lock()
            .map_err(|_| "engine lock poisoned".to_string())?;
        let final_info = eng.analyze_streaming(&pos, &effective_req, |info| {
            let _ = app_handle.emit("search:info", &info);
        });
        Ok::<SearchInfo, String>(final_info)
    })
    .await
    .map_err(|e| format!("search task join error: {}", e))?
}

fn try_load_opening_book(app: &AppHandle, engine: &mut LocalNnueEngine) -> usize {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(res_dir) = app.path().resource_dir() {
        candidates.push(res_dir.join("opening_book.txt"));
        candidates.push(res_dir.join("assets").join("opening_book.txt"));
    }
    candidates.push(PathBuf::from("assets/opening_book.txt"));
    candidates.push(PathBuf::from("../../../assets/opening_book.txt"));

    for path in candidates {
        if path.exists() {
            if let Ok(count) = engine.load_opening_book(&path) {
                return count;
            }
        }
    }
    0
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let mut local_engine = LocalNnueEngine::new();
            let book_entries = try_load_opening_book(app.handle(), &mut local_engine);

            app.manage(AppState {
                session: Mutex::new(GameSession::new()),
                engine: Arc::new(Mutex::new(local_engine)),
                book_entries: Mutex::new(book_entries),
            });

            #[cfg(desktop)]
            {
                use tauri::menu::{MenuBuilder, SubmenuBuilder};
                let game_menu = SubmenuBuilder::new(app, "对局")
                    .text("menu_new_game", "新局")
                    .text("menu_undo", "悔棋")
                    .separator()
                    .text("menu_copy_fen", "复制当前 FEN")
                    .build()?;
                let view_menu = SubmenuBuilder::new(app, "视图")
                    .text("menu_flip_board", "翻转棋盘")
                    .text("menu_toggle_theme", "切换主题")
                    .build()?;
                let menu = MenuBuilder::new(app)
                    .item(&game_menu)
                    .item(&view_menu)
                    .build()?;
                app.set_menu(menu)?;

                app.on_menu_event(|app_handle, event| {
                    let _ = app_handle.emit("menu:action", event.id().as_ref());
                });
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_snapshot,
            get_engine_status,
            new_game,
            load_fen,
            play_move,
            undo_move,
            cancel_ai_search,
            start_ai_search,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Xiangqi Studio");
}
