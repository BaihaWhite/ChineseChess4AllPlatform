/**
 * Unified Tauri v2 + Browser preview bridge for core rules (`xiangqi-core`),
 * real-time LAN multiplayer (`xiangqi-net`), and future remote 4x3080 SI ping checks.
 */

import {
  BoardSnapshot,
  LanEvent,
  LanMatchInfo,
  LanStateSnapshot,
  Side,
  SidePreference,
  TimeControl,
} from '../types/protocol';
import { BrowserBroadcastLan, BrowserFallbackSession } from './browserFallback';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

class StudioClient {
  private fallbackSession = new BrowserFallbackSession();
  private fallbackLan = new BrowserBroadcastLan();

  // --- Core Game Session ---

  async getSnapshot(): Promise<BoardSnapshot> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<BoardSnapshot>('get_snapshot');
    }
    return this.fallbackSession.snapshot();
  }

  async newGame(): Promise<BoardSnapshot> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<BoardSnapshot>('new_game');
    }
    return this.fallbackSession.reset();
  }

  async loadFen(fen: string): Promise<BoardSnapshot> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<BoardSnapshot>('load_fen', { fen });
    }
    return this.fallbackSession.loadFen(fen);
  }

  async playMove(
    fromRow: number,
    fromCol: number,
    toRow: number,
    toCol: number
  ): Promise<BoardSnapshot> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<BoardSnapshot>('play_move', { fromRow, fromCol, toRow, toCol });
    }
    return this.fallbackSession.playMove(fromRow, fromCol, toRow, toCol);
  }

  async undoMove(plies: number): Promise<BoardSnapshot> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<BoardSnapshot>('undo_move', { plies });
    }
    return this.fallbackSession.undo(plies);
  }

  async resignGame(side: Side, reason?: string): Promise<BoardSnapshot> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<BoardSnapshot>('resign_game', { side, reason: reason ?? null });
    }
    return this.fallbackSession.resign(side, reason);
  }

  async agreeDraw(reason?: string): Promise<BoardSnapshot> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<BoardSnapshot>('agree_draw', { reason: reason ?? null });
    }
    return this.fallbackSession.agreeDraw(reason);
  }

  async timeoutLoss(side: Side): Promise<BoardSnapshot> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<BoardSnapshot>('timeout_loss', { side });
    }
    return this.fallbackSession.timeoutLoss(side);
  }

  async exportPgn(redName: string, blackName: string, event: string): Promise<string> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<string>('export_pgn', { redName, blackName, event });
    }
    return this.fallbackSession.exportPgn(redName, blackName, event);
  }

  // --- Real-Time LAN Multiplayer ---

  async lanStart(nickname: string): Promise<LanStateSnapshot> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<LanStateSnapshot>('lan_start', { nickname });
    }
    return this.fallbackLan.start(nickname);
  }

  async lanStop(): Promise<void> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('lan_stop');
      return;
    }
    this.fallbackLan.stop();
  }

  async lanGetState(): Promise<LanStateSnapshot> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<LanStateSnapshot>('lan_get_state');
    }
    return this.fallbackLan.state();
  }

  async lanRefresh(): Promise<void> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('lan_refresh');
      return;
    }
    this.fallbackLan.refresh();
  }

  async lanSendInvite(
    ip: string,
    port: number,
    inviterSide: SidePreference,
    timeControl: TimeControl
  ): Promise<void> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('lan_send_invite', { ip, port, inviterSide, timeControl });
      return;
    }
    this.fallbackLan.sendInvite(ip, port, inviterSide, timeControl);
  }

  async lanCancelInvite(): Promise<void> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('lan_cancel_invite');
      return;
    }
    this.fallbackLan.cancelInvite();
  }

  async lanRespondInvite(accept: boolean): Promise<LanMatchInfo | null> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<LanMatchInfo | null>('lan_respond_invite', { accept });
    }
    return this.fallbackLan.respondInvite(accept);
  }

  async lanSendMove(
    fromRow: number,
    fromCol: number,
    toRow: number,
    toCol: number,
    ply: number,
    remainingMs: number | null
  ): Promise<void> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('lan_send_move', { fromRow, fromCol, toRow, toCol, ply, remainingMs });
      return;
    }
    this.fallbackLan.sendMove(fromRow, fromCol, toRow, toCol, ply, remainingMs);
  }

  async lanRequestUndo(): Promise<void> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('lan_request_undo');
      return;
    }
    this.fallbackLan.requestUndo();
  }

  async lanRespondUndo(accepted: boolean): Promise<void> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('lan_respond_undo', { accepted });
      return;
    }
    this.fallbackLan.respondUndo(accepted);
  }

  async lanOfferDraw(): Promise<void> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('lan_offer_draw');
      return;
    }
    this.fallbackLan.offerDraw();
  }

  async lanRespondDraw(accepted: boolean): Promise<void> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('lan_respond_draw', { accepted });
      return;
    }
    this.fallbackLan.respondDraw(accepted);
  }

  async lanResign(): Promise<void> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('lan_resign');
      return;
    }
    this.fallbackLan.resign();
  }

  async lanRequestRematch(): Promise<void> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('lan_request_rematch');
      return;
    }
    this.fallbackLan.requestRematch();
  }

  async lanRespondRematch(accepted: boolean): Promise<Side | null> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<Side | null>('lan_respond_rematch', { accepted });
    }
    return this.fallbackLan.respondRematch(accepted);
  }

  async lanSendChat(text: string): Promise<void> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('lan_send_chat', { text });
      return;
    }
    this.fallbackLan.sendChat(text);
  }

  async lanLeaveMatch(): Promise<void> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('lan_leave_match');
      return;
    }
    this.fallbackLan.leaveMatch();
  }

  async subscribeLanEvents(handler: (ev: LanEvent) => void): Promise<() => void> {
    if (isTauriRuntime()) {
      const { listen } = await import('@tauri-apps/api/event');
      return listen<LanEvent>('lan:event', (event) => handler(event.payload));
    }
    return this.fallbackLan.subscribe(handler);
  }

  async subscribeMenuActions(handler: (action: string) => void): Promise<() => void> {
    if (!isTauriRuntime()) return () => {};
    const { listen } = await import('@tauri-apps/api/event');
    return listen<string>('menu:action', (event) => handler(event.payload));
  }
}

export const studioClient = new StudioClient();
