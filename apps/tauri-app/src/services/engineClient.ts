/**
 * Dual-transport engine bridge:
 *  - Inside Tauri v2 Desktop / Android: invokes Rust `xiangqi-core` + `xiangqi-nnue` directly.
 *  - Remote 4x3080 SI mode: streams `RemoteSiMessage` over WebSocket to `xiangqi-si` server.
 *  - Standalone browser preview: falls back cleanly to `BrowserFallbackSession`.
 */

import {
  BoardSnapshot,
  EngineRuntimeStatus,
  EngineTarget,
  RemoteSiConnectionInfo,
  SearchInfo,
  SearchRequest,
  Wdl,
} from '../types/protocol';
import { BrowserFallbackSession } from './browserFallback';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

class EngineClient {
  private fallback = new BrowserFallbackSession();
  private ws: WebSocket | null = null;
  private activeRemoteReqId: string | null = null;

  async getSnapshot(): Promise<BoardSnapshot> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<BoardSnapshot>('get_snapshot');
    }
    return this.fallback.snapshot();
  }

  async getEngineStatus(): Promise<EngineRuntimeStatus> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<EngineRuntimeStatus>('get_engine_status');
    }
    return {
      nnueLoaded: false,
      openingBookEntries: 0,
      threads: navigator.hardwareConcurrency || 4,
    };
  }

  async newGame(): Promise<BoardSnapshot> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<BoardSnapshot>('new_game');
    }
    this.fallback.reset();
    return this.fallback.snapshot();
  }

  async loadFen(fen: string): Promise<BoardSnapshot> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<BoardSnapshot>('load_fen', { fen });
    }
    return this.fallback.loadFen(fen);
  }

  async playMove(
    fromRow: number,
    fromCol: number,
    toRow: number,
    toCol: number,
    wdl: Wdl | null = null,
    scoreCp: number | null = null
  ): Promise<BoardSnapshot> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<BoardSnapshot>('play_move', {
        fromRow,
        fromCol,
        toRow,
        toCol,
        wdl,
        scoreCp,
      });
    }
    return this.fallback.playMove(fromRow, fromCol, toRow, toCol, wdl, scoreCp);
  }

  async undoMove(plies: number): Promise<BoardSnapshot> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<BoardSnapshot>('undo_move', { plies });
    }
    return this.fallback.undo(plies);
  }

  async cancelSearch(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.activeRemoteReqId) {
      this.ws.send(JSON.stringify({ op: 'stop', requestId: this.activeRemoteReqId }));
      this.activeRemoteReqId = null;
    }
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('cancel_ai_search');
    }
  }

  async pingRemoteSi(url: string): Promise<RemoteSiConnectionInfo> {
    const t0 = performance.now();
    return new Promise((resolve) => {
      try {
        const ws = new WebSocket(url);
        const timer = window.setTimeout(() => {
          ws.close();
          resolve({
            url,
            connected: false,
            modelName: null,
            gpuDevices: [],
            latencyMs: null,
            error: '连接超时，请确认 4×3080 xiangqi-si 服务已启动',
          });
        }, 3500);

        ws.onopen = () => {
          ws.send(JSON.stringify({ op: 'ping' }));
        };
        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data));
            if (msg.op === 'pong') {
              window.clearTimeout(timer);
              ws.close();
              resolve({
                url,
                connected: true,
                modelName: msg.modelName ?? 'Xiangqi SI',
                gpuDevices: msg.gpuDevices ?? [],
                latencyMs: Math.round(performance.now() - t0),
                error: null,
              });
            }
          } catch {
            // ignore malformed frames
          }
        };
        ws.onerror = () => {
          window.clearTimeout(timer);
          resolve({
            url,
            connected: false,
            modelName: null,
            gpuDevices: [],
            latencyMs: null,
            error: '无法连接远程服务器（请检查地址与防火墙）',
          });
        };
      } catch (e) {
        resolve({
          url,
          connected: false,
          modelName: null,
          gpuDevices: [],
          latencyMs: null,
          error: e instanceof Error ? e.message : '无效的 WebSocket 地址',
        });
      }
    });
  }

  async search(
    request: SearchRequest,
    target: EngineTarget,
    remoteUrl: string,
    onInfo: (info: SearchInfo) => void
  ): Promise<SearchInfo> {
    if (target === 'remoteSi') {
      return this.searchRemoteSi(remoteUrl, request, onInfo);
    }

    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      const { listen } = await import('@tauri-apps/api/event');
      const unlisten = await listen<SearchInfo>('search:info', (event) => {
        onInfo(event.payload);
      });
      try {
        return await invoke<SearchInfo>('start_ai_search', { request });
      } finally {
        unlisten();
      }
    }

    return this.fallback.search(request, onInfo);
  }

  private searchRemoteSi(
    url: string,
    request: SearchRequest,
    onInfo: (info: SearchInfo) => void
  ): Promise<SearchInfo> {
    return new Promise((resolve, reject) => {
      const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      this.activeRemoteReqId = requestId;
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ op: 'analyze', requestId, request }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.op === 'searchUpdate' && msg.requestId === requestId) {
            const info = msg.info as SearchInfo;
            onInfo(info);
            if (info.isFinal) {
              this.activeRemoteReqId = null;
              ws.close();
              resolve(info);
            }
          } else if (msg.op === 'error') {
            this.activeRemoteReqId = null;
            ws.close();
            reject(new Error(msg.message || '远程 SI 引擎错误'));
          }
        } catch (err) {
          reject(err);
        }
      };
      ws.onerror = () => {
        this.activeRemoteReqId = null;
        reject(new Error('远程 4×3080 SI WebSocket 连接断开'));
      };
    });
  }

  async subscribeMenuActions(handler: (action: string) => void): Promise<() => void> {
    if (!isTauriRuntime()) return () => {};
    const { listen } = await import('@tauri-apps/api/event');
    return listen<string>('menu:action', (event) => handler(event.payload));
  }
}

export const engineClient = new EngineClient();
