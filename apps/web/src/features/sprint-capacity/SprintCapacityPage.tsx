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

function DraggableSprintTask({
  item,
  assigneeName,
}: {
  item: WorkItemViewDTO;
  assigneeName: string;
}) {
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
      className={`flex cursor-grab items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-xs transition ${
        dragging
          ? 'border-indigo-500 bg-indigo-50 shadow-sm dark:bg-indigo-950/40'
          : 'border-slate-200 bg-white hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900'
      }`}
    >
      <div className="flex min-w-0 items-center gap-2">
        <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        <span
          className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
            item.type === 'BUG'
              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
              : 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300'
          }`}
        >
          {item.type}
        </span>
        <span className="truncate font-medium text-slate-900 dark:text-slate-100">
          {item.title}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-2.5">
        <span className="text-[11px] text-slate-500">{assigneeName}</span>
        <span className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
          {item.remainingWork}h
        </span>
      </div>
    </div>
  );
}

function MemberCapacityBarDropTarget({
  userId,
  displayName,
  activity,
  metric,
  externalBusy,
}: {
  userId: string;
  displayName: string;
  activity: string;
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
      className={`rounded-xl border p-4 transition ${
        isOver
          ? 'border-2 border-dashed border-indigo-500 bg-indigo-50/80 dark:bg-indigo-950/40'
          : metric.isOverCapacity
            ? 'border-rose-300 bg-white dark:border-rose-900 dark:bg-slate-900'
            : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
      }`}
    >
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2 text-xs">
        <div>
          <div className="flex flex-wrap items-center gap-1.5 font-bold text-slate-900 dark:text-white">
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
                className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
              >
                <ShieldAlert className="h-3 w-3" />
                External Busy (+{externalBusy.externalRemainingHours}h)
              </span>
            )}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">{activity}</div>
        </div>
        <span
          className={`font-mono text-xs font-bold ${
            metric.isOverCapacity ? 'text-rose-600' : 'text-slate-700 dark:text-slate-200'
          }`}
        >
          {metric.assignedWorkloadHours}h / {metric.netCapacityHours}h
        </span>
      </div>

      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div
          className={`h-full rounded-full transition-all ${
            metric.isOverCapacity
              ? 'bg-rose-600'
              : metric.utilizationPercent >= 85
                ? 'bg-amber-500'
                : 'bg-indigo-600'
          }`}
          style={{ width: `${widthPct}%` }}
        />
      </div>

      {isOver && (
        <div className="mt-2 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
          ปล่อยการ์ดที่นี่เพื่อโอนงานให้ {displayName} ทันที
        </div>
      )}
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
    setMessage(`คัดลอก Capacity ${res.copiedCount} รายการจาก ${prevSprint.name} เรียบร้อยแล้ว`);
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
    setMessage(`ย้าย Story + Task ลูกแบบ Atomic สำเร็จ (${res.movedCount} รายการ)`);
    if (selectedSprintId) await loadCapacity(selectedSprintId);
  }

  const displayNameMap = new Map(
    (capacity?.entries ?? []).map((e) => [e.userId, e.displayName]),
  );
  const activityMap = new Map(
    (capacity?.entries ?? []).map((e) => [e.userId, e.activity]),
  );

  return (
    <div className="space-y-5">
      {/* Header Toolbar (Figma Screen 03) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            {t('sprints.title')}
          </h1>
          {sprints.length > 0 && (
            <select
              data-testid="sprint-select"
              value={selectedSprintId}
              onChange={(e) => {
                setSelectedSprintId(e.target.value);
                if (e.target.value) void loadCapacity(e.target.value);
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-2xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {sprints.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.startDate} → {s.endDate}) • {s.status}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            data-testid="sprint-copy-capacity-button"
            type="button"
            disabled={sprints.length < 2}
            onClick={() => void handleCopyCapacity()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Copy className="h-3.5 w-3.5" />
            {t('sprints.copyCapacity')}
          </button>

          <button
            data-testid="sprint-create-button"
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            {t('sprints.createSprint')}
          </button>
        </div>
      </div>

      {message && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-medium text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-300">
          {message}
        </div>
      )}

      {/* Guided Empty State if no sprint yet */}
      {sprints.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <div className="text-sm font-bold">ยังไม่มี Sprint ในโปรเจกต์นี้</div>
          <p className="max-w-md text-xs text-slate-500">
            เริ่มต้นวางแผนรอบการทำงานโดยสร้าง Sprint แรก เพื่อติดตามกำลังการผลิตของทีมและลากโอนงานข้ามสมาชิกได้ทันที
          </p>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            สร้าง Sprint แรก
          </button>
        </div>
      )}

      {/* Split-Pane Layout matching Figma Screen 03 */}
      {capacity && (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Left Pane (7 cols): Atomic Stories + Draggable Tasks */}
          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
              <h2 className="mb-3 text-[13px] font-bold text-slate-900 dark:text-white">
                {t('sprints.atomicStoryMove')}
              </h2>
              <div className="space-y-2">
                {capacity.sprintItems
                  .filter((i) => i.type === 'STORY')
                  .map((story) => (
                    <div
                      key={story.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                          STORY
                        </span>
                        <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                          {story.title}
                        </span>
                        <span className="text-[11px] text-slate-400">{story.storyPoints} pts</span>
                      </div>
                      <select
                        data-testid="story-move-sprint-select"
                        defaultValue={selectedSprintId}
                        onChange={(e) => void handleAtomicMoveStory(story.id, e.target.value)}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium dark:border-slate-700 dark:bg-slate-900"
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

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-[13px] font-bold text-slate-900 dark:text-white">
                รายการ Tasks — ลากไปวางบนแถบ Capacity ทางขวาเพื่อโอนงานทันที
              </h2>
              <p className="mb-3 mt-0.5 text-[11px] text-slate-500">
                {t('sprints.dragTasksHint')}
              </p>
              <div className="space-y-2">
                {capacity.sprintItems
                  .filter((i) => i.type === 'TASK' || i.type === 'BUG')
                  .map((task) => (
                    <DraggableSprintTask
                      key={task.id}
                      item={task}
                      assigneeName={
                        task.assigneeId
                          ? (displayNameMap.get(task.assigneeId) ?? 'Member')
                          : 'Unassigned'
                      }
                    />
                  ))}
              </div>
            </div>
          </div>

          {/* Right Sticky Pane (5 cols): Dark Slate Team Hero Card + Member Drop Target Bars */}
          <div className="space-y-3.5 lg:col-span-5">
            <div className="rounded-xl bg-slate-900 p-4 text-white shadow-sm">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">{t('sprints.teamSummary')}</span>
                <span
                  className={`font-mono text-sm font-bold ${
                    capacity.summary.isTeamOverCapacity ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {capacity.summary.teamUtilizationPercent}%
                </span>
              </div>
              <div className="mt-1.5 text-2xl font-bold">
                {capacity.summary.totalTeamWorkloadHours} ชม. /{' '}
                {capacity.summary.totalTeamCapacityHours} ชม.
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-700">
                <div
                  className={`h-full rounded-full transition-all ${
                    capacity.summary.isTeamOverCapacity ? 'bg-rose-500' : 'bg-emerald-500'
                  }`}
                  style={{
                    width: `${Math.min(100, Math.max(0, capacity.summary.teamUtilizationPercent))}%`,
                  }}
                />
              </div>
            </div>

            {capacity.summary.members.map((m) => (
              <MemberCapacityBarDropTarget
                key={m.userId}
                userId={m.userId}
                displayName={displayNameMap.get(m.userId) ?? m.userId}
                activity={activityMap.get(m.userId) ?? 'Development'}
                metric={m}
                externalBusy={capacity.externalBusyByUserId[m.userId]}
              />
            ))}
          </div>
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
          <form
            onSubmit={(e) => void handleCreateSprint(e)}
            className="w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-sm font-bold">{t('sprints.createSprint')}</h2>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Sprint 12 — Checkout & Overlap"
              required
              autoFocus
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="date"
                value={newStart}
                onChange={(e) => setNewStart(e.target.value)}
                required
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <input
                type="date"
                value={newEnd}
                onChange={(e) => setNewEnd(e.target.value)}
                required
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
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
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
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
