import {
  ArrowRight,
  Check,
  History,
  Loader2,
  MessageSquare,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { apiRequest } from '../../lib/api-client.js';
import { BUG_LEVEL_GUIDES, WORK_ITEM_GUIDES } from '../../lib/work-item-guide.js';
import type {
  BoardMemberDTO,
  SprintOptionDTO,
  WorkItemViewDTO,
} from '../../stores/board.store.js';
import { toast } from '../../stores/toast.store.js';

interface CommentDTO {
  id: string;
  authorName: string;
  bodySanitized: string;
  createdAt: string;
}

interface HistoryDTO {
  id: string;
  actorName: string;
  fieldName: string;
  oldValue: unknown;
  newValue: unknown;
  oldDisplay?: string | null;
  newDisplay?: string | null;
  createdAt: string;
}

const HISTORY_FIELD_LABELS: Record<string, { th: string; en: string }> = {
  title: { th: 'หัวข้องาน', en: 'Title' },
  state: { th: 'สถานะงาน', en: 'State' },
  columnId: { th: 'คอลัมน์บนบอร์ด', en: 'Board Column' },
  swimlaneId: { th: 'แถว Swimlane', en: 'Swimlane' },
  iterationId: { th: 'รอบ Sprint', en: 'Sprint' },
  assigneeId: { th: 'ผู้รับผิดชอบ', en: 'Assignee' },
  parentId: { th: 'งานแม่ (Parent)', en: 'Parent Item' },
  priority: { th: 'ความสำคัญ', en: 'Priority' },
  storyPoints: { th: 'Story Points', en: 'Story Points' },
  originalEstimate: { th: 'เวลาประเมินตั้งต้น', en: 'Original Estimate' },
  completedWork: { th: 'ชั่วโมงที่ทำไปแล้ว', en: 'Completed Work' },
  remainingWork: { th: 'ชั่วโมงคงเหลือ', en: 'Remaining Work' },
  plannedStartDate: { th: 'วันที่เริ่มวางแผน', en: 'Planned Start Date' },
  dueDate: { th: 'วันครบกำหนด', en: 'Due Date' },
  description: { th: 'รายละเอียดงาน', en: 'Description' },
  acceptanceCriteria: { th: 'เงื่อนไขการยอมรับ (AC)', en: 'Acceptance Criteria' },
  activity: { th: 'ประเภทกิจกรรม', en: 'Activity' },
  bugLevel: { th: 'ระดับ Bug', en: 'Bug Level' },
  valueArea: { th: 'หมวดคุณค่า', en: 'Value Area' },
  rankCode: { th: 'ลำดับการ์ด', en: 'Card Order' },
};

function formatHistoryValue(
  fieldName: string,
  displayVal: string | null | undefined,
  rawVal: unknown,
  isTh: boolean,
): string {
  const effective =
    displayVal !== undefined
      ? displayVal
      : rawVal === null || rawVal === undefined
        ? null
        : typeof rawVal === 'string'
          ? rawVal
          : String(rawVal);

  if (effective === null || effective === '') {
    if (fieldName === 'iterationId') return isTh ? 'Backlog (ยังไม่ลง Sprint)' : 'Backlog';
    if (fieldName === 'assigneeId') return isTh ? 'ยังไม่ระบุผู้รับผิดชอบ' : 'Unassigned';
    if (fieldName === 'parentId') return isTh ? 'ไม่มีงานแม่' : 'None';
    return isTh ? 'ไม่มีค่า (เริ่มต้น)' : 'None';
  }

  if (fieldName === 'state') {
    const map: Record<string, { th: string; en: string }> = {
      NEW: { th: 'ใหม่ (NEW)', en: 'New' },
      ACTIVE: { th: 'กำลังทำ (ACTIVE)', en: 'Active' },
      RESOLVED: { th: 'รอตรวจสอบ (RESOLVED)', en: 'Resolved' },
      CLOSED: { th: 'เสร็จสิ้น (CLOSED)', en: 'Closed' },
    };
    const found = map[effective];
    return found ? (isTh ? found.th : found.en) : effective;
  }

  if (fieldName === 'priority') {
    const map: Record<string, { th: string; en: string }> = {
      '1': { th: 'P1 — สูงสุด', en: 'P1 — Critical' },
      '2': { th: 'P2 — สูง', en: 'P2 — High' },
      '3': { th: 'P3 — ปกติ', en: 'P3 — Normal' },
      '4': { th: 'P4 — ต่ำ', en: 'P4 — Low' },
    };
    const found = map[effective];
    return found ? (isTh ? found.th : found.en) : `P${effective}`;
  }

  if (
    fieldName === 'originalEstimate' ||
    fieldName === 'completedWork' ||
    fieldName === 'remainingWork'
  ) {
    return isTh ? `${effective} ชม.` : `${effective}h`;
  }

  if (fieldName === 'storyPoints') {
    return `${effective} pts`;
  }

  return effective;
}

interface Props {
  item: WorkItemViewDTO;
  members: BoardMemberDTO[];
  sprints?: SprintOptionDTO[];
  onClose: () => void;
  onUpdated: (item: WorkItemViewDTO) => void;
  onDeleted: (itemId: string) => void;
  onSprintMoved?: () => void;
}

const TYPE_BADGE: Record<string, string> = {
  EPIC: 'bg-cerulean-700 text-white dark:bg-cerulean-600 dark:text-white',
  FEATURE: 'bg-cerulean-100 text-cerulean-800 dark:bg-cerulean-950 dark:text-cerulean-300',
  STORY: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  TASK: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300',
  BUG: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
};

export function WorkItemDetailDrawer({
  item,
  members,
  sprints: propSprints,
  onClose,
  onUpdated,
  onDeleted,
  onSprintMoved,
}: Props) {
  const { t, i18n } = useTranslation();
  const isTh = i18n.language === 'th';
  const [activeTab, setActiveTab] = useState<'details' | 'discussion' | 'history'>('details');

  const [fetchedSprints, setFetchedSprints] = useState<SprintOptionDTO[]>([]);
  const projectSprints = propSprints ?? fetchedSprints;

  const [title, setTitle] = useState(item.title);
  const [state, setState] = useState(item.state);
  const [priority, setPriority] = useState(item.priority);
  const [assigneeId, setAssigneeId] = useState(item.assigneeId ?? '');
  const [iterationId, setIterationId] = useState(item.iterationId ?? '');
  const [storyPoints, setStoryPoints] = useState(String(item.storyPoints));
  const [originalEstimate, setOriginalEstimate] = useState(String(item.originalEstimate));
  const [completedWork, setCompletedWork] = useState(String(item.completedWork));
  const [remainingWork, setRemainingWork] = useState(String(item.remainingWork));
  const [plannedStartDate, setPlannedStartDate] = useState(item.plannedStartDate ?? '');
  const [dueDate, setDueDate] = useState(item.dueDate ?? '');
  const [description, setDescription] = useState(item.description);

  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [postingComment, setPostingComment] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [comments, setComments] = useState<CommentDTO[]>([]);
  const [newComment, setNewComment] = useState('');
  const [history, setHistory] = useState<HistoryDTO[]>([]);

  useEffect(() => {
    setTitle(item.title);
    setState(item.state);
    setPriority(item.priority);
    setAssigneeId(item.assigneeId ?? '');
    setIterationId(item.iterationId ?? '');
    setStoryPoints(String(item.storyPoints));
    setOriginalEstimate(String(item.originalEstimate));
    setCompletedWork(String(item.completedWork));
    setRemainingWork(String(item.remainingWork));
    setPlannedStartDate(item.plannedStartDate ?? '');
    setDueDate(item.dueDate ?? '');
    setDescription(item.description);
    setConfirmDelete(false);
  }, [item]);

  // Close popup cleanly on Escape key
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (propSprints) return;
    let cancelled = false;
    void apiRequest<{ sprints: SprintOptionDTO[] }>(`/api/v1/projects/${item.projectId}/sprints`)
      .then((res) => {
        if (!cancelled) setFetchedSprints(res.sprints);
      })
      .catch(() => {
        if (!cancelled) setFetchedSprints([]);
      });
    return () => {
      cancelled = true;
    };
  }, [item.projectId, propSprints]);

  useEffect(() => {
    if (activeTab === 'discussion') {
      void apiRequest<{ comments: CommentDTO[] }>(`/api/v1/work-items/${item.id}/comments`)
        .then((res) => setComments(res.comments))
        .catch(() => undefined);
    } else if (activeTab === 'history') {
      void apiRequest<{ history: HistoryDTO[] }>(`/api/v1/work-items/${item.id}/history`)
        .then((res) => setHistory(res.history))
        .catch(() => undefined);
    }
  }, [activeTab, item.id]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setJustSaved(false);
    setError(null);
    const nextIterationId = iterationId || null;
    const isStoryContainer =
      item.type === 'STORY' || (item.type === 'BUG' && item.bugLevel === 'STORY_LEVEL');
    const sprintChanged = nextIterationId !== (item.iterationId ?? null);

    try {
      const res = await apiRequest<{ item: WorkItemViewDTO }>(`/api/v1/work-items/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title,
          state,
          priority: Number(priority),
          assigneeId: assigneeId || null,
          iterationId: nextIterationId,
          storyPoints: Number(storyPoints) || 0,
          originalEstimate: Number(originalEstimate) || 0,
          completedWork: Number(completedWork) || 0,
          remainingWork: Number(remainingWork) || 0,
          plannedStartDate: plannedStartDate || null,
          dueDate: dueDate || null,
          description,
          version: item.version,
        }),
      });

      if (isStoryContainer && sprintChanged) {
        await apiRequest(`/api/v1/work-items/${item.id}/move-sprint`, {
          method: 'POST',
          body: JSON.stringify({ iterationId: nextIterationId }),
        });
        onSprintMoved?.();
        toast.success(
          isTh ? 'บันทึกเรียบร้อยแล้ว' : 'Saved successfully',
          isTh
            ? 'อัปเดตข้อมูลและย้าย Story พร้อม Task ลูกไปยัง Sprint ใหม่แล้ว'
            : 'Updated item and moved Story with child tasks to the selected sprint.',
        );
      } else {
        toast.success(
          isTh ? 'บันทึกข้อมูลเรียบร้อยแล้ว' : 'Saved successfully',
          res.item.title,
        );
      }

      onUpdated(res.item);
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 1800);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Save failed.';
      setError(msg);
      toast.error(isTh ? 'บันทึกไม่สำเร็จ' : 'Save failed', msg);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setError(null);
    setDeleting(true);
    try {
      await apiRequest(`/api/v1/work-items/${item.id}`, { method: 'DELETE' });
      toast.success(isTh ? 'ลบรายการงานเรียบร้อยแล้ว' : 'Work item deleted', item.title);
      onDeleted(item.id);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Delete failed.';
      setError(msg);
      toast.error(isTh ? 'ลบรายการไม่สำเร็จ' : 'Delete failed', msg);
    } finally {
      setDeleting(false);
    }
  }

  async function handleAddComment(e: FormEvent) {
    e.preventDefault();
    if (!newComment.trim()) return;
    setError(null);
    setPostingComment(true);
    try {
      const res = await apiRequest<{ comment: CommentDTO }>(
        `/api/v1/work-items/${item.id}/comments`,
        {
          method: 'POST',
          body: JSON.stringify({ body: newComment }),
        },
      );
      setComments((prev) => [...prev, res.comment]);
      setNewComment('');
      toast.success(isTh ? 'ส่งความคิดเห็นเรียบร้อยแล้ว' : 'Comment posted');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to post comment.';
      setError(msg);
      toast.error(isTh ? 'ส่งความคิดเห็นไม่สำเร็จ' : 'Failed to post comment', msg);
    } finally {
      setPostingComment(false);
    }
  }

  const badgeStyle =
    TYPE_BADGE[item.type] ?? 'bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200';

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="wi-detail-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-[2px] sm:p-6"
    >
      <div className="animate-modal-pop flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-zinc-200 px-6 py-4 dark:border-zinc-800">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className={`shrink-0 rounded-md px-2.5 py-0.5 text-xs font-bold ${badgeStyle}`}>
              {item.type}
              {item.bugLevel ? ` (${item.bugLevel})` : ''}
            </span>
            <span className="shrink-0 rounded bg-zinc-100 px-2 py-0.5 font-mono text-xs text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
              v{item.version}
            </span>
            <span className="truncate text-sm font-semibold text-zinc-500 dark:text-zinc-400">
              {item.title}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {confirmDelete ? (
              <div className="flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 dark:border-rose-900 dark:bg-rose-950/50">
                <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {isTh ? 'ยืนยันลบ?' : 'Delete?'}
                </span>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleDelete()}
                  className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {deleting && <Loader2 className="h-3 w-3 animate-spin" />}
                  {isTh ? 'ลบเลย' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-md px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-white dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  {t('app.cancel')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="rounded-lg p-2 text-zinc-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                title={t('app.delete')}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="rounded-lg p-2 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex shrink-0 border-b border-zinc-200 bg-zinc-50/70 px-6 text-xs font-semibold dark:border-zinc-800 dark:bg-zinc-900/60">
          <button
            type="button"
            onClick={() => setActiveTab('details')}
            className={`border-b-2 px-3.5 py-3 transition ${
              activeTab === 'details'
                ? 'border-cerulean-600 text-cerulean-700 dark:border-cerulean-400 dark:text-cerulean-300'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            {t('workItem.detailsTab')}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('discussion')}
            className={`flex items-center gap-1.5 border-b-2 px-3.5 py-3 transition ${
              activeTab === 'discussion'
                ? 'border-cerulean-600 text-cerulean-700 dark:border-cerulean-400 dark:text-cerulean-300'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            {t('workItem.discussionTab')}
          </button>
          <button
            data-testid="wi-history-tab"
            type="button"
            onClick={() => setActiveTab('history')}
            className={`flex items-center gap-1.5 border-b-2 px-3.5 py-3 transition ${
              activeTab === 'history'
                ? 'border-cerulean-600 text-cerulean-700 dark:border-cerulean-400 dark:text-cerulean-300'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            {t('workItem.historyTab')}
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {error && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          )}

          {activeTab === 'details' && (
            <form id="wi-detail-form" onSubmit={(e) => void handleSave(e)} className="space-y-4">
              {/* Contextual Type Guide Banner */}
              <div
                className={`rounded-xl border px-3.5 py-2.5 text-xs ${WORK_ITEM_GUIDES[item.type].boxClass}`}
              >
                <div className="font-bold">
                  {isTh
                    ? WORK_ITEM_GUIDES[item.type].levelLabelTh
                    : WORK_ITEM_GUIDES[item.type].levelLabelEn}
                </div>
                <p className="mt-0.5 opacity-90">
                  {item.type === 'BUG' && item.bugLevel
                    ? isTh
                      ? BUG_LEVEL_GUIDES[item.bugLevel].descTh
                      : BUG_LEVEL_GUIDES[item.bugLevel].descEn
                    : isTh
                      ? WORK_ITEM_GUIDES[item.type].whatTh
                      : WORK_ITEM_GUIDES[item.type].whatEn}
                </p>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                  {t('workItem.title')}
                </label>
                <input
                  data-testid="wi-title-input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm font-medium text-zinc-950 transition focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                />
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                    {t('workItem.state')}
                  </label>
                  <select
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium dark:border-zinc-700 dark:bg-zinc-950"
                  >
                    <option value="NEW">{isTh ? 'NEW — รอเริ่มทำ' : 'NEW'}</option>
                    <option value="ACTIVE">{isTh ? 'ACTIVE — กำลังดำเนินการ' : 'ACTIVE'}</option>
                    <option value="RESOLVED">{isTh ? 'RESOLVED — ทำเสร็จ/รอตรวจสอบ' : 'RESOLVED'}</option>
                    <option value="CLOSED">{isTh ? 'CLOSED — ปิดงานแล้ว' : 'CLOSED'}</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                    {t('workItem.assignee')}
                  </label>
                  <select
                    value={assigneeId}
                    onChange={(e) => setAssigneeId(e.target.value)}
                    className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium dark:border-zinc-700 dark:bg-zinc-950"
                  >
                    <option value="">— Unassigned —</option>
                    {members.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.displayName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {(item.type === 'STORY' || item.type === 'TASK' || item.type === 'BUG') && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                    {isTh ? 'Sprint (Iteration ของโปรเจกต์นี้)' : 'Sprint (Project Iteration)'}
                  </label>
                  <select
                    data-testid="wi-sprint-select"
                    value={iterationId}
                    onChange={(e) => setIterationId(e.target.value)}
                    className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium dark:border-zinc-700 dark:bg-zinc-950"
                  >
                    <option value="">
                      {isTh ? '— Backlog (ยังไม่กำหนด Sprint) —' : '— Backlog (No Sprint) —'}
                    </option>
                    {projectSprints.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.startDate} → {s.endDate}) [{s.status}]
                      </option>
                    ))}
                  </select>
                  {(item.type === 'STORY' ||
                    (item.type === 'BUG' && item.bugLevel === 'STORY_LEVEL')) && (
                    <p className="mt-1 text-xs text-zinc-400">
                      {isTh
                        ? 'หากเปลี่ยน Sprint ของ Story นี้ Task ย่อยทั้งหมดใต้ Story จะย้ายตามอัตโนมัติ'
                        : 'Changing the Sprint of this Story will automatically move all child Tasks with it.'}
                    </p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                    {t('workItem.priority')}
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(Number(e.target.value))}
                    className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium dark:border-zinc-700 dark:bg-zinc-950"
                  >
                    <option value={1}>P1 — Critical</option>
                    <option value={2}>P2 — High</option>
                    <option value={3}>P3 — Normal</option>
                    <option value={4}>P4 — Low</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                    Story Points
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={storyPoints}
                    onChange={(e) => setStoryPoints(e.target.value)}
                    className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </div>
              </div>

              {/* Effort tracking (hours) */}
              <div className="space-y-1.5">
                <div className="grid grid-cols-3 gap-3.5">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                      {t('workItem.originalEstimate')}
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={originalEstimate}
                      onChange={(e) => setOriginalEstimate(e.target.value)}
                      className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                      {t('workItem.completedWork')}
                    </label>
                    <input
                      data-testid="wi-completed-input"
                      type="number"
                      step="0.5"
                      min="0"
                      value={completedWork}
                      onChange={(e) => setCompletedWork(e.target.value)}
                      className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                      {t('workItem.remainingWork')}
                    </label>
                    <input
                      data-testid="wi-remaining-input"
                      type="number"
                      step="0.5"
                      min="0"
                      value={remainingWork}
                      onChange={(e) => setRemainingWork(e.target.value)}
                      className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </div>
                </div>
                <p className="text-xs text-zinc-400">
                  {isTh
                    ? 'อัปเดตชั่วโมง "ทำไปแล้ว" และลด "คงเหลือ" ทุกวันเพื่อให้กราฟ Burndown และ Capacity แม่นยำ (เมื่อปิดงาน CLOSED ระบบจะปรับคงเหลือเป็น 0 อัตโนมัติ)'
                    : 'Update Completed & Remaining hours daily for accurate Sprint Burndown and Team Capacity.'}
                </p>
              </div>

              {/* Planned dates (used for Cross-Project Overlap Timeline) */}
              <div className="space-y-1.5">
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                      {t('workItem.plannedStart')}
                    </label>
                    <input
                      type="date"
                      value={plannedStartDate}
                      onChange={(e) => setPlannedStartDate(e.target.value)}
                      className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                      {t('workItem.dueDate')}
                    </label>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </div>
                </div>
                <p className="text-xs text-zinc-400">
                  {isTh
                    ? 'ใช้คำนวณแจ้งเตือนวันที่มีงานชนกันข้ามโปรเจกต์ในหน้า "งานของฉัน (My Work)"'
                    : 'Used to detect cross-project workload collisions in My Work Overlap Timeline.'}
                </p>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                  {t('projects.description')}
                </label>
                <textarea
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-950 transition focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                />
              </div>
            </form>
          )}

          {activeTab === 'discussion' && (
            <div className="space-y-4">
              <form onSubmit={(e) => void handleAddComment(e)} className="space-y-2.5">
                <textarea
                  data-testid="wi-comment-input"
                  rows={3}
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  placeholder={t('workItem.commentPlaceholder')}
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                />
                <div className="flex justify-end">
                  <button
                    data-testid="wi-comment-submit"
                    type="submit"
                    disabled={postingComment || !newComment.trim()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-cerulean-600 px-4 text-xs font-semibold text-white transition hover:bg-cerulean-700 disabled:opacity-50 dark:bg-cerulean-600 dark:hover:bg-cerulean-500"
                  >
                    {postingComment ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    {t('workItem.postComment')}
                  </button>
                </div>
              </form>

              <div className="space-y-2.5">
                {comments.length === 0 ? (
                  <p className="py-6 text-center text-xs text-zinc-400">
                    {t('workItem.noComments')}
                  </p>
                ) : (
                  comments.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 text-xs dark:border-zinc-800 dark:bg-zinc-800/50"
                    >
                      <div className="mb-1.5 flex items-center justify-between text-xs text-zinc-500">
                        <span className="font-bold text-zinc-900 dark:text-zinc-100">
                          {c.authorName}
                        </span>
                        <span>{new Date(c.createdAt).toLocaleString()}</span>
                      </div>
                      <p className="whitespace-pre-wrap text-zinc-700 dark:text-zinc-300">
                        {c.bodySanitized}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'history' && (
            <div className="space-y-2.5">
              {history.length === 0 ? (
                <p className="py-6 text-center text-xs text-zinc-400">{t('workItem.noHistory')}</p>
              ) : (
                history.map((h) => {
                  const fieldMeta = HISTORY_FIELD_LABELS[h.fieldName];
                  const fieldLabel = fieldMeta
                    ? isTh
                      ? fieldMeta.th
                      : fieldMeta.en
                    : h.fieldName;
                  const oldText = formatHistoryValue(h.fieldName, h.oldDisplay, h.oldValue, isTh);
                  const newText = formatHistoryValue(h.fieldName, h.newDisplay, h.newValue, isTh);
                  const isInitialCreation = h.oldValue === null || h.oldValue === undefined;

                  return (
                    <div
                      key={h.id}
                      className="rounded-xl border border-zinc-200 bg-zinc-50/50 p-3.5 text-xs dark:border-zinc-800 dark:bg-zinc-800/30"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-zinc-950 dark:text-zinc-100">
                            {h.actorName}
                          </span>
                          <span className="rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-xs font-semibold text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                            {isInitialCreation && h.fieldName === 'state'
                              ? isTh
                                ? 'สร้างรายการงาน'
                                : 'Created Work Item'
                              : fieldLabel}
                          </span>
                        </div>
                        <span className="text-xs text-zinc-400">
                          {new Date(h.createdAt).toLocaleString()}
                        </span>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                        {isInitialCreation && h.fieldName === 'state' ? (
                          <span className="rounded-md bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                            {isTh ? `ตั้งสถานะเริ่มต้น: ${newText}` : `Initial state: ${newText}`}
                          </span>
                        ) : (
                          <>
                            <span className="rounded-md border border-zinc-200 bg-white px-2.5 py-1 font-medium text-zinc-500 line-through decoration-zinc-300 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400">
                              {oldText}
                            </span>
                            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                            <span className="rounded-md border border-cerulean-700 bg-cerulean-600 px-2.5 py-1 font-semibold text-white dark:border-cerulean-500 dark:bg-cerulean-600 dark:text-white">
                              {newText}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Sticky Footer Bar (when in Details tab) */}
        {activeTab === 'details' && (
          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-zinc-200 bg-zinc-50/80 px-6 py-3.5 dark:border-zinc-800 dark:bg-zinc-900/80">
            <div className="text-xs text-zinc-400">
              {justSaved ? (
                <span className="animate-save-flash inline-flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                  <Check className="h-4 w-4" />
                  {isTh ? 'บันทึกข้อมูลเรียบร้อยแล้ว' : 'Saved successfully'}
                </span>
              ) : (
                <span>{isTh ? 'กด Esc หรือคลิกพื้นหลังเพื่อปิด' : 'Press Esc to close'}</span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-10 rounded-xl border border-zinc-200 bg-white px-4 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                {t('app.cancel')}
              </button>
              <button
                data-testid="wi-save-button"
                type="submit"
                form="wi-detail-form"
                disabled={saving}
                className={`inline-flex h-10 min-w-[120px] items-center justify-center gap-1.5 rounded-xl px-5 text-xs font-semibold shadow-2xs transition disabled:opacity-60 ${
                  justSaved
                    ? 'animate-save-flash bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-cerulean-600 text-white hover:bg-cerulean-700 dark:bg-cerulean-600 dark:hover:bg-cerulean-500'
                }`}
              >
                {saving ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {isTh ? 'กำลังบันทึก...' : 'Saving...'}
                  </>
                ) : justSaved ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    {isTh ? 'บันทึกแล้ว' : 'Saved'}
                  </>
                ) : (
                  t('app.save')
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
