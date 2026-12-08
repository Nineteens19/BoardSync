export interface WsBroadcastWorkItem {
  id: string;
  projectId: string;
  parentId: string | null;
  iterationId: string | null;
  columnId: string | null;
  swimlaneId: string | null;
  assigneeId: string | null;
  type: 'EPIC' | 'FEATURE' | 'STORY' | 'TASK' | 'BUG';
  bugLevel: 'TASK_LEVEL' | 'STORY_LEVEL' | null;
  title: string;
  state: string;
  priority: number;
  activity: string;
  storyPoints: number;
  originalEstimate: number;
  completedWork: number;
  remainingWork: number;
  plannedStartDate: string | null;
  dueDate: string | null;
  rankCode: string;
  version: number;
  deletedAt: string | null;
}

export type ServerBoardWsMessage =
  | { type: 'CONNECTED'; projectId: string; visibilityScope: string; serverTime: string }
  | { type: 'PING'; ts: number }
  | { type: 'PONG'; ts: number }
  | { type: 'ITEM_UPSERTED'; projectId: string; item: WsBroadcastWorkItem }
  | { type: 'ITEM_DELETED'; projectId: string; itemId: string; assigneeId: string | null; version: number }
  | { type: 'BOARD_REBALANCED'; projectId: string; columnId: string; rebalancedAt: string }
  | { type: 'BOARD_CONFIG_UPDATED'; projectId: string; updatedAt: string };

export interface RealtimeSyncClientCallbacks {
  onSocketConnected: () => void;
  onSocketDisconnected: () => void;
  onBoardEvent: (event: ServerBoardWsMessage) => void;
  fetchSnapshot: () => Promise<void>;
}

/**
 * Implements Initial Dual-Fetch & 4-Step WebSocket Reconnect Replay Queue (US-22):
 * 1. Opens WSS connection -> store enters BUFFERING
 * 2. Fires REST snapshot fetch in parallel while incoming WS frames queue in ReplayQueueStateMachine
 * 3. Snapshot completes -> store replays queued events strictly newer than snapshot -> LIVE
 * 4. On unexpected disconnect -> exponential backoff reconnect (1s -> 15s) repeating Steps 1-3
 */
export class RealtimeSyncClient {
  private ws: WebSocket | null = null;
  private closed = false;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly projectId: string,
    private readonly callbacks: RealtimeSyncClientCallbacks,
  ) {}

  start(): void {
    this.closed = false;
    this.connect();
  }

  stop(): void {
    this.closed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      const sock = this.ws;
      this.ws = null;
      sock.onclose = null;
      sock.onerror = null;
      sock.onmessage = null;
      sock.onopen = null;
      sock.close(1000, 'Client unmounted');
    }
  }

  private buildWsUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const base = import.meta.env.BASE_URL.replace(/\/+$/, '');
    return `${proto}//${window.location.host}${base}/ws/v1/boards/${encodeURIComponent(this.projectId)}`;
  }

  private connect(): void {
    if (this.closed) return;
    const ws = new WebSocket(this.buildWsUrl());
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectAttempt = 0;
      this.callbacks.onSocketConnected();
      // Step 2: Fetch authoritative snapshot while socket is in BUFFERING mode
      void this.callbacks.fetchSnapshot();
    };

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data)) as ServerBoardWsMessage;
        if (msg.type === 'PING') {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'PONG', ts: Date.now() }));
          }
          return;
        }
        if (msg.type === 'PONG' || msg.type === 'CONNECTED') {
          return;
        }
        if (msg.type === 'BOARD_REBALANCED' || msg.type === 'BOARD_CONFIG_UPDATED') {
          // Reload full snapshot cleanly after column rebalance or board config change
          this.callbacks.onSocketConnected();
          void this.callbacks.fetchSnapshot();
          return;
        }
        this.callbacks.onBoardEvent(msg);
      } catch {
        // Ignore malformed frames
      }
    };

    ws.onerror = () => {
      // onclose will trigger backoff reconnect
    };

    ws.onclose = () => {
      if (this.closed) return;
      this.callbacks.onSocketDisconnected();
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
    if (this.closed || this.reconnectTimer) return;
    this.reconnectAttempt += 1;
    const delayMs = Math.min(1000 * 2 ** (this.reconnectAttempt - 1), 15_000);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delayMs);
  }
}
