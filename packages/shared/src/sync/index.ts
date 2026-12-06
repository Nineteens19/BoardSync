export type SyncMode = 'IDLE' | 'BUFFERING' | 'LIVE' | 'DISCONNECTED';

export interface SyncBoardItem {
  id: string;
  columnId: string | null;
  swimlaneId: string | null;
  assigneeId: string | null;
  rankCode: string;
  version: number;
  title: string;
  remainingWork: number;
  deletedAt: string | null;
}

export interface BoardSnapshot {
  snapshotVersion: number;
  items: readonly SyncBoardItem[];
}

export type BoardEvent =
  | {
      type: 'ITEM_UPSERTED';
      item: SyncBoardItem;
    }
  | {
      type: 'ITEM_DELETED';
      itemId: string;
      version: number;
    };

export interface CardMovePatch {
  itemId: string;
  columnId: string | null;
  swimlaneId: string | null;
  rankCode: string;
  assigneeId?: string | null;
}

export interface PendingOptimisticTx {
  txId: string;
  itemId: string;
  previousItem: SyncBoardItem;
  patch: CardMovePatch;
}

export interface SyncState {
  mode: SyncMode;
  itemsById: Record<string, SyncBoardItem>;
  eventQueue: BoardEvent[];
  pendingTxMap: Record<string, PendingOptimisticTx>;
}

export function createInitialState(): SyncState {
  return {
    mode: 'IDLE',
    itemsById: {},
    eventQueue: [],
    pendingTxMap: {},
  };
}

export function onSocketConnected(state: SyncState): SyncState {
  return {
    ...state,
    mode: 'BUFFERING',
    eventQueue: [],
  };
}

export function onSocketDisconnected(state: SyncState): SyncState {
  return {
    ...state,
    mode: 'DISCONNECTED',
  };
}

function applyEventIfNewer(
  itemsById: Record<string, SyncBoardItem>,
  event: BoardEvent,
): Record<string, SyncBoardItem> {
  if (event.type === 'ITEM_UPSERTED') {
    const existing = itemsById[event.item.id];
    if (existing && existing.version >= event.item.version) {
      return itemsById;
    }
    return {
      ...itemsById,
      [event.item.id]: event.item,
    };
  }

  const existing = itemsById[event.itemId];
  if (existing && existing.version >= event.version) {
    return itemsById;
  }
  const next = { ...itemsById };
  delete next[event.itemId];
  return next;
}

export function onSocketEventReceived(state: SyncState, event: BoardEvent): SyncState {
  if (state.mode === 'BUFFERING') {
    return {
      ...state,
      eventQueue: [...state.eventQueue, event],
    };
  }
  if (state.mode === 'LIVE') {
    const nextItems = applyEventIfNewer(state.itemsById, event);
    if (nextItems === state.itemsById) {
      return state;
    }
    return {
      ...state,
      itemsById: nextItems,
    };
  }
  return state;
}

function applyPatchToItem(item: SyncBoardItem, patch: CardMovePatch): SyncBoardItem {
  return {
    ...item,
    columnId: patch.columnId,
    swimlaneId: patch.swimlaneId,
    rankCode: patch.rankCode,
    assigneeId: patch.assigneeId !== undefined ? patch.assigneeId : item.assigneeId,
  };
}

export function onSnapshotLoaded(state: SyncState, snapshot: BoardSnapshot): SyncState {
  let nextItems: Record<string, SyncBoardItem> = {};
  for (const item of snapshot.items) {
    if (item.deletedAt === null) {
      nextItems[item.id] = item;
    }
  }

  // Replay queued events strictly newer than snapshot state per item version
  for (const event of state.eventQueue) {
    const eventVersion = event.type === 'ITEM_UPSERTED' ? event.item.version : event.version;
    const itemId = event.type === 'ITEM_UPSERTED' ? event.item.id : event.itemId;
    const currentItem = nextItems[itemId];
    const baselineVersion = currentItem ? currentItem.version : snapshot.snapshotVersion;
    if (eventVersion > baselineVersion) {
      nextItems = applyEventIfNewer(nextItems, event);
    }
  }

  // Re-apply any still in-flight optimistic moves
  for (const tx of Object.values(state.pendingTxMap)) {
    const base = nextItems[tx.itemId];
    if (base) {
      nextItems[tx.itemId] = applyPatchToItem(base, tx.patch);
    }
  }

  return {
    ...state,
    mode: 'LIVE',
    itemsById: nextItems,
    eventQueue: [],
  };
}

export function applyOptimisticMove(
  state: SyncState,
  txId: string,
  patch: CardMovePatch,
): SyncState {
  const current = state.itemsById[patch.itemId];
  if (!current) {
    return state;
  }
  const updated = applyPatchToItem(current, patch);
  return {
    ...state,
    itemsById: {
      ...state.itemsById,
      [patch.itemId]: updated,
    },
    pendingTxMap: {
      ...state.pendingTxMap,
      [txId]: {
        txId,
        itemId: patch.itemId,
        previousItem: current,
        patch,
      },
    },
  };
}

export function commitOptimisticMove(
  state: SyncState,
  txId: string,
  confirmed: SyncBoardItem,
): SyncState {
  const nextPending = { ...state.pendingTxMap };
  delete nextPending[txId];
  const existing = state.itemsById[confirmed.id];
  const nextItem = existing && existing.version > confirmed.version ? existing : confirmed;
  return {
    ...state,
    itemsById: {
      ...state.itemsById,
      [confirmed.id]: nextItem,
    },
    pendingTxMap: nextPending,
  };
}

export function rollbackOptimisticMove(state: SyncState, txId: string): SyncState {
  const tx = state.pendingTxMap[txId];
  if (!tx) {
    return state;
  }
  const nextPending = { ...state.pendingTxMap };
  delete nextPending[txId];

  const current = state.itemsById[tx.itemId];
  // If a newer canonical server update already arrived, keep the newer server state
  if (current && current.version > tx.previousItem.version) {
    return {
      ...state,
      pendingTxMap: nextPending,
    };
  }

  return {
    ...state,
    itemsById: {
      ...state.itemsById,
      [tx.itemId]: tx.previousItem,
    },
    pendingTxMap: nextPending,
  };
}

export const ReplayQueueStateMachine = {
  createInitialState,
  onSocketConnected,
  onSocketDisconnected,
  onSocketEventReceived,
  onSnapshotLoaded,
  applyOptimisticMove,
  commitOptimisticMove,
  rollbackOptimisticMove,
};
