import {
  draggable,
  dropTargetForElements,
  monitorForElements,
} from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpRight,
  Calendar,
  Copy,
  GripVertical,
  Loader2,
  Pencil,
  Plus,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { apiRequest } from '../../lib/api-client.js';
import {
  BlurFade,
  BorderBeam,
  ShimmerButton,
} from '../../components/magicui/index.js';
import type { BoardMemberDTO, WorkItemViewDTO } from '../../stores/board.store.js';
import { useProjectStore } from '../../stores/project.store.js';
import { toast } from '../../stores/toast.store.js';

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
      className={`flex cursor-grab items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs transition ${
        dragging
          ? 'border-cerulean-600 bg-cerulean-50/80 shadow-sm dark:border-cerulean-400 dark:bg-cerulean-950/35'
          : 'border-zinc-200 bg-white hover:border-cerulean-300 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-cerulean-500/40'
      }`}
    >
      <div className="flex min-w-0 items-center gap-2">
        <GripVertical className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
        <span
          className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
            item.type === 'BUG'
              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
              : 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300'
          }`}
        >
          {item.type}
        </span>
        <span className="truncate font-medium text-zinc-950 dark:text-zinc-100">
          {item.title}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-2.5">
        <span className="text-[11px] text-zinc-500">{assigneeName}</span>
        <span className="font-mono text-xs font-bold text-zinc-900 dark:text-zinc-100">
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
  isTh,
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
  isTh: boolean;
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
      className={`rounded-2xl border p-4 transition ${
        isOver
          ? 'border-2 border-dashed border-cerulean-600 bg-cerulean-50/75 dark:border-cerulean-400 dark:bg-cerulean-950/35'
          : metric.isOverCapacity
            ? 'border-rose-300 bg-white dark:border-rose-900 dark:bg-zinc-900'
            : 'border-zinc-200/90 bg-white dark:border-zinc-800 dark:bg-zinc-900'
      }`}
    >
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2 text-xs">
        <div>
          <div className="flex flex-wrap items-center gap-1.5 font-bold text-zinc-950 dark:text-white">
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
                title={
                  isTh
                    ? 'ตัวชี้วัดแบบรักษาความเป็นส่วนตัว: สมาชิกมีภาระงานชนอยู่ในโปรเจกต์อื่น'
                    : 'Privacy-preserving indicator: member has overlapping commitments in other projects'
                }
                className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
              >
                <ShieldAlert className="h-3 w-3" />
                External Busy (+{externalBusy.externalRemainingHours}h
                {externalBusy.overloadedDaysCount > 0
                  ? isTh
                    ? ` • ล้น ${externalBusy.overloadedDaysCount} วัน`
                    : ` • Over ${externalBusy.overloadedDaysCount}d`
                  : ''}
                )
              </span>
            )}
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-[11px] text-zinc-500">
            <span>{activity}</span>
            <Link
              to={`/my-work?tab=team&member=${userId}`}
              className="inline-flex items-center gap-0.5 font-semibold text-cerulean-600 hover:underline dark:text-cerulean-400"
            >
              {isTh ? 'ดู Overlap รายวัน' : 'Daily Overlap'}
              <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>
        </div>
        <span
          className={`font-mono text-xs font-bold ${
            metric.isOverCapacity ? 'text-rose-600' : 'text-zinc-800 dark:text-zinc-200'
          }`}
        >
          {metric.assignedWorkloadHours}h / {metric.netCapacityHours}h
        </span>
      </div>

      <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
        <div
          className={`h-full rounded-full transition-all ${
            metric.isOverCapacity
              ? 'bg-rose-600'
              : metric.utilizationPercent >= 85
                ? 'bg-amber-500'
                : 'bg-cerulean-600 dark:bg-cerulean-500'
          }`}
          style={{ width: `${widthPct}%` }}
        />
      </div>

      {isOver && (
        <div className="mt-2 text-[11px] font-semibold text-cerulean-700 dark:text-cerulean-300">
          {isTh
            ? `ปล่อยการ์ดที่นี่เพื่อโอนงานให้ ${displayName} ทันที`
            : `Drop here to reassign immediately to ${displayName}`}
        </div>
      )}
    </div>
  );
}

export function SprintCapacityPage() {
  const { t, i18n } = useTranslation();
  const isTh = i18n.language === 'th';
  const { projectId } = useParams<{ projectId: string }>();
  const { projects, setActiveProject } = useProjectStore();

  const [sprints, setSprints] = useState<SprintDTO[]>([]);
  const [selectedSprintId, setSelectedSprintId] = useState<string>('');
  const [capacity, setCapacity] = useState<SprintCapacityResponse | null>(null);
  const [projectMembers, setProjectMembers] = useState<BoardMemberDTO[]>([]);
  const [backlogStories, setBacklogStories] = useState<WorkItemViewDTO[]>([]);
  const [loading, setLoading] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newStart, setNewStart] = useState(new Date().toISOString().slice(0, 10));
  const [newEnd, setNewEnd] = useState(
    new Date(Date.now() + 13 * 86_400_000).toISOString().slice(0, 10),
  );

  // Edit / Adjust Sprint Dates & Status Modal state
  const [showEditSprint, setShowEditSprint] = useState(false);
  const [editSprintName, setEditSprintName] = useState('');
  const [editSprintStart, setEditSprintStart] = useState('');
  const [editSprintEnd, setEditSprintEnd] = useState('');
  const [editSprintStatus, setEditSprintStatus] = useState<'PLANNED' | 'ACTIVE' | 'COMPLETED'>(
    'ACTIVE',
  );
  const [savingSprintEdit, setSavingSprintEdit] = useState(false);
  const [confirmDeleteSprint, setConfirmDeleteSprint] = useState(false);
  const [deletingSprint, setDeletingSprint] = useState(false);

  const [showCapModal, setShowCapModal] = useState(false);
  const [capDrafts, setCapDrafts] = useState<
    Array<{ userId: string; displayName: string; dailyHours: string; activity: string }>
  >([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeProject = projects.find((p) => p.id === projectId) ?? null;

  async function loadProjectSprintContext(targetProjectId: string, preferredSprintId?: string) {
    setLoading(true);
    setError(null);
    try {
      const [sprintsRes, boardRes, wiRes] = await Promise.all([
        apiRequest<{ sprints: SprintDTO[] }>(`/api/v1/projects/${targetProjectId}/sprints`),
        apiRequest<{ members: BoardMemberDTO[] }>(`/api/v1/projects/${targetProjectId}/board`),
        apiRequest<{ items: WorkItemViewDTO[] }>(`/api/v1/projects/${targetProjectId}/work-items`),
      ]);

      setSprints(sprintsRes.sprints);
      setProjectMembers(boardRes.members);
      setBacklogStories(
        wiRes.items.filter(
          (i) =>
            (i.type === 'STORY' || (i.type === 'BUG' && i.bugLevel === 'STORY_LEVEL')) &&
            i.iterationId === null,
        ),
      );

      // Strictly pick a sprint that belongs to THIS project (never carry over previous project's sprint!)
      const validPreferred = preferredSprintId
        ? sprintsRes.sprints.find((s) => s.id === preferredSprintId)?.id
        : undefined;
      const chosen =
        validPreferred ??
        sprintsRes.sprints.find((s) => s.status === 'ACTIVE')?.id ??
        sprintsRes.sprints[0]?.id ??
        '';

      setSelectedSprintId(chosen);
      if (chosen) {
        const capRes = await apiRequest<SprintCapacityResponse>(
          `/api/v1/sprints/${chosen}/capacity`,
        );
        setCapacity(capRes);
      } else {
        setCapacity(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sprint data.');
    } finally {
      setLoading(false);
    }
  }

  async function refreshCurrentSprint(sprintId: string) {
    if (!projectId) return;
    const [capRes, wiRes] = await Promise.all([
      apiRequest<SprintCapacityResponse>(`/api/v1/sprints/${sprintId}/capacity`),
      apiRequest<{ items: WorkItemViewDTO[] }>(`/api/v1/projects/${projectId}/work-items`),
    ]);
    setCapacity(capRes);
    setBacklogStories(
      wiRes.items.filter(
        (i) =>
          (i.type === 'STORY' || (i.type === 'BUG' && i.bugLevel === 'STORY_LEVEL')) &&
          i.iterationId === null,
      ),
    );
  }

  // Strictly reset state on projectId change so Sprint is ALWAYS 100% scoped to current project
  useEffect(() => {
    if (!projectId) return;
    setActiveProject(projectId);
    setSprints([]);
    setSelectedSprintId('');
    setCapacity(null);
    setProjectMembers([]);
    setBacklogStories([]);
    setMessage(null);
    setError(null);
    void loadProjectSprintContext(projectId);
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
        })
          .then(() => {
            toast.success(isTh ? 'โอนงานให้สมาชิกเรียบร้อยแล้ว' : 'Task reassigned');
            if (selectedSprintId) void refreshCurrentSprint(selectedSprintId);
          })
          .catch((err) => {
            const msg = err instanceof Error ? err.message : 'Reassign failed.';
            setError(msg);
            toast.error(isTh ? 'โอนงานไม่สำเร็จ' : 'Reassign failed', msg);
          });
      },
    });
  }, [selectedSprintId, projectId, isTh]);

  async function handleCreateSprint(e: FormEvent) {
    e.preventDefault();
    if (!projectId) return;
    setError(null);
    try {
      const res = await apiRequest<{ sprint: SprintDTO }>(`/api/v1/projects/${projectId}/sprints`, {
        method: 'POST',
        body: JSON.stringify({
          name: newName,
          startDate: newStart,
          endDate: newEnd,
          status: 'ACTIVE',
        }),
      });
      // Automatically seed 8h/day default capacity for all current project members so Sprint connects immediately!
      for (const member of projectMembers) {
        await apiRequest(`/api/v1/sprints/${res.sprint.id}/capacity`, {
          method: 'PUT',
          body: JSON.stringify({
            userId: member.userId,
            dailyHours: 8,
            activity: 'Development',
          }),
        }).catch(() => undefined);
      }
      setShowCreate(false);
      setNewName('');
      const okMsg = isTh
        ? `สร้าง "${res.sprint.name}" และตั้งค่า Capacity เริ่มต้นให้สมาชิกในโปรเจกต์เรียบร้อยแล้ว`
        : `Created "${res.sprint.name}" and seeded default member capacities.`;
      setMessage(okMsg);
      toast.success(isTh ? 'สร้าง Sprint ใหม่เรียบร้อยแล้ว' : 'Sprint created', res.sprint.name);
      await loadProjectSprintContext(projectId, res.sprint.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create sprint.';
      setError(msg);
      toast.error(isTh ? 'สร้าง Sprint ไม่สำเร็จ' : 'Failed to create sprint', msg);
    }
  }

  function openEditSprintModal() {
    const cur = sprints.find((s) => s.id === selectedSprintId);
    if (!cur) return;
    setEditSprintName(cur.name);
    setEditSprintStart(cur.startDate);
    setEditSprintEnd(cur.endDate);
    setEditSprintStatus(cur.status);
    setConfirmDeleteSprint(false);
    setShowEditSprint(true);
  }

  function shiftEditEndDate(deltaDays: number) {
    if (!editSprintEnd) return;
    const dt = new Date(`${editSprintEnd}T00:00:00.000Z`);
    dt.setUTCDate(dt.getUTCDate() + deltaDays);
    const nextIso = dt.toISOString().slice(0, 10);
    if (editSprintStart && nextIso < editSprintStart) {
      toast.warning(
        isTh
          ? 'วันสิ้นสุดต้องไม่น้อยกว่าวันเริ่มต้น Sprint'
          : 'End date cannot be earlier than the sprint start date.',
      );
      return;
    }
    setEditSprintEnd(nextIso);
  }

  function computeSprintDayStats(startIso: string, endIso: string): { total: number; working: number } {
    if (!startIso || !endIso || endIso < startIso) return { total: 0, working: 0 };
    let total = 0;
    let working = 0;
    const cur = new Date(`${startIso}T00:00:00.000Z`);
    const end = new Date(`${endIso}T00:00:00.000Z`);
    while (cur <= end && total <= 366) {
      total += 1;
      const dow = cur.getUTCDay();
      if (dow !== 0 && dow !== 6) working += 1;
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    return { total, working };
  }

  async function handleUpdateSprint(e: FormEvent) {
    e.preventDefault();
    if (!projectId || !selectedSprintId) return;
    if (editSprintEnd < editSprintStart) {
      toast.error(
        isTh ? 'วันที่ไม่ถูกต้อง' : 'Invalid Dates',
        isTh
          ? 'วันสิ้นสุด Sprint ต้องมากกว่าหรือเท่ากับวันเริ่มต้น'
          : 'Sprint end date must be on or after the start date.',
      );
      return;
    }
    setError(null);
    setSavingSprintEdit(true);
    try {
      const res = await apiRequest<{ sprint: SprintDTO }>(`/api/v1/sprints/${selectedSprintId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editSprintName.trim(),
          startDate: editSprintStart,
          endDate: editSprintEnd,
          status: editSprintStatus,
        }),
      });
      setShowEditSprint(false);
      const okMsg = isTh
        ? `อัปเดต "${res.sprint.name}" (${res.sprint.startDate} → ${res.sprint.endDate}) และคำนวณ Capacity ใหม่เรียบร้อยแล้ว`
        : `Updated "${res.sprint.name}" (${res.sprint.startDate} → ${res.sprint.endDate}) and recalculated capacity.`;
      setMessage(okMsg);
      toast.success(
        isTh ? 'บันทึกการแก้ไข Sprint เรียบร้อยแล้ว' : 'Sprint updated',
        `${res.sprint.startDate} → ${res.sprint.endDate}`,
      );
      await loadProjectSprintContext(projectId, res.sprint.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update sprint.';
      setError(msg);
      toast.error(isTh ? 'แก้ไข Sprint ไม่สำเร็จ' : 'Failed to update sprint', msg);
    } finally {
      setSavingSprintEdit(false);
    }
  }

  async function handleDeleteSprint() {
    if (!projectId || !selectedSprintId) return;
    setError(null);
    setDeletingSprint(true);
    try {
      const curName = sprints.find((s) => s.id === selectedSprintId)?.name ?? 'Sprint';
      const res = await apiRequest<{ movedToBacklogCount: number }>(
        `/api/v1/sprints/${selectedSprintId}`,
        { method: 'DELETE' },
      );
      setShowEditSprint(false);
      setConfirmDeleteSprint(false);
      const detail =
        res.movedToBacklogCount > 0
          ? isTh
            ? `ย้ายงาน ${res.movedToBacklogCount} รายการกลับไปที่ Backlog แล้ว`
            : `Moved ${res.movedToBacklogCount} item(s) back to Backlog`
          : curName;
      setMessage(
        isTh
          ? `ลบ "${curName}" เรียบร้อยแล้ว${res.movedToBacklogCount > 0 ? ` (${detail})` : ''}`
          : `Deleted "${curName}"${res.movedToBacklogCount > 0 ? ` (${detail})` : ''}`,
      );
      toast.success(isTh ? 'ลบ Sprint เรียบร้อยแล้ว' : 'Sprint deleted', detail);
      await loadProjectSprintContext(projectId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to delete sprint.';
      setError(msg);
      toast.error(isTh ? 'ลบ Sprint ไม่สำเร็จ' : 'Failed to delete sprint', msg);
    } finally {
      setDeletingSprint(false);
    }
  }

  async function handleSeedAllProjectMembersCapacity() {
    if (!selectedSprintId || projectMembers.length === 0) return;
    setError(null);
    try {
      for (const member of projectMembers) {
        await apiRequest(`/api/v1/sprints/${selectedSprintId}/capacity`, {
          method: 'PUT',
          body: JSON.stringify({
            userId: member.userId,
            dailyHours: 8,
            activity: 'Development',
          }),
        });
      }
      const okMsg = isTh
        ? `ตั้งค่า Capacity เริ่มต้น (8 ชม./วัน) ให้สมาชิกทั้ง ${projectMembers.length} คนในโปรเจกต์แล้ว`
        : `Seeded default capacity (8h/day) for all ${projectMembers.length} project member(s).`;
      setMessage(okMsg);
      toast.success(isTh ? 'ตั้งค่า Capacity เรียบร้อยแล้ว' : 'Capacity initialized', okMsg);
      await refreshCurrentSprint(selectedSprintId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to initialize member capacities.';
      setError(msg);
      toast.error(isTh ? 'ตั้งค่า Capacity ไม่สำเร็จ' : 'Failed to set capacity', msg);
    }
  }

  function openCapacityEditor() {
    const existingByUser = new Map((capacity?.entries ?? []).map((e) => [e.userId, e]));
    setCapDrafts(
      projectMembers.map((m) => {
        const ex = existingByUser.get(m.userId);
        return {
          userId: m.userId,
          displayName: m.displayName,
          dailyHours: ex ? String(ex.dailyHours) : '8',
          activity: ex ? ex.activity : 'Development',
        };
      }),
    );
    setShowCapModal(true);
  }

  async function handleSaveCapacities(e: FormEvent) {
    e.preventDefault();
    if (!selectedSprintId) return;
    setError(null);
    try {
      for (const row of capDrafts) {
        await apiRequest(`/api/v1/sprints/${selectedSprintId}/capacity`, {
          method: 'PUT',
          body: JSON.stringify({
            userId: row.userId,
            dailyHours: Number(row.dailyHours) || 0,
            activity: row.activity || 'Development',
          }),
        });
      }
      setShowCapModal(false);
      setMessage(
        isTh
          ? 'บันทึกกำลังการผลิต (Capacity) ของสมาชิกในโปรเจกต์เรียบร้อยแล้ว'
          : 'Saved member capacity settings.',
      );
      toast.success(isTh ? 'บันทึก Capacity เรียบร้อยแล้ว' : 'Capacity saved');
      await refreshCurrentSprint(selectedSprintId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save capacities.';
      setError(msg);
      toast.error(isTh ? 'บันทึก Capacity ไม่สำเร็จ' : 'Failed to save capacity', msg);
    }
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
    const okMsg = isTh
      ? `คัดลอก Capacity ${res.copiedCount} รายการจาก ${prevSprint.name} เรียบร้อยแล้ว`
      : `Copied ${res.copiedCount} capacity row(s) from ${prevSprint.name}.`;
    setMessage(okMsg);
    toast.success(isTh ? 'คัดลอก Capacity เรียบร้อยแล้ว' : 'Capacity copied', okMsg);
    await refreshCurrentSprint(selectedSprintId);
  }

  async function handleAtomicMoveStory(storyId: string, targetIterationId: string) {
    if (!storyId) return;
    try {
      const res = await apiRequest<{ movedCount: number }>(
        `/api/v1/work-items/${storyId}/move-sprint`,
        {
          method: 'POST',
          body: JSON.stringify({ iterationId: targetIterationId || null }),
        },
      );
      const okMsg = isTh
        ? `ย้าย Story + Task ลูกแบบ Atomic สำเร็จ (${res.movedCount} รายการ)`
        : `Atomically moved Story + child tasks (${res.movedCount} item(s)).`;
      setMessage(okMsg);
      toast.success(isTh ? 'ย้าย Story ข้าม Sprint เรียบร้อยแล้ว' : 'Story moved', okMsg);
      if (selectedSprintId) await refreshCurrentSprint(selectedSprintId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Move story failed.';
      setError(msg);
      toast.error(isTh ? 'ย้าย Story ไม่สำเร็จ' : 'Failed to move story', msg);
    }
  }

  const displayNameMap = new Map([
    ...projectMembers.map((m) => [m.userId, m.displayName] as const),
    ...(capacity?.entries ?? []).map((e) => [e.userId, e.displayName] as const),
  ]);
  const activityMap = new Map((capacity?.entries ?? []).map((e) => [e.userId, e.activity]));

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      {/* Row 1: Page Title + Primary Actions */}
      <BlurFade delay={20} className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            {activeProject && (
              <span className="rounded-lg bg-cerulean-600 px-2.5 py-0.5 font-mono text-xs font-bold text-white dark:bg-cerulean-600 dark:text-white">
                {activeProject.projectKey}
              </span>
            )}
            <h1 className="text-xl font-bold tracking-[-0.025em] text-zinc-950 dark:text-white">
              {t('sprints.title')}
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-zinc-500">{t('sprints.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedSprintId && (
            <button
              type="button"
              onClick={openCapacityEditor}
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-zinc-200/90 bg-white px-3 text-xs font-semibold text-zinc-700 shadow-2xs transition hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {isTh
                ? `ตั้งค่า Capacity (${projectMembers.length})`
                : `Configure Capacity (${projectMembers.length})`}
            </button>
          )}

          <button
            data-testid="sprint-copy-capacity-button"
            type="button"
            disabled={sprints.length < 2}
            onClick={() => void handleCopyCapacity()}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-zinc-200/90 bg-white px-3 text-xs font-semibold text-zinc-700 shadow-2xs transition hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Copy className="h-3.5 w-3.5" />
            {t('sprints.copyCapacity')}
          </button>

          <ShimmerButton
            data-testid="sprint-create-button"
            type="button"
            onClick={() => setShowCreate(true)}
            className="h-9 px-3.5 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            {t('sprints.createSprint')}
          </ShimmerButton>
        </div>
      </BlurFade>

      {/* Row 2: Dedicated Sprint Selector Bar with Magic UI BorderBeam on Active Sprint */}
      {sprints.length > 0 && (
        <BlurFade delay={60}>
        <div className="surface-card relative flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-2xl px-4 py-3">
          {capacity?.iteration.status === 'ACTIVE' && (
            <BorderBeam size={140} duration={12} colorFrom="#38bdf8" colorTo="#0072ce" radius={16} />
          )}
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <span className="text-xs font-semibold text-zinc-500">
              {isTh ? 'Sprint ที่กำลังวางแผน:' : 'Planning Sprint:'}
            </span>
            <select
              data-testid="sprint-select"
              value={selectedSprintId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedSprintId(nextId);
                if (nextId) void refreshCurrentSprint(nextId);
              }}
              className="h-9 max-w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold text-zinc-900 sm:min-w-[300px] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            >
              {sprints.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.startDate} → {s.endDate}) • {s.status}
                </option>
              ))}
            </select>

            {selectedSprintId && (
              <button
                data-testid="sprint-edit-button"
                type="button"
                onClick={openEditSprintModal}
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-800 shadow-2xs transition hover:border-cerulean-300 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <Pencil className="h-3.5 w-3.5" />
                {isTh ? 'แก้ไขวัน / ชื่อ Sprint' : 'Edit Sprint Dates / Name'}
              </button>
            )}
          </div>
          <div className="text-[11px] font-medium text-zinc-400">
            {isTh
              ? `ทั้งหมด ${sprints.length} Sprint ในโปรเจกต์นี้`
              : `${sprints.length} sprint(s) in this project`}
          </div>
        </div>
        </BlurFade>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {message && (
        <div className="rounded-xl border border-zinc-200 bg-zinc-100 px-4 py-2.5 text-xs font-medium text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
          {message}
        </div>
      )}

      {/* Guided Empty State scoped to THIS project */}
      {!loading && sprints.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-zinc-300 bg-white p-10 text-center dark:border-zinc-700 dark:bg-zinc-900">
          <div className="text-sm font-bold text-zinc-950 dark:text-white">
            {isTh
              ? `โปรเจกต์ ${activeProject ? `"${activeProject.name}"` : 'นี้'} ยังไม่มี Sprint`
              : `${activeProject ? `"${activeProject.name}"` : 'This project'} has no sprints yet`}
          </div>
          <p className="max-w-md text-xs text-zinc-500">
            {isTh
              ? `เมื่อสร้าง Sprint ใหม่ ระบบจะเชื่อมสมาชิกทั้ง ${projectMembers.length} คนของโปรเจกต์นี้พร้อมตั้งค่า Capacity เริ่มต้นให้ทันที`
              : `Creating your first sprint will automatically initialize default capacity for all ${projectMembers.length} project member(s).`}
          </p>
          <ShimmerButton
            type="button"
            onClick={() => setShowCreate(true)}
            className="px-4 py-2 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            {isTh ? 'สร้าง Sprint แรกของโปรเจกต์นี้' : 'Create First Sprint'}
          </ShimmerButton>
        </div>
      )}

      {/* Split-Pane Layout */}
      {capacity && (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Left Pane (7 cols): Pull from Backlog + Atomic Stories + Draggable Tasks */}
          <div className="space-y-4 lg:col-span-7">
            {/* Pull Unassigned Backlog Stories into THIS Sprint */}
            {backlogStories.length > 0 && (
              <div className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 text-xs">
                <div className="flex min-w-0 flex-1 items-center gap-2 font-semibold text-zinc-900 dark:text-zinc-100">
                  <ArrowDownToLine className="h-4 w-4 shrink-0 text-zinc-700 dark:text-zinc-300" />
                  <span className="truncate">
                    {isTh
                      ? `ดึง Story จาก Backlog เข้า ${capacity.iteration.name} (พร้อม Task ลูก)`
                      : `Pull Backlog Story into ${capacity.iteration.name} (with child tasks)`}
                  </span>
                </div>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      void handleAtomicMoveStory(e.target.value, selectedSprintId);
                      e.target.value = '';
                    }
                  }}
                  className="h-9 w-full max-w-full rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-semibold text-zinc-800 focus:border-cerulean-600 focus:bg-white focus:outline-none sm:w-64 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                >
                  <option value="">
                    {isTh ? '+ เลือก Story ที่จะดึงเข้า Sprint...' : '+ Select Story to pull in...'}
                  </option>
                  {backlogStories.map((st) => (
                    <option key={st.id} value={st.id}>
                      [{st.storyPoints} pts] {st.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="surface-card rounded-2xl p-4">
              <h2 className="mb-3 text-[13px] font-bold text-zinc-950 dark:text-white">
                {t('sprints.atomicStoryMove')}
              </h2>
              {capacity.sprintItems.filter((i) => i.type === 'STORY').length === 0 ? (
                <p className="text-xs text-zinc-400">
                  {isTh
                    ? 'ยังไม่มี Story ใน Sprint นี้ — ดึงจาก Backlog ด้านบนหรือกำหนด Sprint ที่หน้า Backlog 4 ระดับ'
                    : 'No Stories in this sprint yet — pull from Backlog above or assign a Sprint in the 4-Level Backlog.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {capacity.sprintItems
                    .filter((i) => i.type === 'STORY')
                    .map((story) => (
                      <div
                        key={story.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50/80 px-3 py-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-800/40"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                            STORY
                          </span>
                          <span className="truncate font-semibold text-zinc-900 dark:text-zinc-100">
                            {story.title}
                          </span>
                          <span className="shrink-0 text-[11px] text-zinc-400">
                            {story.storyPoints} pts
                          </span>
                        </div>
                        <select
                          data-testid="story-move-sprint-select"
                          value={selectedSprintId}
                          onChange={(e) => void handleAtomicMoveStory(story.id, e.target.value)}
                          className="h-8 max-w-[160px] shrink-0 rounded-lg border border-zinc-200 bg-white px-2.5 text-[11px] font-medium focus:border-cerulean-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-cerulean-400"
                        >
                          <option value="">
                            {isTh ? 'ย้ายกลับ Backlog' : 'Move back to Backlog'}
                          </option>
                          {sprints.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                </div>
              )}
            </div>

            <div className="surface-card rounded-2xl p-4">
              <h2 className="text-[13px] font-bold text-zinc-950 dark:text-white">
                {isTh
                  ? 'รายการ Tasks — ลากไปวางบนแถบ Capacity ทางขวาเพื่อโอนงานทันที'
                  : 'Sprint Tasks — Drag onto a Capacity Bar to Reassign'}
              </h2>
              <p className="mb-3 mt-0.5 text-[11px] text-zinc-500">
                {t('sprints.dragTasksHint')}
              </p>
              {capacity.sprintItems.filter((i) => i.type === 'TASK' || i.type === 'BUG').length ===
              0 ? (
                <p className="text-xs text-zinc-400">
                  {isTh ? 'ยังไม่มี Task / Bug ใน Sprint นี้' : 'No Tasks or Bugs in this sprint yet.'}
                </p>
              ) : (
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
              )}
            </div>
          </div>

          {/* Right Sticky Pane (5 cols): Obsidian Team Hero Card + Member Drop Target Bars */}
          <div className="space-y-3.5 lg:sticky lg:top-0 lg:col-span-5">
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 text-white shadow-sm">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-zinc-300">{t('sprints.teamSummary')}</span>
                <span
                  className={`font-mono text-sm font-bold ${
                    capacity.summary.isTeamOverCapacity ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {capacity.summary.teamUtilizationPercent}%
                </span>
              </div>
              <div className="mt-1.5 text-2xl font-bold">
                {capacity.summary.totalTeamWorkloadHours} {isTh ? 'ชม.' : 'h'} /{' '}
                {capacity.summary.totalTeamCapacityHours} {isTh ? 'ชม.' : 'h'}
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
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

            {capacity.summary.members.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-5 text-center text-xs dark:border-zinc-700 dark:bg-zinc-900">
                <p className="font-semibold text-zinc-700 dark:text-zinc-200">
                  {isTh
                    ? 'ยังไม่ได้กำหนด Capacity ของสมาชิกใน Sprint นี้'
                    : 'No member capacities configured for this sprint yet'}
                </p>
                <p className="mt-1 text-zinc-500">
                  {isTh
                    ? `พบสมาชิกในโปรเจกต์นี้ ${projectMembers.length} คน`
                    : `${projectMembers.length} member(s) found in this project`}
                </p>
                {projectMembers.length > 0 && (
                  <ShimmerButton
                    type="button"
                    onClick={() => void handleSeedAllProjectMembersCapacity()}
                    className="mt-3 px-3.5 py-2 text-xs"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    {isTh
                      ? `ดึงสมาชิกทั้ง ${projectMembers.length} คน (ตั้งเริ่มต้น 8 ชม./วัน)`
                      : `Seed all ${projectMembers.length} member(s) (8h/day default)`}
                  </ShimmerButton>
                )}
              </div>
            ) : (
              capacity.summary.members.map((m) => (
                <MemberCapacityBarDropTarget
                  key={m.userId}
                  userId={m.userId}
                  displayName={displayNameMap.get(m.userId) ?? m.userId}
                  activity={activityMap.get(m.userId) ?? 'Development'}
                  metric={m}
                  externalBusy={capacity.externalBusyByUserId[m.userId]}
                  isTh={isTh}
                />
              ))
            )}
          </div>
        </div>
      )}

      {/* Create Sprint Modal */}
      {showCreate && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCreate(false);
          }}
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-[2px]"
        >
          <form
            onSubmit={(e) => void handleCreateSprint(e)}
            className="animate-modal-pop w-full max-w-md space-y-3 rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
          >
            <h2 className="text-sm font-bold text-zinc-950 dark:text-white">
              {t('sprints.createSprint')} {activeProject ? `(${activeProject.projectKey})` : ''}
            </h2>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Sprint 1 — Core Setup"
              required
              autoFocus
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="date"
                value={newStart}
                onChange={(e) => setNewStart(e.target.value)}
                required
                className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
              <input
                type="date"
                value={newEnd}
                onChange={(e) => setNewEnd(e.target.value)}
                required
                className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-xl border border-zinc-200 px-3.5 py-1.5 text-xs dark:border-zinc-700"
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

      {/* Edit Sprint Dates / Name / Status / Delete Modal */}
      {showEditSprint && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingSprintEdit && !deletingSprint) {
              setShowEditSprint(false);
            }
          }}
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-[2px]"
        >
          <form
            onSubmit={(e) => void handleUpdateSprint(e)}
            className="animate-modal-pop w-full max-w-lg overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cerulean-600 text-white dark:bg-cerulean-600 dark:text-white">
                  <Calendar className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-zinc-950 dark:text-white">
                    {isTh ? 'แก้ไขการตั้งค่า Sprint' : 'Edit Sprint Settings'}
                  </h2>
                  <p className="text-xs text-zinc-500">
                    {isTh
                      ? 'ปรับเพิ่ม/ลดวัน เปลี่ยนชื่อ หรืออัปเดตสถานะได้ทันที (ระบบคำนวณ Capacity ใหม่อัตโนมัติ)'
                      : 'Adjust dates, rename, or update sprint status (team capacity recalculates automatically).'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowEditSprint(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 px-6 py-5">
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
                <div className="sm:col-span-7">
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                    {isTh ? 'ชื่อ Sprint' : 'Sprint Name'}
                  </label>
                  <input
                    data-testid="sprint-edit-name-input"
                    value={editSprintName}
                    onChange={(e) => setEditSprintName(e.target.value)}
                    required
                    className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                    {isTh ? 'สถานะ Sprint' : 'Sprint Status'}
                  </label>
                  <select
                    data-testid="sprint-edit-status-select"
                    value={editSprintStatus}
                    onChange={(e) =>
                      setEditSprintStatus(e.target.value as 'PLANNED' | 'ACTIVE' | 'COMPLETED')
                    }
                    className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                  >
                    <option value="PLANNED">
                      {isTh ? 'PLANNED — วางแผนไว้' : 'PLANNED'}
                    </option>
                    <option value="ACTIVE">
                      {isTh ? 'ACTIVE — กำลังดำเนินการ' : 'ACTIVE'}
                    </option>
                    <option value="COMPLETED">
                      {isTh ? 'COMPLETED — เสร็จสิ้นแล้ว' : 'COMPLETED'}
                    </option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                    {isTh ? 'วันเริ่มต้น (Start Date)' : 'Start Date'}
                  </label>
                  <input
                    data-testid="sprint-edit-start-input"
                    type="date"
                    value={editSprintStart}
                    onChange={(e) => setEditSprintStart(e.target.value)}
                    required
                    className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                    {isTh ? 'วันสิ้นสุด (End Date)' : 'End Date'}
                  </label>
                  <input
                    data-testid="sprint-edit-end-input"
                    type="date"
                    value={editSprintEnd}
                    onChange={(e) => setEditSprintEnd(e.target.value)}
                    required
                    className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </div>
              </div>

              {/* Quick Flex Day Adjustments */}
              <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 dark:border-zinc-800 dark:bg-zinc-800/50">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                    {isTh ? 'ปรับเพิ่ม / ลดวันสิ้นสุดแบบเร็ว:' : 'Quick end-date adjustment:'}
                  </span>
                  {(() => {
                    const stats = computeSprintDayStats(editSprintStart, editSprintEnd);
                    return (
                      <span className="rounded-full border border-zinc-200 bg-white px-2.5 py-0.5 font-mono text-xs font-bold text-zinc-900 shadow-2xs dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
                        {isTh
                          ? `รวม ${stats.total} วัน (วันทำงาน ${stats.working} วัน)`
                          : `${stats.total} days total (${stats.working} working days)`}
                      </span>
                    );
                  })()}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: isTh ? '-3 วัน' : '-3d', delta: -3 },
                    { label: isTh ? '-1 วัน' : '-1d', delta: -1 },
                    { label: isTh ? '+1 วัน' : '+1d', delta: 1 },
                    { label: isTh ? '+3 วัน' : '+3d', delta: 3 },
                    { label: isTh ? '+7 วัน (1 สัปดาห์)' : '+7d (1 week)', delta: 7 },
                  ].map((btn) => (
                    <button
                      key={btn.delta}
                      type="button"
                      onClick={() => shiftEditEndDate(btn.delta)}
                      className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-800 transition hover:border-cerulean-600 hover:bg-cerulean-50 hover:text-cerulean-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-cerulean-400 dark:hover:bg-cerulean-950/40 dark:hover:text-cerulean-300"
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 bg-zinc-50/80 px-6 py-3.5 dark:border-zinc-800 dark:bg-zinc-900/80">
              {confirmDeleteSprint ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                    {isTh
                      ? 'ยืนยันลบ? (งานจะย้ายกลับ Backlog)'
                      : 'Confirm delete? (Items return to Backlog)'}
                  </span>
                  <button
                    data-testid="sprint-delete-confirm-button"
                    type="button"
                    disabled={deletingSprint}
                    onClick={() => void handleDeleteSprint()}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    {deletingSprint && <Loader2 className="h-3 w-3 animate-spin" />}
                    {isTh ? 'ลบเลย' : 'Delete Now'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteSprint(false)}
                    className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                  >
                    {t('app.cancel')}
                  </button>
                </div>
              ) : (
                <button
                  data-testid="sprint-delete-button"
                  type="button"
                  onClick={() => setConfirmDeleteSprint(true)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-rose-200 px-3.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {isTh ? 'ลบ Sprint นี้' : 'Delete Sprint'}
                </button>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={savingSprintEdit}
                  onClick={() => setShowEditSprint(false)}
                  className="h-10 rounded-xl border border-zinc-200 bg-white px-4 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                >
                  {t('app.cancel')}
                </button>
                <ShimmerButton
                  data-testid="sprint-edit-save-button"
                  type="submit"
                  disabled={savingSprintEdit}
                  className="h-10 px-5 text-xs"
                >
                  {savingSprintEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {isTh ? 'บันทึกการแก้ไข' : t('app.save')}
                </ShimmerButton>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Member Capacity Editor Modal */}
      {showCapModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCapModal(false);
          }}
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-[2px]"
        >
          <form
            onSubmit={(e) => void handleSaveCapacities(e)}
            className="animate-modal-pop w-full max-w-lg space-y-3.5 rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
          >
            <h2 className="text-sm font-bold text-zinc-950 dark:text-white">
              {isTh
                ? `ตั้งค่ากำลังการผลิตสมาชิก (${capacity?.iteration.name})`
                : `Configure Member Capacity (${capacity?.iteration.name})`}
            </h2>
            <div className="max-h-72 space-y-2.5 overflow-y-auto">
              {capDrafts.map((row, idx) => (
                <div
                  key={row.userId}
                  className="grid grid-cols-12 items-center gap-2 rounded-xl border border-zinc-200 p-2.5 text-xs dark:border-zinc-800"
                >
                  <span className="col-span-5 truncate font-semibold">{row.displayName}</span>
                  <input
                    value={row.activity}
                    onChange={(e) => {
                      const next = [...capDrafts];
                      next[idx] = { ...row, activity: e.target.value };
                      setCapDrafts(next);
                    }}
                    className="col-span-4 rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                  />
                  <div className="col-span-3 flex items-center gap-1">
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="24"
                      value={row.dailyHours}
                      onChange={(e) => {
                        const next = [...capDrafts];
                        next[idx] = { ...row, dailyHours: e.target.value };
                        setCapDrafts(next);
                      }}
                      className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1 text-right font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                    />
                    <span className="text-[10px] text-zinc-400">h/d</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCapModal(false)}
                className="rounded-xl border border-zinc-200 px-3.5 py-1.5 text-xs dark:border-zinc-700"
              >
                {t('app.cancel')}
              </button>
              <ShimmerButton type="submit" className="px-4 py-1.5 text-xs">
                {t('app.save')}
              </ShimmerButton>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
