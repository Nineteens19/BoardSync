import {
  draggable,
  dropTargetForElements,
  monitorForElements,
} from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { AlertTriangle, Copy, GripVertical, Plus, ShieldAlert } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { apiRequest } from '../../lib/api-client.js';
import type { WorkItemViewDTO } from '../../stores/board.store.js';
import { useProjectStore } from '../../stores/project.store.js';

interface SprintDTO {
  id: string;
  projectId: string;
  name: string;
  startDate: string;
  endDate: string;
  status: 'PLANNED' | 'ACTIVE' | 'COMPLETED';
}

interface MemberCapacityResult {
  userId: string;
  netCapacityHours: number;
  assignedWorkloadHours: number;
  utilizationPercent: number;
  isOverCapacity: boolean;
}

interface SprintCapacityResponse {
  iteration: SprintDTO;
  entries: Array<{
    id: string;
    userId: string;
    displayName: string;
    dailyHours: number;
    activity: string;
  }>;
  summary: {
    totalTeamCapacityHours: number;
    totalTeamWorkloadHours: number;
    teamUtilizationPercent: number;
    isTeamOverCapacity: boolean;
    members: MemberCapacityResult[];
  };
  externalBusyByUserId: Record<
    string,
    {
      hasExternalOverlap: boolean;
      overloadedDaysCount: number;
      externalRemainingHours: number;
    }
  >;
  sprintItems: WorkItemViewDTO[];
}

function DraggableSprintTask({ item }: { item: WorkItemViewDTO }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    return draggable({
      element: el,
      getInitialData: () => ({ dragType: 'capacity-task', workItemId: item.id }),
      onDragStart: () => setDragging(true),
      onDrop: () => setDragging(false),
    });
  }, [item.id]);

  return (
    <div
      ref={ref}
      data-testid="sprint-task-draggable"
      className={`flex cursor-grab items-center justify-between rounded-lg border px-3 py-2 text-xs transition ${
        dragging
          ? 'border-indigo-500 opacity-50'
          : 'border-slate-200 bg-white hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900'
      }`}
    >
      <div className="flex items-center gap-2">
        <GripVertical className="h-3.5 w-3.5 text-slate-400" />
        <span className="rounded bg-sky-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-700 dark:bg-sky-950 dark:text-sky-300">
          {item.type}
        </span>
        <span className="font-medium">{item.title}</span>
      </div>
      <span className="font-mono text-[11px] text-slate-500">{item.remainingWork}h</span>
    </div>
  );
}

function MemberCapacityBarDropTarget({
  userId,
  displayName,
  metric,
  externalBusy,
}: {
  userId: string;
  displayName: string;
  metric: MemberCapacityResult;
  externalBusy?: {
    hasExternalOverlap: boolean;
    overloadedDaysCount: number;
    externalRemainingHours: number;
  };
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [isOver, setIsOver] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    return dropTargetForElements({
      element: el,
      canDrop: ({ source }) => source.data.dragType === 'capacity-task',
      getData: () => ({ targetType: 'member-capacity', userId }),
      onDragEnter: () => setIsOver(true),
      onDragLeave: () => setIsOver(false),
      onDrop: () => setIsOver(false),
    });
  }, [userId]);

  const widthPct = Math.min(100, Math.max(0, metric.utilizationPercent));

  return (
    <div
      ref={ref}
      data-testid="capacity-member-bar"
      className={`rounded-xl border p-3.5 transition ${
        isOver
          ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
          : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
      }`}
    >
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 font-semibold">
          <span>{displayName}</span>
          {metric.isOverCapacity && (
            <span
              data-testid="capacity-overloaded-badge"
              className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white"
            >
              <AlertTriangle className="h-3 w-3" />
              OVER {metric.utilizationPercent}%
            </span>
          )}
          {externalBusy?.hasExternalOverlap && (
            <span
              data-testid="capacity-external-busy-badge"
              title="Privacy-preserving indicator: member has overlapping commitments in other projects"
              className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300"
            >
              <ShieldAlert className="h-3 w-3" />
              External Busy (+{externalBusy.externalRemainingHours}h)
            </span>
          )}
        </div>
        <span className="font-mono text-[11px] text-slate-500">
          {metric.assignedWorkloadHours}h / {metric.netCapacityHours}h ({metric.utilizationPercent}%)
        </span>
      </div>

      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div
          className={`h-full rounded-full transition-all ${
            metric.isOverCapacity ? 'bg-rose-600' : 'bg-indigo-600'
          }`}
          style={{ width: `${widthPct}%` }}
        />
      </div>
    </div>
  );
}

export function SprintCapacityPage() {
  const { t } = useTranslation();
  const { projectId } = useParams<{ projectId: string }>();
  const { setActiveProject } = useProjectStore();

  const [sprints, setSprints] = useState<SprintDTO[]>([]);
  const [selectedSprintId, setSelectedSprintId] = useState<string>('');
  const [capacity, setCapacity] = useState<SprintCapacityResponse | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newStart, setNewStart] = useState(new Date().toISOString().slice(0, 10));
  const [newEnd, setNewEnd] = useState(
    new Date(Date.now() + 13 * 86_400_000).toISOString().slice(0, 10),
  );
  const [message, setMessage] = useState<string | null>(null);

  async function loadSprints(preferredId?: string) {
    if (!projectId) return;
    const res = await apiRequest<{ sprints: SprintDTO[] }>(
      `/api/v1/projects/${projectId}/sprints`,
    );
    setSprints(res.sprints);
    const chosen =
      preferredId ??
      selectedSprintId ??
      res.sprints.find((s) => s.status === 'ACTIVE')?.id ??
      res.sprints[0]?.id ??
      '';
    if (chosen) {
      setSelectedSprintId(chosen);
      await loadCapacity(chosen);
    }
  }

  async function loadCapacity(sprintId: string) {
    const res = await apiRequest<SprintCapacityResponse>(`/api/v1/sprints/${sprintId}/capacity`);
    setCapacity(res);
  }

  useEffect(() => {
    if (!projectId) return;
    setActiveProject(projectId);
    void loadSprints();
  }, [projectId, setActiveProject]);

  // Pragmatic DnD Monitor: Drag Task -> Drop onto Member Capacity Bar to Reassign (US-14)
  useEffect(() => {
    return monitorForElements({
      canMonitor: ({ source }) => source.data.dragType === 'capacity-task',
      onDrop: ({ source, location }) => {
        const target = location.current.dropTargets[0];
        if (!target || target.data.targetType !== 'member-capacity') return;
        const workItemId = String(source.data.workItemId);
        const assigneeId = String(target.data.userId);
        void apiRequest(`/api/v1/work-items/${workItemId}/reassign`, {
          method: 'PATCH',
          body: JSON.stringify({ assigneeId }),
        }).then(() => {
          if (selectedSprintId) void loadCapacity(selectedSprintId);
        });
      },
    });
  }, [selectedSprintId]);

  async function handleCreateSprint(e: FormEvent) {
    e.preventDefault();
    if (!projectId) return;
    const res = await apiRequest<{ sprint: SprintDTO }>(`/api/v1/projects/${projectId}/sprints`, {
      method: 'POST',
      body: JSON.stringify({
        name: newName,
        startDate: newStart,
        endDate: newEnd,
        status: 'ACTIVE',
      }),
    });
    setShowCreate(false);
    setNewName('');
    await loadSprints(res.sprint.id);
  }

  async function handleCopyCapacity() {
    if (!selectedSprintId || sprints.length < 2) return;
    const prevSprint = sprints.find((s) => s.id !== selectedSprintId);
    if (!prevSprint) return;
    const res = await apiRequest<{ copiedCount: number }>(
      `/api/v1/sprints/${selectedSprintId}/capacity/copy`,
      {
        method: 'POST',
        body: JSON.stringify({ sourceSprintId: prevSprint.id }),
      },
    );
    setMessage(`Copied ${res.copiedCount} capacity entries from ${prevSprint.name}.`);
    await loadCapacity(selectedSprintId);
  }

  async function handleAtomicMoveStory(storyId: string, targetIterationId: string) {
    const res = await apiRequest<{ movedCount: number }>(
      `/api/v1/work-items/${storyId}/move-sprint`,
      {
        method: 'POST',
        body: JSON.stringify({ iterationId: targetIterationId || null }),
      },
    );
    setMessage(`Moved Story + child tasks atomically (${res.movedCount} items).`);
    if (selectedSprintId) await loadCapacity(selectedSprintId);
  }

  const displayNameMap = new Map(
    (capacity?.entries ?? []).map((e) => [e.userId, e.displayName]),
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">{t('sprints.title')}</h1>
          <p className="text-xs text-slate-500">{t('sprints.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            data-testid="sprint-select"
            value={selectedSprintId}
            onChange={(e) => {
              setSelectedSprintId(e.target.value);
              if (e.target.value) void loadCapacity(e.target.value);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
          >
            {sprints.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.startDate} → {s.endDate}) [{s.status}]
              </option>
            ))}
          </select>

          <button
            data-testid="sprint-copy-capacity-button"
            type="button"
            disabled={sprints.length < 2}
            onClick={() => void handleCopyCapacity()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900"
          >
            <Copy className="h-3.5 w-3.5" />
            {t('sprints.copyCapacity')}
          </button>

          <button
            data-testid="sprint-create-button"
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            {t('sprints.createSprint')}
          </button>
        </div>
      </div>

      {message && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-300">
          {message}
        </div>
      )}

      {capacity && (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Left: Team & Member Capacity Bars (Drop Targets for Drag-to-Reassign) */}
          <div className="space-y-3 lg:col-span-6">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-semibold text-slate-500">{t('sprints.teamSummary')}</div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-xl font-bold">
                  {capacity.summary.totalTeamWorkloadHours}h /{' '}
                  {capacity.summary.totalTeamCapacityHours}h
                </span>
                <span
                  className={`font-mono text-sm font-bold ${
                    capacity.summary.isTeamOverCapacity ? 'text-rose-600' : 'text-emerald-600'
                  }`}
                >
                  {capacity.summary.teamUtilizationPercent}%
                </span>
              </div>
            </div>

            {capacity.summary.members.map((m) => (
              <MemberCapacityBarDropTarget
                key={m.userId}
                userId={m.userId}
                displayName={displayNameMap.get(m.userId) ?? m.userId}
                metric={m}
                externalBusy={capacity.externalBusyByUserId[m.userId]}
              />
            ))}
          </div>

          {/* Right: Draggable Tasks (Drag-to-Reassign) + Atomic Story Sprint Move */}
          <div className="space-y-4 lg:col-span-6">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="mb-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                {t('sprints.dragTasksHint')}
              </h2>
              <div className="space-y-2">
                {capacity.sprintItems
                  .filter((i) => i.type === 'TASK' || i.type === 'BUG')
                  .map((task) => (
                    <DraggableSprintTask key={task.id} item={task} />
                  ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="mb-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                {t('sprints.atomicStoryMove')}
              </h2>
              <div className="space-y-2">
                {capacity.sprintItems
                  .filter((i) => i.type === 'STORY')
                  .map((story) => (
                    <div
                      key={story.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
                    >
                      <span className="truncate font-medium">{story.title}</span>
                      <select
                        data-testid="story-move-sprint-select"
                        defaultValue={selectedSprintId}
                        onChange={(e) => void handleAtomicMoveStory(story.id, e.target.value)}
                        className="rounded border border-slate-200 px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800"
                      >
                        <option value="">Backlog (Unassign)</option>
                        {sprints.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={(e) => void handleCreateSprint(e)}
            className="w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-sm font-bold">{t('sprints.createSprint')}</h2>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Sprint 12 — Checkout & Overlap"
              required
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="date"
                value={newStart}
                onChange={(e) => setNewStart(e.target.value)}
                required
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <input
                type="date"
                value={newEnd}
                onChange={(e) => setNewEnd(e.target.value)}
                required
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs dark:border-slate-700"
              >
                {t('app.cancel')}
              </button>
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white"
              >
                {t('app.create')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
