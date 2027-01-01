//! Tauri v2 Rust host for Xiangqi Studio (Desktop & Mobile).
//!
//! Powered by `xiangqi-core` (u128 bitboard rules + Chinese notation + PGN) and `xiangqi-net`
//! (async UDP discovery + NDJSON TCP real-time LAN multiplayer). Legacy NNUE is completely removed;
//! future Xiangqi SI connects remotely over WebSocket once trained.

use std::sync::Mutex;
use tauri::{Emitter, Manager, State};
use xiangqi_core::{CoreMove, GameSession};
use xiangqi_net::LanManager;
use xiangqi_protocol::{
    BoardSnapshot, LanMatchInfo, LanStateSnapshot, Side, SidePreference, TimeControl,
};

struct AppState {
    session: Mutex<GameSession>,
    lan: LanManager,
}

// ---------------------------------------------------------------------------
// Core Game Session Commands
// ---------------------------------------------------------------------------

#[tauri::command]
fn get_snapshot(state: State<'_, AppState>) -> Result<BoardSnapshot, String> {
    let mut session = state.session.lock().map_err(|_| "session lock poisoned")?;
    Ok(session.to_snapshot())
}

#[tauri::command]
fn new_game(state: State<'_, AppState>) -> Result<BoardSnapshot, String> {
    let mut session = state.session.lock().map_err(|_| "session lock poisoned")?;
    session.reset();
    Ok(session.to_snapshot())
}

#[tauri::command]
fn load_fen(fen: String, state: State<'_, AppState>) -> Result<BoardSnapshot, String> {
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
    state: State<'_, AppState>,
) -> Result<BoardSnapshot, String> {
    let mv = CoreMove::from_coords(from_row, from_col, to_row, to_col);
    let mut session = state.session.lock().map_err(|_| "session lock poisoned")?;
    session.play_move(mv, None, None)?;
    Ok(session.to_snapshot())
}

#[tauri::command]
fn undo_move(plies: usize, state: State<'_, AppState>) -> Result<BoardSnapshot, String> {
    let mut session = state.session.lock().map_err(|_| "session lock poisoned")?;
    session.undo(plies.max(1));
    Ok(session.to_snapshot())
}

#[tauri::command]
fn resign_game(
    side: Side,
    reason: Option<String>,
    state: State<'_, AppState>,
) -> Result<BoardSnapshot, String> {
    let mut session = state.session.lock().map_err(|_| "session lock poisoned")?;
    session.resign(side, reason);
    Ok(session.to_snapshot())
}

#[tauri::command]
fn agree_draw(
    reason: Option<String>,
    state: State<'_, AppState>,
) -> Result<BoardSnapshot, String> {
    let mut session = state.session.lock().map_err(|_| "session lock poisoned")?;
    session.agree_draw(reason);
    Ok(session.to_snapshot())
}

#[tauri::command]
fn timeout_loss(side: Side, state: State<'_, AppState>) -> Result<BoardSnapshot, String> {
    let mut session = state.session.lock().map_err(|_| "session lock poisoned")?;
    session.timeout_loss(side);
    Ok(session.to_snapshot())
}

#[tauri::command]
fn export_pgn(
    red_name: String,
    black_name: String,
    event: String,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let session = state.session.lock().map_err(|_| "session lock poisoned")?;
    Ok(session.to_pgn(&red_name, &black_name, &event))
}

// ---------------------------------------------------------------------------
// Real-Time LAN Multiplayer Commands
// ---------------------------------------------------------------------------

#[tauri::command]
async fn lan_start(nickname: String, state: State<'_, AppState>) -> Result<LanStateSnapshot, String> {
    state.lan.start(nickname).await
}

#[tauri::command]
async fn lan_stop(state: State<'_, AppState>) -> Result<(), String> {
    state.lan.stop().await;
    Ok(())
}

#[tauri::command]
async fn lan_get_state(state: State<'_, AppState>) -> Result<LanStateSnapshot, String> {
    Ok(state.lan.state().await)
}

#[tauri::command]
async fn lan_refresh(state: State<'_, AppState>) -> Result<(), String> {
    state.lan.broadcast_now().await
}

#[tauri::command]
async fn lan_send_invite(
    ip: String,
    port: u16,
    inviter_side: SidePreference,
    time_control: TimeControl,
    state: State<'_, AppState>,
) -> Result<(), String> {
    state
        .lan
        .send_invite(ip, port, inviter_side, time_control)
        .await
}

#[tauri::command]
async fn lan_cancel_invite(state: State<'_, AppState>) -> Result<(), String> {
    state.lan.cancel_outgoing_invite().await;
    Ok(())
}

#[tauri::command]
async fn lan_respond_invite(
    accept: bool,
    state: State<'_, AppState>,
) -> Result<Option<LanMatchInfo>, String> {
    state.lan.respond_invite(accept).await
}

#[tauri::command]
async fn lan_send_move(
    from_row: u8,
    from_col: u8,
    to_row: u8,
    to_col: u8,
    ply: usize,
    remaining_ms: Option<u64>,
    state: State<'_, AppState>,
) -> Result<(), String> {
    state
        .lan
        .send_move(from_row, from_col, to_row, to_col, ply, remaining_ms)
        .await
}

#[tauri::command]
async fn lan_request_undo(state: State<'_, AppState>) -> Result<(), String> {
    state.lan.request_undo().await
}

#[tauri::command]
async fn lan_respond_undo(accepted: bool, state: State<'_, AppState>) -> Result<(), String> {
    state.lan.respond_undo(accepted).await
}

#[tauri::command]
async fn lan_offer_draw(state: State<'_, AppState>) -> Result<(), String> {
    state.lan.offer_draw().await
}

#[tauri::command]
async fn lan_respond_draw(accepted: bool, state: State<'_, AppState>) -> Result<(), String> {
    state.lan.respond_draw(accepted).await
}

#[tauri::command]
async fn lan_resign(state: State<'_, AppState>) -> Result<(), String> {
    state.lan.resign().await
}

#[tauri::command]
async fn lan_request_rematch(state: State<'_, AppState>) -> Result<(), String> {
    state.lan.request_rematch().await
}

#[tauri::command]
async fn lan_respond_rematch(
    accepted: bool,
    state: State<'_, AppState>,
) -> Result<Option<Side>, String> {
    state.lan.respond_rematch(accepted).await
}

#[tauri::command]
async fn lan_send_chat(text: String, state: State<'_, AppState>) -> Result<(), String> {
    state.lan.send_chat(text).await
}

#[tauri::command]
async fn lan_leave_match(state: State<'_, AppState>) -> Result<(), String> {
    state.lan.leave_match().await;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let lan = LanManager::new();
            let mut rx = lan.subscribe();
            let handle = app.handle().clone();

            tauri::async_runtime::spawn(async move {
                loop {
                    match rx.recv().await {
                        Ok(ev) => {
                            let _ = handle.emit("lan:event", &ev);
                        }
                        Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
                        Err(tokio::sync::broadcast::error::RecvError::Closed) => break,
                    }
                }
            });

            app.manage(AppState {
                session: Mutex::new(GameSession::new()),
                lan,
            });

            #[cfg(desktop)]
            {
                use tauri::menu::{MenuBuilder, SubmenuBuilder};
                let game_menu = SubmenuBuilder::new(app, "对局")
                    .text("menu_new_game", "新局")
                    .text("menu_undo", "悔棋")
                    .separator()
                    .text("menu_copy_fen", "复制当前 FEN")
                    .text("menu_copy_pgn", "复制中文 PGN 棋谱")
                    .build()?;
                let view_menu = SubmenuBuilder::new(app, "视图")
                    .text("menu_flip_board", "翻转棋盘")
                    .text("menu_face_to_face", "切换面对面棋子朝向")
                    .text("menu_toggle_theme", "切换深浅色主题")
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
            new_game,
            load_fen,
            play_move,
            undo_move,
            resign_game,
            agree_draw,
            timeout_loss,
            export_pgn,
            lan_start,
            lan_stop,
            lan_get_state,
            lan_refresh,
            lan_send_invite,
            lan_cancel_invite,
            lan_respond_invite,
            lan_send_move,
            lan_request_undo,
            lan_respond_undo,
            lan_offer_draw,
            lan_respond_draw,
            lan_resign,
            lan_request_rematch,
            lan_respond_rematch,
            lan_send_chat,
            lan_leave_match,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Xiangqi Studio");
}
