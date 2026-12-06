import {
  ReplayQueueStateMachine,
  type BoardEvent,
  type SyncBoardItem,
  type SyncState,
} from '@boardsync/shared';
import { create } from 'zustand';
import { ApiError, apiRequest } from '../lib/api-client.js';
import type { ServerBoardWsMessage, WsBroadcastWorkItem } from '../lib/realtime-client.js';
import { toast as globalToast } from './toast.store.js';

export interface WorkItemViewDTO {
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
  description: string;
  acceptanceCriteria: string;
  valueArea: string;
  priority: number;
  state: string;
  activity: string;
  storyPoints: number;
  originalEstimate: number;
  completedWork: number;
  remainingWork: number;
  plannedStartDate: string | null;
  dueDate: string | null;
  rankCode: string;
  version: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface BoardColumnDTO {
  id: string;
  projectId: string;
  name: string;
  wipLimit: number;
  sortOrder: number;
  mappedState: 'NEW' | 'ACTIVE' | 'RESOLVED' | 'CLOSED';
}

export interface SwimlaneDTO {
  id: string;
  projectId: string;
  name: string;
  sortOrder: number;
  isDefault: boolean;
}

export interface AncestorContextDTO {
  id: string;
  parentId: string | null;
  type: string;
  title: string;
  state: string;
}

export interface BoardMemberDTO {
  userId: string;
  displayName: string;
  email: string;
}

export interface SprintOptionDTO {
  id: string;
  projectId: string;
  name: string;
  startDate: string;
  endDate: string;
  status: 'PLANNED' | 'ACTIVE' | 'COMPLETED';
}

export interface BoardSnapshotApiResponse {
  projectId: string;
  snapshotVersion: number;
  columns: BoardColumnDTO[];
  swimlanes: SwimlaneDTO[];
  items: WorkItemViewDTO[];
  ancestorContext: Record<string, AncestorContextDTO>;
  members: BoardMemberDTO[];
}

interface BoardStoreState {
  projectId: string | null;
  activeIterationId: string | null;
  syncState: SyncState;
  itemMetaById: Record<string, WorkItemViewDTO>;
  columns: BoardColumnDTO[];
  swimlanes: SwimlaneDTO[];
  ancestorContext: Record<string, AncestorContextDTO>;
  members: BoardMemberDTO[];
  loading: boolean;
  toast: { type: 'info' | 'warning' | 'error'; message: string } | null;

  clearToast: () => void;
  setToast: (toast: { type: 'info' | 'warning' | 'error'; message: string } | null) => void;
  onWsConnected: () => void;
  onWsDisconnected: () => void;
  onWsEvent: (msg: ServerBoardWsMessage) => void;
  fetchSnapshot: (projectId: string, iterationId?: string) => Promise<void>;
  optimisticMoveCard: (params: {
    itemId: string;
    columnId: string;
    swimlaneId: string | null;
    rankCode: string;
  }) => Promise<void>;
  upsertLocalItem: (item: WorkItemViewDTO) => void;
  removeLocalItem: (itemId: string) => void;
}

function toSyncItem(item: WorkItemViewDTO | WsBroadcastWorkItem): SyncBoardItem {
  return {
    id: item.id,
    columnId: item.columnId,
    swimlaneId: item.swimlaneId,
    assigneeId: item.assigneeId,
    rankCode: item.rankCode,
    version: item.version,
    title: item.title,
    remainingWork: item.remainingWork,
    deletedAt: item.deletedAt,
  };
}

function mergeWsItemIntoMeta(
  existing: WorkItemViewDTO | undefined,
  wsItem: WsBroadcastWorkItem,
): WorkItemViewDTO {
  return {
    ...(existing ?? {
      description: '',
      acceptanceCriteria: '',
      valueArea: 'BUSINESS',
      createdBy: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
    ...wsItem,
    updatedAt: new Date().toISOString(),
  };
}

export const useBoardStore = create<BoardStoreState>((set, get) => ({
  projectId: null,
  activeIterationId: null,
  syncState: ReplayQueueStateMachine.createInitialState(),
  itemMetaById: {},
  columns: [],
  swimlanes: [],
  ancestorContext: {},
  members: [],
  loading: false,
  toast: null,

  clearToast: () => set({ toast: null }),
  setToast: (toast) => set({ toast }),

  onWsConnected: () => {
    set((state) => ({
      syncState: ReplayQueueStateMachine.onSocketConnected(state.syncState),
    }));
  },

  onWsDisconnected: () => {
    set((state) => ({
      syncState: ReplayQueueStateMachine.onSocketDisconnected(state.syncState),
    }));
  },

  onWsEvent: (msg) => {
    if (msg.type === 'ITEM_UPSERTED') {
      const boardEvent: BoardEvent = {
        type: 'ITEM_UPSERTED',
        item: toSyncItem(msg.item),
      };
      set((state) => {
        const nextSync = ReplayQueueStateMachine.onSocketEventReceived(state.syncState, boardEvent);
        const existingMeta = state.itemMetaById[msg.item.id];
        const nextMeta =
          !existingMeta || msg.item.version > existingMeta.version
            ? {
                ...state.itemMetaById,
                [msg.item.id]: mergeWsItemIntoMeta(existingMeta, msg.item),
              }
            : state.itemMetaById;
        return { syncState: nextSync, itemMetaById: nextMeta };
      });
    } else if (msg.type === 'ITEM_DELETED') {
      const boardEvent: BoardEvent = {
        type: 'ITEM_DELETED',
        itemId: msg.itemId,
        version: msg.version,
      };
      set((state) => {
        const nextSync = ReplayQueueStateMachine.onSocketEventReceived(state.syncState, boardEvent);
        const nextMeta = { ...state.itemMetaById };
        delete nextMeta[msg.itemId];
        return { syncState: nextSync, itemMetaById: nextMeta };
      });
    }
  },

  fetchSnapshot: async (projectId: string, iterationId?: string) => {
    const normalizedIterationId = iterationId || null;
    const prev = get();
    const projectChanged = prev.projectId !== projectId;
    const sprintChanged = prev.activeIterationId !== normalizedIterationId;

    if (projectChanged) {
      set({
        loading: true,
        projectId,
        activeIterationId: normalizedIterationId,
        syncState: ReplayQueueStateMachine.createInitialState(),
        itemMetaById: {},
        columns: [],
        swimlanes: [],
        ancestorContext: {},
        members: [],
      });
    } else if (sprintChanged) {
      set({
        loading: true,
        activeIterationId: normalizedIterationId,
        syncState: ReplayQueueStateMachine.createInitialState(),
        itemMetaById: {},
      });
    } else {
      set({ loading: true, projectId, activeIterationId: normalizedIterationId });
    }

    try {
      const qs = normalizedIterationId
        ? `?iterationId=${encodeURIComponent(normalizedIterationId)}`
        : '';
      const data = await apiRequest<BoardSnapshotApiResponse>(
        `/api/v1/projects/${projectId}/board${qs}`,
      );
      const nextMeta: Record<string, WorkItemViewDTO> = {};
      for (const item of data.items) {
        nextMeta[item.id] = item;
      }

      set((state) => {
        // Ignore stale responses if user already switched project or sprint
        if (state.projectId !== projectId || state.activeIterationId !== normalizedIterationId) {
          return state;
        }
        const nextSync = ReplayQueueStateMachine.onSnapshotLoaded(state.syncState, {
          snapshotVersion: data.snapshotVersion,
          items: data.items.map(toSyncItem),
        });
        // Preserve any newer item metadata that arrived via buffered WS events
        for (const [id, synced] of Object.entries(nextSync.itemsById)) {
          const cur = nextMeta[id] ?? state.itemMetaById[id];
          if (cur) {
            nextMeta[id] = {
              ...cur,
              columnId: synced.columnId,
              swimlaneId: synced.swimlaneId,
              assigneeId: synced.assigneeId,
              rankCode: synced.rankCode,
              version: synced.version,
              title: synced.title,
              remainingWork: synced.remainingWork,
            };
          }
        }
        return {
          projectId,
          activeIterationId: normalizedIterationId,
          syncState: nextSync,
          itemMetaById: nextMeta,
          columns: data.columns,
          swimlanes: data.swimlanes,
          ancestorContext: data.ancestorContext,
          members: data.members,
          loading: false,
        };
      });
    } catch (err) {
      set({
        loading: false,
        toast: {
          type: 'error',
          message: err instanceof Error ? err.message : 'Failed to load board snapshot.',
        },
      });
    }
  },

  optimisticMoveCard: async ({ itemId, columnId, swimlaneId, rankCode }) => {
    const state = get();
    const currentItem = state.syncState.itemsById[itemId];
    const currentMeta = state.itemMetaById[itemId];
    if (!currentItem || !currentMeta) return;

    const txId = `tx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const expectedVersion = currentItem.version;
    const targetCol = state.columns.find((c) => c.id === columnId);

    // Step 1: Optimistic update immediately
    set((prev) => {
      const nextSync = ReplayQueueStateMachine.applyOptimisticMove(prev.syncState, txId, {
        itemId,
        columnId,
        swimlaneId,
        rankCode,
      });
      const updatedMeta: WorkItemViewDTO = {
        ...currentMeta,
        columnId,
        swimlaneId,
        rankCode,
        state: targetCol ? targetCol.mappedState : currentMeta.state,
        remainingWork: targetCol?.mappedState === 'CLOSED' ? 0 : currentMeta.remainingWork,
      };
      return {
        syncState: nextSync,
        itemMetaById: { ...prev.itemMetaById, [itemId]: updatedMeta },
      };
    });

    try {
      const res = await apiRequest<{
        item: WorkItemViewDTO;
        wipWarning: { exceeded: boolean; currentCount: number; wipLimit: number };
      }>(`/api/v1/work-items/${itemId}/move`, {
        method: 'PATCH',
        body: JSON.stringify({
          columnId,
          swimlaneId,
          rankCode,
          version: expectedVersion,
        }),
      });

      if (res.wipWarning.exceeded) {
        globalToast.warning(
          `WIP Limit เกินกำหนด (${res.wipWarning.currentCount}/${res.wipWarning.wipLimit})`,
          'ย้ายการ์ดแล้ว แต่จำนวนการ์ดในคอลัมน์นี้เกินขีดจำกัดที่ตั้งไว้',
        );
      } else {
        globalToast.success(
          'ย้ายการ์ดเรียบร้อยแล้ว',
          targetCol ? `ย้ายไปยังคอลัมน์ "${targetCol.name}"` : undefined,
        );
      }

      set((prev) => ({
        syncState: ReplayQueueStateMachine.commitOptimisticMove(
          prev.syncState,
          txId,
          toSyncItem(res.item),
        ),
        itemMetaById: { ...prev.itemMetaById, [res.item.id]: res.item },
        toast: res.wipWarning.exceeded
          ? {
              type: 'warning',
              message: `WIP Limit exceeded (${res.wipWarning.currentCount}/${res.wipWarning.wipLimit})`,
            }
          : prev.toast,
      }));
    } catch (err) {
      const errorMsg =
        err instanceof ApiError && err.status === 409
          ? 'เกิดการแก้ไขพร้อมกัน (409 Conflict) — กำลังซิงค์บอร์ดล่าสุด...'
          : err instanceof Error
            ? err.message
            : 'Move failed.';
      globalToast.error('ย้ายการ์ดไม่สำเร็จ', errorMsg);

      // Rollback optimistic move cleanly on 409 Conflict or 403 Forbidden (US-20)
      set((prev) => {
        const rolledSync = ReplayQueueStateMachine.rollbackOptimisticMove(prev.syncState, txId);
        const restored = rolledSync.itemsById[itemId];
        const nextMeta = { ...prev.itemMetaById };
        if (restored) {
          nextMeta[itemId] = {
            ...currentMeta,
            columnId: restored.columnId,
            swimlaneId: restored.swimlaneId,
            rankCode: restored.rankCode,
            version: restored.version,
          };
        }
        return {
          syncState: rolledSync,
          itemMetaById: nextMeta,
          toast: { type: 'error', message: errorMsg },
        };
      });

      if (err instanceof ApiError && err.status === 409 && state.projectId) {
        await get().fetchSnapshot(state.projectId, state.activeIterationId ?? undefined);
      }
    }
  },

  upsertLocalItem: (item) => {
    set((prev) => ({
      syncState: ReplayQueueStateMachine.onSocketEventReceived(prev.syncState, {
        type: 'ITEM_UPSERTED',
        item: toSyncItem(item),
      }),
      itemMetaById: { ...prev.itemMetaById, [item.id]: item },
    }));
  },

  removeLocalItem: (itemId) => {
    set((prev) => {
      const nextMeta = { ...prev.itemMetaById };
      delete nextMeta[itemId];
      const existing = prev.syncState.itemsById[itemId];
      return {
        syncState: ReplayQueueStateMachine.onSocketEventReceived(prev.syncState, {
          type: 'ITEM_DELETED',
          itemId,
          version: (existing?.version ?? 0) + 1,
        }),
        itemMetaById: nextMeta,
      };
    });
  },
}));
