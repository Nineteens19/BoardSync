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
  Calendar,
  ChevronDown,
  ChevronRight,
  Plus,
  Search,
  Settings2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { apiRequest } from '../../lib/api-client.js';
import { RealtimeSyncClient } from '../../lib/realtime-client.js';
import { WORK_ITEM_GUIDES } from '../../lib/work-item-guide.js';
import { useAuthStore } from '../../stores/auth.store.js';
import {
  useBoardStore,
  type BoardColumnDTO,
  type BoardMemberDTO,
  type SprintOptionDTO,
  type SwimlaneDTO,
  type WorkItemViewDTO,
} from '../../stores/board.store.js';
import { useProjectStore } from '../../stores/project.store.js';
import { toast as notify } from '../../stores/toast.store.js';
import { WorkItemDetailDrawer } from '../backlog/WorkItemDetailDrawer.js';
import {
  AnimatedShinyText,
  BlurFade,
  ShimmerButton,
} from '../../components/magicui/index.js';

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

const TYPE_STYLE: Record<string, { stripe: string; chip: string }> = {
  TASK: {
    stripe: 'bg-sky-500',
    chip: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300',
  },
  BUG: {
    stripe: 'bg-rose-600',
    chip: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
  },
  STORY: {
    stripe: 'bg-emerald-500',
    chip: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  },
  FEATURE: {
    stripe: 'bg-cerulean-400',
    chip: 'bg-cerulean-100 text-cerulean-800 dark:bg-cerulean-950 dark:text-cerulean-300',
  },
  EPIC: {
    stripe: 'bg-cerulean-700 dark:bg-cerulean-400',
    chip: 'bg-cerulean-700 text-white dark:bg-cerulean-600 dark:text-white',
  },
};

function DropIndicatorLine() {
  return (
    <div className="pointer-events-none flex items-center py-0.5">
      <div className="h-2 w-2 rounded-full bg-cerulean-600 dark:bg-cerulean-400" />
      <div className="h-[2.5px] flex-1 rounded-full bg-cerulean-600 dark:bg-cerulean-400" />
      <div className="h-2 w-2 rounded-full bg-cerulean-600 dark:bg-cerulean-400" />
    </div>
  );
}

function BoardCard({
  item,
  columnId,
  swimlaneKey,
  customSwimlaneId,
  assigneeName,
  sprintName,
  onSelect,
}: {
  item: WorkItemViewDTO;
  columnId: string;
  swimlaneKey: string;
  customSwimlaneId: string | null;
  assigneeName: string;
  sprintName?: string;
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

  const style = TYPE_STYLE[item.type] ?? TYPE_STYLE.TASK!;
  const initial = assigneeName.trim().charAt(0).toUpperCase();

  return (
    <div className="relative">
      {closestEdge === 'top' && (
        <div className="absolute -top-2 left-0 right-0 z-10">
          <DropIndicatorLine />
        </div>
      )}

      <div
        ref={ref}
        data-testid="board-card"
        data-card-id={item.id}
        onClick={() => onSelect(item)}
        className={`group flex cursor-pointer overflow-hidden rounded-xl border bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all duration-150 hover:-translate-y-0.5 hover:border-cerulean-300 hover:shadow-[0_6px_18px_-10px_rgba(0,114,206,0.22)] dark:bg-zinc-900 ${dragging
          ? 'scale-[0.98] border-cerulean-600 opacity-50 dark:border-cerulean-400'
          : 'border-zinc-200/90 dark:border-zinc-800 dark:hover:border-cerulean-500/50'
          }`}
      >
        {/* 4px Color-Coded Left Type Accent Stripe (Figma KanbanCard) */}
        <div className={`w-1 shrink-0 ${style.stripe}`} />

        <div className="flex flex-1 flex-col gap-2 p-3">
          {/* Top Metadata */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1">
              <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${style.chip}`}>
                {item.type}
              </span>
              <span className="shrink-0 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                P{item.priority}
              </span>
            </div>
            <span className="shrink-0 font-mono text-[11px] font-semibold text-zinc-900 dark:text-zinc-100">
              {item.remainingWork}h
            </span>
          </div>

          {sprintName && (
            <div className="flex">
              <span className="max-w-full truncate rounded border border-zinc-200/80 bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                {sprintName}
              </span>
            </div>
          )}

          {/* 2-line Title */}
          <div className="line-clamp-2 text-[13px] leading-snug font-medium text-zinc-950 dark:text-zinc-100">
            {item.title}
          </div>

          {/* Footer: Avatar + Assignee + Due Date */}
          <div className="flex items-center justify-between pt-0.5 text-[11px] text-zinc-500">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cerulean-600 text-[10px] font-bold text-white dark:bg-cerulean-500 dark:text-white">
                {initial}
              </span>
              <span className="truncate">{assigneeName}</span>
            </div>
            {item.dueDate && (
              <span className="ml-2 shrink-0 font-mono text-[10px] text-zinc-400">
                {item.dueDate}
              </span>
            )}
          </div>
        </div>
      </div>

      {closestEdge === 'bottom' && (
        <div className="absolute -bottom-2 left-0 right-0 z-10">
          <DropIndicatorLine />
        </div>
      )}
    </div>
  );
}

function BoardCell({
  columnId,
  swimlaneKey,
  customSwimlaneId,
  cards,
  memberNameMap,
  sprintNameMap,
  onSelectCard,
  showQuickAdd,
  onQuickAddClick,
  isTh,
}: {
  columnId: string;
  swimlaneKey: string;
  customSwimlaneId: string | null;
  cards: WorkItemViewDTO[];
  memberNameMap: Map<string, string>;
  sprintNameMap: Map<string, string>;
  onSelectCard: (item: WorkItemViewDTO) => void;
  showQuickAdd: boolean;
  onQuickAddClick: () => void;
  isTh: boolean;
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
      className={`flex min-h-[124px] flex-col gap-2.5 rounded-xl border p-2.5 transition ${isOver
        ? 'border-cerulean-600 bg-cerulean-50/75 dark:border-cerulean-400 dark:bg-cerulean-950/35'
        : 'border-zinc-200/80 bg-zinc-50/90 dark:border-zinc-800 dark:bg-zinc-900/45'
        }`}
    >
      {cards.map((card) => (
        <BoardCard
          key={card.id}
          item={card}
          columnId={columnId}
          swimlaneKey={swimlaneKey}
          customSwimlaneId={customSwimlaneId}
          assigneeName={
            card.assigneeId ? (memberNameMap.get(card.assigneeId) ?? 'Member') : 'Unassigned'
          }
          sprintName={card.iterationId ? sprintNameMap.get(card.iterationId) : undefined}
          onSelect={onSelectCard}
        />
      ))}

      {showQuickAdd && (
        <button
          type="button"
          onClick={onQuickAddClick}
          className="mt-auto flex items-center justify-center gap-1 rounded-lg border border-dashed border-zinc-300 py-2 text-xs font-medium text-zinc-500 transition hover:border-cerulean-600 hover:bg-white hover:text-cerulean-700 dark:border-zinc-700 dark:hover:border-cerulean-400 dark:hover:bg-zinc-900 dark:hover:text-cerulean-300"
        >
          <Plus className="h-3.5 w-3.5" />
          {isTh ? 'เพิ่มการ์ดในคอลัมน์นี้' : 'Add card here'}
        </button>
      )}
    </div>
  );
}

export function KanbanBoard2DPage() {
  const { t, i18n } = useTranslation();
  const isTh = i18n.language === 'th';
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
  const [showStories, setShowStories] = useState(false);
  const [sprints, setSprints] = useState<SprintOptionDTO[]>([]);
  const [sprintFilter, setSprintFilter] = useState<{ projectId: string; sprintId: string }>({
    projectId: '',
    sprintId: '',
  });
  const selectedSprintId = sprintFilter.projectId === (projectId ?? '') ? sprintFilter.sprintId : '';
  const selectedSprintIdRef = useRef<string>('');
  selectedSprintIdRef.current = selectedSprintId;

  const [collapsedLanes, setCollapsedLanes] = useState<Record<string, boolean>>({});
  const [selectedItem, setSelectedItem] = useState<WorkItemViewDTO | null>(null);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [draftColumns, setDraftColumns] = useState<BoardColumnDTO[]>([]);
  const [draftLanes, setDraftLanes] = useState<SwimlaneDTO[]>([]);
  const [newLaneName, setNewLaneName] = useState('');

  // Quick Create Card modal directly on the board (solves UX friction!)
  const [quickCreateColId, setQuickCreateColId] = useState<string | null>(null);
  const [quickCreateLaneId, setQuickCreateLaneId] = useState<string | null>(null);
  const [quickType, setQuickType] = useState<'TASK' | 'BUG' | 'STORY'>('TASK');
  const [quickTitle, setQuickTitle] = useState('');
  const [quickParentId, setQuickParentId] = useState('');
  const [quickIterationId, setQuickIterationId] = useState('');
  const [quickEstimate, setQuickEstimate] = useState('4');
  const [quickError, setQuickError] = useState<string | null>(null);

  const canConfigure = projectId
    ? PolicyEvaluator.hasPermission(policy, 'board.configure', projectId)
    : false;

  useEffect(() => {
    if (!projectId) return;
    setActiveProject(projectId);
    setSelectedItem(null);
    setQuickCreateColId(null);
    setSprints([]);

    let cancelled = false;
    void apiRequest<{ sprints: SprintOptionDTO[] }>(`/api/v1/projects/${projectId}/sprints`)
      .then((res) => {
        if (!cancelled) setSprints(res.sprints);
      })
      .catch(() => {
        if (!cancelled) setSprints([]);
      });

    const client = new RealtimeSyncClient(projectId, {
      onSocketConnected: onWsConnected,
      onSocketDisconnected: onWsDisconnected,
      onBoardEvent: onWsEvent,
      fetchSnapshot: () => fetchSnapshot(projectId, selectedSprintIdRef.current || undefined),
    });
    client.start();

    return () => {
      cancelled = true;
      client.stop();
    };
  }, [projectId, setActiveProject, onWsConnected, onWsDisconnected, onWsEvent, fetchSnapshot]);

  useEffect(() => {
    if (!projectId) return;
    void fetchSnapshot(projectId, selectedSprintId || undefined);
  }, [projectId, selectedSprintId, fetchSnapshot]);

  const sprintNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sprints) {
      map.set(s.id, s.name);
    }
    return map;
  }, [sprints]);

  const memberNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of members as BoardMemberDTO[]) {
      map.set(m.userId, m.displayName);
    }
    return map;
  }, [members]);

  const allItemsList = useMemo(() => Object.values(itemMetaById).filter((i) => i.deletedAt === null), [itemMetaById]);

  const availableStories = useMemo(
    () =>
      allItemsList.filter(
        (i) => i.type === 'STORY' || (i.type === 'BUG' && i.bugLevel === 'STORY_LEVEL'),
      ),
    [allItemsList],
  );

  const allBoardItems = useMemo(() => {
    return allItemsList
      .filter((item) => item.columnId !== null)
      .sort((a, b) => compareRanksAscii(a.rankCode, b.rankCode));
  }, [allItemsList]);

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

  function openQuickCreate(colId: string, laneId: string | null) {
    setQuickCreateColId(colId);
    setQuickCreateLaneId(laneId ?? defaultCustomSwimlaneId);
    setQuickType(availableStories.length > 0 ? 'TASK' : 'STORY');
    const firstStory = availableStories[0];
    setQuickParentId(firstStory?.id ?? '');
    setQuickIterationId(selectedSprintId || firstStory?.iterationId || '');
    setQuickTitle('');
    setQuickEstimate('4');
    setQuickError(null);
  }

  async function handleQuickCreateSubmit(e: FormEvent) {
    e.preventDefault();
    if (!projectId || !quickTitle.trim()) return;
    setQuickError(null);
    try {
      const res = await apiRequest<{ item: WorkItemViewDTO }>(
        `/api/v1/projects/${projectId}/work-items`,
        {
          method: 'POST',
          body: JSON.stringify({
            type: quickType,
            parentId: quickType === 'STORY' ? null : quickParentId || null,
            iterationId: quickIterationId || null,
            columnId: quickCreateColId,
            swimlaneId: quickCreateLaneId,
            assigneeId: user?.id ?? null,
            title: quickTitle.trim(),
            originalEstimate: quickType === 'STORY' ? 0 : Number(quickEstimate) || 0,
            storyPoints: quickType === 'STORY' ? 3 : 0,
          }),
        },
      );
      if (!selectedSprintId || res.item.iterationId === selectedSprintId) {
        upsertLocalItem(res.item);
      }
      if (quickType === 'STORY') setShowStories(true);
      setQuickCreateColId(null);
      notify.success(isTh ? 'สร้างการ์ดใหม่เรียบร้อยแล้ว' : 'Card created', res.item.title);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create card.';
      setQuickError(msg);
      notify.error(isTh ? 'สร้างการ์ดไม่สำเร็จ' : 'Failed to create card', msg);
    }
  }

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
    try {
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
      notify.success(isTh ? 'บันทึกการตั้งค่าบอร์ดเรียบร้อยแล้ว' : 'Board configuration saved');
      await fetchSnapshot(projectId, selectedSprintId || undefined);
    } catch (err) {
      notify.error(
        isTh ? 'บันทึกการตั้งค่าบอร์ดไม่สำเร็จ' : 'Failed to save board configuration',
        err instanceof Error ? err.message : undefined,
      );
    }
  }

  const syncMode = syncState.mode;
  const connectionBadgeClass =
    syncMode === 'LIVE'
      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
      : syncMode === 'BUFFERING'
        ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
        : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300';

  return (
    <div className="space-y-4">
      {/* Architectural Frosted Board Toolbar */}
      <BlurFade delay={20}>
        <div className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                data-testid="board-search-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('board.searchPlaceholder')}
                className="h-9 w-52 rounded-xl border border-zinc-200 bg-zinc-50/80 pl-9 pr-3 text-xs text-zinc-950 transition focus:border-cerulean-600 focus:bg-white focus:ring-2 focus:ring-cerulean-600/15 focus:outline-none sm:w-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900 dark:focus:ring-cerulean-400/20"
              />
            </div>

            <div className="relative flex items-center rounded-xl border border-zinc-200 bg-white shadow-2xs transition focus-within:border-cerulean-600 focus-within:ring-2 focus-within:ring-cerulean-600/15 dark:border-zinc-700 dark:bg-zinc-900 dark:focus-within:border-cerulean-400 dark:focus-within:ring-cerulean-400/20">
              <Calendar className="pointer-events-none ml-3 h-3.5 w-3.5 shrink-0 text-zinc-500 dark:text-zinc-400" />
              <select
                data-testid="board-sprint-filter-select"
                value={selectedSprintId}
                onChange={(e) =>
                  setSprintFilter({ projectId: projectId ?? '', sprintId: e.target.value })
                }
                className="h-9 max-w-[220px] cursor-pointer appearance-none bg-transparent pl-2 pr-8 text-xs font-semibold text-zinc-800 focus:outline-none dark:text-zinc-200"
              >
                <option value="">
                  {isTh ? 'ทุก Sprint (ทั้งโปรเจกต์)' : 'All Sprints (Entire Project)'}
                </option>
                {sprints.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.status})
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-zinc-400" />
            </div>

            <div className="relative flex items-center rounded-xl border border-zinc-200 bg-zinc-50/80 transition focus-within:border-cerulean-600 focus-within:bg-white focus-within:ring-2 focus-within:ring-cerulean-600/15 dark:border-zinc-700 dark:bg-zinc-950 dark:focus-within:border-cerulean-400 dark:focus-within:bg-zinc-900 dark:focus-within:ring-cerulean-400/20">
              <select
                data-testid="board-swimlane-mode-select"
                value={swimlaneMode}
                onChange={(e) => setSwimlaneMode(e.target.value as SwimlaneMode)}
                className="h-9 cursor-pointer appearance-none bg-transparent pl-3 pr-8 text-xs font-medium text-zinc-700 focus:outline-none dark:text-zinc-200"
              >
                <option value="CUSTOM">{t('board.laneCustom')}</option>
                <option value="ASSIGNEE">{t('board.laneAssignee')}</option>
                <option value="PARENT_STORY">{t('board.laneParent')}</option>
                <option value="PRIORITY">{t('board.lanePriority')}</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-zinc-400" />
            </div>

            <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-600 transition hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800">
              <input
                data-testid="board-toggle-stories"
                type="checkbox"
                checked={showStories}
                onChange={(e) => setShowStories(e.target.checked)}
                className="rounded border-zinc-300 text-zinc-900"
              />
              {t('board.showStories')}
            </label>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span
              data-testid="board-connection-badge"
              className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-zinc-200/60 px-3 text-[11px] font-semibold dark:border-zinc-800 ${connectionBadgeClass}`}
            >
              {syncMode === 'LIVE' ? (
                <>
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                  <Wifi className="h-3 w-3" />
                  <AnimatedShinyText className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    {t('board.statusLive')}
                  </AnimatedShinyText>
                </>
              ) : (
                <>
                  <WifiOff className="h-3 w-3" />
                  {syncMode === 'BUFFERING'
                    ? t('board.statusSyncing')
                    : t('board.statusReconnecting')}
                </>
              )}
            </span>

            {columns[0] && (
              <ShimmerButton
                type="button"
                onClick={() => openQuickCreate(columns[0]!.id, defaultCustomSwimlaneId)}
                className="h-9 px-3.5 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                {isTh ? 'สร้างการ์ดใหม่' : 'New Card'}
              </ShimmerButton>
            )}

            {canConfigure && (
              <button
                type="button"
                onClick={openConfigModal}
                title={t('board.configure')}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-600 transition hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <Settings2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </BlurFade>

      {/* Guided Empty State for brand new projects */}
      {!loading && allBoardItems.length === 0 && columns[0] && (
        <div className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-4">
          <div>
            <div className="text-sm font-bold text-zinc-950 dark:text-white">
              {isTh
                ? 'บอร์ดนี้ยังไม่มีการ์ดงาน — เริ่มต้นง่ายๆ ใน 2 ขั้นตอน'
                : 'No cards on this board yet — get started in 2 steps'}
            </div>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              {isTh
                ? '1. สร้าง Story แรกก่อน จากนั้น 2. แตก Task ย่อยเพื่อลากข้ามคอลัมน์บนบอร์ด 2 มิติได้ทันที'
                : '1. Create your first Story, then 2. Split child Tasks to drag across columns on the 2D board.'}
            </p>
          </div>
          <ShimmerButton
            type="button"
            onClick={() => openQuickCreate(columns[0]!.id, defaultCustomSwimlaneId)}
            className="px-4 py-2 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            {isTh ? 'สร้าง Story / การ์ดแรก' : 'Create First Story / Card'}
          </ShimmerButton>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-medium ${toast.type === 'error'
            ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'
            : toast.type === 'warning'
              ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
              : 'border-zinc-200 bg-zinc-100 text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200'
            }`}
        >
          <span>{toast.message}</span>
          <button type="button" onClick={clearToast} className="ml-4 font-semibold underline">
            {isTh ? 'ปิด' : 'Close'}
          </button>
        </div>
      )}

      {/* 2D Grid: Columns × Collapsible Swimlanes (unified scroll canvas so headers & cells never drift) */}
      {loading && columns.length === 0 ? (
        <div className="p-8 text-center text-sm text-zinc-500">{t('app.loading')}</div>
      ) : (
        <div className="overflow-x-auto pb-4">
          <div className="w-max min-w-full">
            <div
              className="grid gap-3.5"
              style={{
                gridTemplateColumns: `repeat(${Math.max(columns.length, 1)}, minmax(260px, 1fr))`,
              }}
            >
              {columns.map((col) => {
                const colCount = allBoardItems.filter((i) => i.columnId === col.id).length;
                const wipExceeded = col.wipLimit > 0 && colCount > col.wipLimit;
                return (
                  <div
                    key={col.id}
                    data-testid="board-column-header"
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${wipExceeded
                      ? 'border-amber-400 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/30'
                      : 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900'
                      }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-bold text-zinc-950 dark:text-zinc-100">
                        {col.name}
                      </div>
                      <div className="text-[10px] font-medium text-zinc-400">
                        {col.mappedState}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                        {colCount}
                        {col.wipLimit > 0 ? ` / ${col.wipLimit}` : ''}
                      </span>
                      {wipExceeded && (
                        <span
                          data-testid="board-wip-warning-badge"
                          title="Soft WIP Limit Exceeded"
                          className="inline-flex items-center gap-0.5 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white"
                        >
                          <AlertTriangle className="h-3 w-3" />
                          {isTh ? 'WIP เกิน' : 'Over WIP'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 space-y-5">
              {activeLanes.map((lane) => {
                const isCollapsed = Boolean(collapsedLanes[lane.key]);
                const laneCount = visibleBoardItems.filter((i) => getItemLaneKey(i) === lane.key).length;
                const isExpedite = /expedite|ด่วน|urgent|hotfix/i.test(lane.label);

                return (
                  <div key={lane.key} className="space-y-2">
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedLanes((prev) => ({ ...prev, [lane.key]: !prev[lane.key] }))
                      }
                      className="flex items-center gap-2 text-xs font-semibold text-zinc-700 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
                      )}
                      <span
                        className={
                          isExpedite
                            ? 'rounded-md bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                            : ''
                        }
                      >
                        {lane.label}
                      </span>
                      <span className="text-[11px] font-normal text-zinc-400">
                        ({laneCount} {isTh ? 'การ์ด' : laneCount === 1 ? 'card' : 'cards'})
                      </span>
                    </button>

                    {!isCollapsed && (
                      <div
                        className="grid gap-3.5"
                        style={{
                          gridTemplateColumns: `repeat(${Math.max(columns.length, 1)}, minmax(260px, 1fr))`,
                        }}
                      >
                        {columns.map((col, colIdx) => {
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
                              sprintNameMap={sprintNameMap}
                              onSelectCard={setSelectedItem}
                              showQuickAdd={colIdx === 0}
                              onQuickAddClick={() =>
                                openQuickCreate(col.id, lane.customSwimlaneId)
                              }
                              isTh={isTh}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Detail Drawer */}
      {selectedItem && (
        <WorkItemDetailDrawer
          item={itemMetaById[selectedItem.id] ?? selectedItem}
          members={members}
          sprints={sprints}
          onClose={() => setSelectedItem(null)}
          onUpdated={(updated) => {
            if (selectedSprintId && updated.iterationId !== selectedSprintId) {
              removeLocalItem(updated.id);
              setSelectedItem(null);
            } else {
              upsertLocalItem(updated);
              setSelectedItem(updated);
            }
          }}
          onSprintMoved={() => {
            if (projectId) void fetchSnapshot(projectId, selectedSprintId || undefined);
          }}
          onDeleted={(id) => {
            removeLocalItem(id);
            setSelectedItem(null);
          }}
        />
      )}

      {/* Quick Create Card Modal (Directly from Board) */}
      {quickCreateColId && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setQuickCreateColId(null);
          }}
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-[2px]"
        >
          <form
            onSubmit={(e) => void handleQuickCreateSubmit(e)}
            className="animate-modal-pop w-full max-w-md space-y-3.5 rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
          >
            <h2 className="text-sm font-bold text-zinc-950 dark:text-white">
              {isTh ? 'สร้างการ์ดใหม่บนบอร์ด' : 'Create New Board Card'}
            </h2>
            {quickError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {quickError}
              </div>
            )}
            <div className="grid grid-cols-3 gap-2">
              {(['TASK', 'BUG', 'STORY'] as const).map((tp) => (
                <button
                  key={tp}
                  type="button"
                  onClick={() => setQuickType(tp)}
                  className={`rounded-xl border py-1.5 text-xs font-bold transition ${quickType === tp
                    ? 'border-cerulean-600 bg-cerulean-600 text-white dark:border-cerulean-500 dark:bg-cerulean-600 dark:text-white'
                    : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800'
                    }`}
                >
                  {tp}
                </button>
              ))}
            </div>

            <div className={`rounded-xl border px-3 py-2.5 text-xs ${WORK_ITEM_GUIDES[quickType].boxClass}`}>
              <div className="font-bold">
                {isTh
                  ? WORK_ITEM_GUIDES[quickType].levelLabelTh
                  : WORK_ITEM_GUIDES[quickType].levelLabelEn}
              </div>
              <p className="mt-0.5 leading-relaxed opacity-90">
                {isTh
                  ? WORK_ITEM_GUIDES[quickType].howToUseTh
                  : WORK_ITEM_GUIDES[quickType].howToUseEn}
              </p>
            </div>

            {quickType !== 'STORY' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                  {isTh
                    ? `Story แม่ ${quickType === 'TASK' ? '(บังคับ — กฎ Must-Link)' : '(ไม่บังคับ)'}`
                    : `Parent Story ${quickType === 'TASK' ? '(Required — Must-Link)' : '(Optional)'}`}
                </label>
                <select
                  value={quickParentId}
                  onChange={(e) => {
                    const nextParentId = e.target.value;
                    setQuickParentId(nextParentId);
                    const storyObj = availableStories.find((s) => s.id === nextParentId);
                    if (storyObj?.iterationId) {
                      setQuickIterationId(storyObj.iterationId);
                    }
                  }}
                  required={quickType === 'TASK'}
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                >
                  <option value="">
                    {availableStories.length === 0
                      ? isTh
                        ? '— ยังไม่มี Story (เลือกสร้าง STORY ก่อน) —'
                        : '— No Story yet (create a STORY first) —'
                      : isTh
                        ? '— เลือก Story —'
                        : '— Select Story —'}
                  </option>
                  {availableStories.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                {isTh ? 'Sprint ของโปรเจกต์นี้ (ไม่บังคับ)' : 'Project Sprint (Optional)'}
              </label>
              <select
                value={quickIterationId}
                onChange={(e) => setQuickIterationId(e.target.value)}
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
              >
                <option value="">
                  {isTh ? '— Backlog (ยังไม่กำหนด Sprint) —' : '— Backlog (No Sprint) —'}
                </option>
                {sprints.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.status})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                {t('workItem.title')}
              </label>
              <input
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                required
                autoFocus
                placeholder={
                  isTh ? 'เช่น เชื่อมต่อ API ชำระเงิน...' : 'e.g. Integrate payment API...'
                }
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
              />
            </div>

            {quickType !== 'STORY' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                  {t('workItem.originalEstimate')}
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={quickEstimate}
                  onChange={(e) => setQuickEstimate(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setQuickCreateColId(null)}
                className="rounded-xl border border-zinc-200 px-3.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                {t('app.cancel')}
              </button>
              <ShimmerButton type="submit" className="px-4 py-1.5 text-xs">
                {t('app.create')}
              </ShimmerButton>
            </div>
          </form>
        </div>
      )}

      {/* Board Config Modal */}
      {showConfigModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowConfigModal(false);
          }}
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-[2px]"
        >
          <div className="animate-modal-pop w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="mb-4 text-sm font-bold text-zinc-950 dark:text-white">{t('board.configure')}</h2>
            <div className="space-y-3">
              <div className="text-xs font-semibold text-zinc-500">Columns &amp; Soft WIP Limit</div>
              {draftColumns.map((col, idx) => (
                <div key={col.id} className="grid grid-cols-12 items-center gap-2">
                  <input
                    value={col.name}
                    onChange={(e) => {
                      const next = [...draftColumns];
                      next[idx] = { ...col, name: e.target.value };
                      setDraftColumns(next);
                    }}
                    className="col-span-5 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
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
                    className="col-span-4 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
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
                    className="col-span-3 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </div>
              ))}

              <div className="pt-2 text-xs font-semibold text-zinc-500">Custom Swimlanes</div>
              {draftLanes.map((lane, idx) => (
                <input
                  key={lane.id}
                  value={lane.name}
                  onChange={(e) => {
                    const next = [...draftLanes];
                    next[idx] = { ...lane, name: e.target.value };
                    setDraftLanes(next);
                  }}
                  className="w-full rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                />
              ))}
              <input
                value={newLaneName}
                onChange={(e) => setNewLaneName(e.target.value)}
                placeholder={
                  isTh
                    ? '+ เพิ่ม Swimlane ใหม่ (เช่น ด่วน / Expedite)...'
                    : '+ Add new swimlane (e.g. Expedite)...'
                }
                className="w-full rounded-lg border border-dashed border-zinc-300 px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
                className="rounded-xl border border-zinc-200 px-3.5 py-1.5 text-xs dark:border-zinc-700"
              >
                {t('app.cancel')}
              </button>
              <ShimmerButton
                type="button"
                onClick={() => void saveBoardConfig()}
                className="px-4 py-1.5 text-xs"
              >
                {t('app.save')}
              </ShimmerButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
