import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine';
import {
  draggable,
  dropTargetForElements,
  monitorForElements,
} from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import {
  attachClosestEdge,
  extractClosestEdge,
  type Edge,
} from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge';
import {
  PolicyEvaluator,
  calculateDropPlacement,
  compareRanksAscii,
} from '@boardsync/shared';
import {
  AlertTriangle,
  GripVertical,
  Search,
  Settings2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { apiRequest } from '../../lib/api-client.js';
import { RealtimeSyncClient } from '../../lib/realtime-client.js';
import { useAuthStore } from '../../stores/auth.store.js';
import {
  useBoardStore,
  type BoardColumnDTO,
  type BoardMemberDTO,
  type SwimlaneDTO,
  type WorkItemViewDTO,
} from '../../stores/board.store.js';
import { useProjectStore } from '../../stores/project.store.js';
import { WorkItemDetailDrawer } from '../backlog/WorkItemDetailDrawer.js';

type SwimlaneMode = 'CUSTOM' | 'ASSIGNEE' | 'PARENT_STORY' | 'PRIORITY';

interface DynamicLane {
  key: string;
  label: string;
  customSwimlaneId: string | null;
}

const PRIORITY_LABELS: Record<number, string> = {
  1: 'P1 — Critical',
  2: 'P2 — High',
  3: 'P3 — Normal',
  4: 'P4 — Low',
};

const TYPE_BADGE_CLASSES: Record<string, string> = {
  TASK: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300',
  BUG: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
  STORY: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  FEATURE: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300',
  EPIC: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
};

function BoardCard({
  item,
  columnId,
  swimlaneKey,
  customSwimlaneId,
  assigneeName,
  onSelect,
}: {
  item: WorkItemViewDTO;
  columnId: string;
  swimlaneKey: string;
  customSwimlaneId: string | null;
  assigneeName: string;
  onSelect: (item: WorkItemViewDTO) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [closestEdge, setClosestEdge] = useState<Edge | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    return combine(
      draggable({
        element: el,
        getInitialData: () => ({
          dragType: 'board-card',
          cardId: item.id,
          sourceColumnId: columnId,
          sourceSwimlaneId: item.swimlaneId,
        }),
        onDragStart: () => setDragging(true),
        onDrop: () => setDragging(false),
      }),
      dropTargetForElements({
        element: el,
        canDrop: ({ source }) => source.data.dragType === 'board-card',
        getIsSticky: () => true,
        getData: ({ input, element }) =>
          attachClosestEdge(
            {
              targetType: 'card',
              cardId: item.id,
              columnId,
              swimlaneKey,
              customSwimlaneId,
            },
            {
              element,
              input,
              allowedEdges: ['top', 'bottom'],
            },
          ),
        onDragEnter: ({ self }) => setClosestEdge(extractClosestEdge(self.data)),
        onDrag: ({ self }) => setClosestEdge(extractClosestEdge(self.data)),
        onDragLeave: () => setClosestEdge(null),
        onDrop: () => setClosestEdge(null),
      }),
    );
  }, [item.id, item.swimlaneId, columnId, swimlaneKey, customSwimlaneId]);

  return (
    <div
      ref={ref}
      data-testid="board-card"
      data-card-id={item.id}
      onClick={() => onSelect(item)}
      className={`relative cursor-pointer rounded-lg border bg-white p-3 shadow-xs transition hover:border-indigo-400 dark:bg-slate-900 ${
        dragging
          ? 'border-indigo-500 opacity-50'
          : 'border-slate-200 dark:border-slate-800'
      }`}
    >
      {closestEdge === 'top' && (
        <div className="pointer-events-none absolute -top-1 left-1 right-1 h-0.5 rounded bg-indigo-500" />
      )}
      {closestEdge === 'bottom' && (
        <div className="pointer-events-none absolute -bottom-1 left-1 right-1 h-0.5 rounded bg-indigo-500" />
      )}

      <div className="mb-1.5 flex items-center justify-between gap-1">
        <div className="flex items-center gap-1.5">
          <GripVertical className="h-3.5 w-3.5 text-slate-400" />
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
              TYPE_BADGE_CLASSES[item.type] ?? 'bg-slate-100 text-slate-600'
            }`}
          >
            {item.type}
          </span>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            P{item.priority}
          </span>
        </div>
        <span className="font-mono text-[11px] font-semibold text-slate-500">
          {item.remainingWork}h
        </span>
      </div>

      <div className="line-clamp-2 text-xs font-medium text-slate-900 dark:text-slate-100">
        {item.title}
      </div>

      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
        <span className="truncate">{assigneeName}</span>
        {item.dueDate && <span className="font-mono text-[10px]">{item.dueDate}</span>}
      </div>
    </div>
  );
}

function BoardCell({
  columnId,
  swimlaneKey,
  customSwimlaneId,
  cards,
  memberNameMap,
  onSelectCard,
}: {
  columnId: string;
  swimlaneKey: string;
  customSwimlaneId: string | null;
  cards: WorkItemViewDTO[];
  memberNameMap: Map<string, string>;
  onSelectCard: (item: WorkItemViewDTO) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [isOver, setIsOver] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    return dropTargetForElements({
      element: el,
      canDrop: ({ source }) => source.data.dragType === 'board-card',
      getData: () => ({
        targetType: 'cell',
        columnId,
        swimlaneKey,
        customSwimlaneId,
      }),
      onDragEnter: () => setIsOver(true),
      onDragLeave: () => setIsOver(false),
      onDrop: () => setIsOver(false),
    });
  }, [columnId, swimlaneKey, customSwimlaneId]);

  return (
    <div
      ref={ref}
      data-testid="board-cell"
      data-column-id={columnId}
      data-swimlane-key={swimlaneKey}
      className={`min-h-[120px] space-y-2 rounded-lg border p-2 transition ${
        isOver
          ? 'border-indigo-400 bg-indigo-50/50 dark:border-indigo-500 dark:bg-indigo-950/30'
          : 'border-slate-200/80 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-950/40'
      }`}
    >
      {cards.map((card) => (
        <BoardCard
          key={card.id}
          item={card}
          columnId={columnId}
          swimlaneKey={swimlaneKey}
          customSwimlaneId={customSwimlaneId}
          assigneeName={card.assigneeId ? (memberNameMap.get(card.assigneeId) ?? 'Member') : 'Unassigned'}
          onSelect={onSelectCard}
        />
      ))}
    </div>
  );
}

export function KanbanBoard2DPage() {
  const { t } = useTranslation();
  const { projectId } = useParams<{ projectId: string }>();
  const { user, policy } = useAuthStore();
  const { viewMode, setActiveProject } = useProjectStore();

  const {
    syncState,
    itemMetaById,
    columns,
    swimlanes,
    ancestorContext,
    members,
    loading,
    toast,
    clearToast,
    onWsConnected,
    onWsDisconnected,
    onWsEvent,
    fetchSnapshot,
    optimisticMoveCard,
    upsertLocalItem,
    removeLocalItem,
  } = useBoardStore();

  const [search, setSearch] = useState('');
  const [swimlaneMode, setSwimlaneMode] = useState<SwimlaneMode>('CUSTOM');
  const [showStories, setShowStories] = useState(false); // Q2 = A default Task/Bug only
  const [selectedItem, setSelectedItem] = useState<WorkItemViewDTO | null>(null);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [draftColumns, setDraftColumns] = useState<BoardColumnDTO[]>([]);
  const [draftLanes, setDraftLanes] = useState<SwimlaneDTO[]>([]);
  const [newLaneName, setNewLaneName] = useState('');

  const canConfigure = projectId
    ? PolicyEvaluator.hasPermission(policy, 'board.configure', projectId)
    : false;

  useEffect(() => {
    if (!projectId) return;
    setActiveProject(projectId);

    // Initial Dual-Fetch + 4-Step Replay Queue Realtime Client (US-22)
    const client = new RealtimeSyncClient(projectId, {
      onSocketConnected: onWsConnected,
      onSocketDisconnected: onWsDisconnected,
      onBoardEvent: onWsEvent,
      fetchSnapshot: () => fetchSnapshot(projectId),
    });
    client.start();
    // Fallback initial REST snapshot immediately in case WS handshake takes time
    void fetchSnapshot(projectId);

    return () => {
      client.stop();
    };
  }, [projectId, setActiveProject, onWsConnected, onWsDisconnected, onWsEvent, fetchSnapshot]);

  const memberNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of members as BoardMemberDTO[]) {
      map.set(m.userId, m.displayName);
    }
    return map;
  }, [members]);

  // All active items on board sorted by COLLATE "C" rankCode (preserving hidden items for filter-safe drops)
  const allBoardItems = useMemo(() => {
    return Object.values(itemMetaById)
      .filter((item) => item.deletedAt === null && item.columnId !== null)
      .sort((a, b) => compareRanksAscii(a.rankCode, b.rankCode));
  }, [itemMetaById]);

  // Visible cards after applying Q2 Story toggle, Topbar View Mode (MY_WORK), and Filter-Safe Search
  const visibleBoardItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allBoardItems.filter((item) => {
      if (!showStories) {
        const isTaskLike =
          item.type === 'TASK' || (item.type === 'BUG' && item.bugLevel !== 'STORY_LEVEL');
        if (!isTaskLike) return false;
      } else {
        if (item.type === 'EPIC' || item.type === 'FEATURE') return false;
      }
      if (viewMode === 'MY_WORK' && user && item.assigneeId !== user.id) {
        return false;
      }
      if (q && !item.title.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [allBoardItems, showStories, viewMode, user, search]);

  // Compute swimlane rows for either Custom Swimlanes or Dynamic Grouping (US-19)
  const activeLanes = useMemo<DynamicLane[]>(() => {
    if (swimlaneMode === 'CUSTOM') {
      if (swimlanes.length === 0) {
        return [{ key: 'default', label: 'General', customSwimlaneId: null }];
      }
      return swimlanes.map((l) => ({
        key: l.id,
        label: l.name,
        customSwimlaneId: l.id,
      }));
    }

    if (swimlaneMode === 'ASSIGNEE') {
      const lanes: DynamicLane[] = members.map((m) => ({
        key: `assignee:${m.userId}`,
        label: m.displayName,
        customSwimlaneId: null,
      }));
      lanes.push({ key: 'assignee:unassigned', label: 'Unassigned', customSwimlaneId: null });
      return lanes;
    }

    if (swimlaneMode === 'PARENT_STORY') {
      const parentIds = new Set<string>();
      for (const item of visibleBoardItems) {
        if (item.parentId) parentIds.add(item.parentId);
      }
      const lanes: DynamicLane[] = Array.from(parentIds).map((pid) => {
        const parentItem = itemMetaById[pid] ?? ancestorContext[pid];
        return {
          key: `parent:${pid}`,
          label: parentItem ? parentItem.title : 'Parent Story',
          customSwimlaneId: null,
        };
      });
      lanes.push({ key: 'parent:none', label: 'No Parent Story', customSwimlaneId: null });
      return lanes;
    }

    // PRIORITY
    return [1, 2, 3, 4].map((p) => ({
      key: `priority:${p}`,
      label: PRIORITY_LABELS[p]!,
      customSwimlaneId: null,
    }));
  }, [swimlaneMode, swimlanes, members, visibleBoardItems, itemMetaById, ancestorContext]);

  const defaultCustomSwimlaneId = useMemo(
    () => swimlanes.find((l) => l.isDefault)?.id ?? swimlanes[0]?.id ?? null,
    [swimlanes],
  );

  function getItemLaneKey(item: WorkItemViewDTO): string {
    if (swimlaneMode === 'CUSTOM') {
      return item.swimlaneId ?? defaultCustomSwimlaneId ?? 'default';
    }
    if (swimlaneMode === 'ASSIGNEE') {
      return item.assigneeId ? `assignee:${item.assigneeId}` : 'assignee:unassigned';
    }
    if (swimlaneMode === 'PARENT_STORY') {
      return item.parentId ? `parent:${item.parentId}` : 'parent:none';
    }
    return `priority:${item.priority}`;
  }

  // Pragmatic DnD global monitor handling all 4 cases (1 Target Cell / 2 Targets Card+Cell, Same/Cross)
  useEffect(() => {
    return monitorForElements({
      canMonitor: ({ source }) => source.data.dragType === 'board-card',
      onDrop: ({ source, location }) => {
        const targets = location.current.dropTargets;
        if (targets.length === 0) return;

        const draggedId = String(source.data.cardId);
        const draggedItem = itemMetaById[draggedId];
        if (!draggedItem) return;

        const inner = targets[0]!;
        const targetColumnId = String(inner.data.columnId);
        const targetSwimlaneKey = String(inner.data.swimlaneKey);
        const targetCustomSwimlaneId =
          swimlaneMode === 'CUSTOM'
            ? ((inner.data.customSwimlaneId as string | null) ?? defaultCustomSwimlaneId)
            : draggedItem.swimlaneId;

        const allColumnItems = allBoardItems.filter((i) => i.columnId === targetColumnId);
        const visibleCellItems = visibleBoardItems.filter(
          (i) => i.columnId === targetColumnId && getItemLaneKey(i) === targetSwimlaneKey,
        );

        let targetCardId: string | null = null;
        let closestEdge: 'top' | 'bottom' | null = null;
        if (inner.data.targetType === 'card') {
          targetCardId = String(inner.data.cardId);
          const edge = extractClosestEdge(inner.data);
          closestEdge = edge === 'top' || edge === 'bottom' ? edge : 'bottom';
        }

        const placement = calculateDropPlacement({
          draggedItem: {
            id: draggedItem.id,
            columnId: draggedItem.columnId,
            swimlaneId: draggedItem.swimlaneId,
            rankCode: draggedItem.rankCode,
          },
          targetColumnId,
          targetSwimlaneId: targetCustomSwimlaneId,
          allColumnItems,
          visibleCellItems,
          targetCardId,
          closestEdge,
          withEntropy: true,
        });

        if (!placement.changed) return;

        void optimisticMoveCard({
          itemId: draggedItem.id,
          columnId: placement.columnId,
          swimlaneId: placement.swimlaneId,
          rankCode: placement.rankCode,
        });
      },
    });
  }, [
    itemMetaById,
    allBoardItems,
    visibleBoardItems,
    swimlaneMode,
    defaultCustomSwimlaneId,
    optimisticMoveCard,
  ]);

  function openConfigModal() {
    setDraftColumns(columns.map((c) => ({ ...c })));
    setDraftLanes(swimlanes.map((l) => ({ ...l })));
    setNewLaneName('');
    setShowConfigModal(true);
  }

  async function saveBoardConfig() {
    if (!projectId) return;
    const lanesPayload = [...draftLanes];
    if (newLaneName.trim()) {
      lanesPayload.push({
        id: '',
        projectId,
        name: newLaneName.trim(),
        sortOrder: lanesPayload.length,
        isDefault: false,
      });
    }
    await apiRequest(`/api/v1/projects/${projectId}/board/config`, {
      method: 'PUT',
      body: JSON.stringify({
        columns: draftColumns.map((c, idx) => ({
          id: c.id || undefined,
          name: c.name,
          wipLimit: Number(c.wipLimit) || 0,
          sortOrder: idx + 1,
          mappedState: c.mappedState,
        })),
        swimlanes: lanesPayload.map((l, idx) => ({
          id: l.id || undefined,
          name: l.name,
          sortOrder: idx,
          isDefault: l.isDefault,
        })),
      }),
    });
    setShowConfigModal(false);
    await fetchSnapshot(projectId);
  }

  const syncMode = syncState.mode;
  const connectionBadgeClass =
    syncMode === 'LIVE'
      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
      : syncMode === 'BUFFERING'
        ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
        : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300';

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              data-testid="board-search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('board.searchPlaceholder')}
              className="w-56 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <select
            data-testid="board-swimlane-mode-select"
            value={swimlaneMode}
            onChange={(e) => setSwimlaneMode(e.target.value as SwimlaneMode)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="CUSTOM">{t('board.laneCustom')}</option>
            <option value="ASSIGNEE">{t('board.laneAssignee')}</option>
            <option value="PARENT_STORY">{t('board.laneParent')}</option>
            <option value="PRIORITY">{t('board.lanePriority')}</option>
          </select>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700">
            <input
              data-testid="board-toggle-stories"
              type="checkbox"
              checked={showStories}
              onChange={(e) => setShowStories(e.target.checked)}
            />
            {t('board.showStories')}
          </label>
        </div>

        <div className="flex items-center gap-2">
          <span
            data-testid="board-connection-badge"
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${connectionBadgeClass}`}
          >
            {syncMode === 'LIVE' ? (
              <Wifi className="h-3 w-3" />
            ) : (
              <WifiOff className="h-3 w-3" />
            )}
            {syncMode === 'LIVE'
              ? t('board.statusLive')
              : syncMode === 'BUFFERING'
                ? t('board.statusSyncing')
                : t('board.statusReconnecting')}
          </span>

          {canConfigure && (
            <button
              type="button"
              onClick={openConfigModal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <Settings2 className="h-3.5 w-3.5" />
              {t('board.configure')}
            </button>
          )}
        </div>
      </div>

      {/* Toast Notification (Soft WIP Warning / 409 Conflict Rollback) */}
      {toast && (
        <div
          className={`flex items-center justify-between rounded-lg border px-4 py-2.5 text-xs font-medium ${
            toast.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'
              : toast.type === 'warning'
                ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
                : 'border-indigo-200 bg-indigo-50 text-indigo-700'
          }`}
        >
          <span>{toast.message}</span>
          <button type="button" onClick={clearToast} className="ml-4 underline">
            Dismiss
          </button>
        </div>
      )}

      {/* 2D Grid: Columns × Swimlanes */}
      {loading && columns.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500">{t('app.loading')}</div>
      ) : (
        <div className="overflow-x-auto pb-4">
          <div
            className="grid min-w-[780px] gap-3"
            style={{
              gridTemplateColumns: `repeat(${Math.max(columns.length, 1)}, minmax(220px, 1fr))`,
            }}
          >
            {/* Column Headers with Soft WIP Limit Warnings */}
            {columns.map((col) => {
              const colCount = allBoardItems.filter((i) => i.columnId === col.id).length;
              const wipExceeded = col.wipLimit > 0 && colCount > col.wipLimit;
              return (
                <div
                  key={col.id}
                  data-testid="board-column-header"
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${
                    wipExceeded
                      ? 'border-amber-400 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/30'
                      : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      {col.name}
                    </div>
                    <div className="text-[10px] text-slate-400">{col.mappedState}</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {colCount}
                      {col.wipLimit > 0 ? ` / ${col.wipLimit}` : ''}
                    </span>
                    {wipExceeded && (
                      <span
                        data-testid="board-wip-warning-badge"
                        title="Soft WIP Limit Exceeded"
                        className="inline-flex items-center gap-0.5 rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white"
                      >
                        <AlertTriangle className="h-3 w-3" />
                        WIP
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Swimlane Rows */}
          <div className="mt-3 space-y-4">
            {activeLanes.map((lane) => (
              <div key={lane.key} className="space-y-1.5">
                <div className="flex items-center gap-2 px-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span>{lane.label}</span>
                  <span className="text-[11px] font-normal text-slate-400">
                    ({visibleBoardItems.filter((i) => getItemLaneKey(i) === lane.key).length})
                  </span>
                </div>
                <div
                  className="grid min-w-[780px] gap-3"
                  style={{
                    gridTemplateColumns: `repeat(${Math.max(columns.length, 1)}, minmax(220px, 1fr))`,
                  }}
                >
                  {columns.map((col) => {
                    const cellCards = visibleBoardItems.filter(
                      (i) => i.columnId === col.id && getItemLaneKey(i) === lane.key,
                    );
                    return (
                      <BoardCell
                        key={`${lane.key}:${col.id}`}
                        columnId={col.id}
                        swimlaneKey={lane.key}
                        customSwimlaneId={lane.customSwimlaneId}
                        cards={cellCards}
                        memberNameMap={memberNameMap}
                        onSelectCard={setSelectedItem}
                      />
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Detail Drawer */}
      {selectedItem && (
        <WorkItemDetailDrawer
          item={itemMetaById[selectedItem.id] ?? selectedItem}
          members={members}
          onClose={() => setSelectedItem(null)}
          onUpdated={(updated) => {
            upsertLocalItem(updated);
            setSelectedItem(updated);
          }}
          onDeleted={(id) => {
            removeLocalItem(id);
            setSelectedItem(null);
          }}
        />
      )}

      {/* Board Column & Custom Swimlane Config Modal */}
      {showConfigModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-4 text-sm font-bold">{t('board.configure')}</h2>
            <div className="space-y-3">
              <div className="text-xs font-semibold text-slate-500">Columns & Soft WIP Limit</div>
              {draftColumns.map((col, idx) => (
                <div key={col.id} className="grid grid-cols-12 items-center gap-2">
                  <input
                    value={col.name}
                    onChange={(e) => {
                      const next = [...draftColumns];
                      next[idx] = { ...col, name: e.target.value };
                      setDraftColumns(next);
                    }}
                    className="col-span-5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <select
                    value={col.mappedState}
                    onChange={(e) => {
                      const next = [...draftColumns];
                      next[idx] = {
                        ...col,
                        mappedState: e.target.value as BoardColumnDTO['mappedState'],
                      };
                      setDraftColumns(next);
                    }}
                    className="col-span-4 rounded-lg border border-slate-200 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="NEW">NEW</option>
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="RESOLVED">RESOLVED</option>
                    <option value="CLOSED">CLOSED</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    value={col.wipLimit}
                    onChange={(e) => {
                      const next = [...draftColumns];
                      next[idx] = { ...col, wipLimit: Number(e.target.value) || 0 };
                      setDraftColumns(next);
                    }}
                    placeholder="WIP"
                    className="col-span-3 rounded-lg border border-slate-200 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              ))}

              <div className="pt-2 text-xs font-semibold text-slate-500">Custom Swimlanes</div>
              {draftLanes.map((lane, idx) => (
                <input
                  key={lane.id}
                  value={lane.name}
                  onChange={(e) => {
                    const next = [...draftLanes];
                    next[idx] = { ...lane, name: e.target.value };
                    setDraftLanes(next);
                  }}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              ))}
              <input
                value={newLaneName}
                onChange={(e) => setNewLaneName(e.target.value)}
                placeholder="+ Add new swimlane (e.g., Expedite / Hotfix)..."
                className="w-full rounded-lg border border-dashed border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
                className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs dark:border-slate-700"
              >
                {t('app.cancel')}
              </button>
              <button
                type="button"
                onClick={() => void saveBoardConfig()}
                className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                {t('app.save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
