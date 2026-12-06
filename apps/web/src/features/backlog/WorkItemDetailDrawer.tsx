import { History, MessageSquare, Trash2, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { apiRequest } from '../../lib/api-client.js';
import type {
  BoardMemberDTO,
  SprintOptionDTO,
  WorkItemViewDTO,
} from '../../stores/board.store.js';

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
  createdAt: string;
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

export function WorkItemDetailDrawer({
  item,
  members,
  sprints: propSprints,
  onClose,
  onUpdated,
  onDeleted,
  onSprintMoved,
}: Props) {
  const { t } = useTranslation();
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
  }, [item]);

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
      }

      onUpdated(res.item);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setError(null);
    try {
      await apiRequest(`/api/v1/work-items/${item.id}`, { method: 'DELETE' });
      onDeleted(item.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  }

  async function handleAddComment(e: FormEvent) {
    e.preventDefault();
    if (!newComment.trim()) return;
    setError(null);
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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post comment.');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="rounded bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
              {item.type}
              {item.bugLevel ? ` (${item.bugLevel})` : ''}
            </span>
            <span className="font-mono text-xs text-slate-400">v{item.version}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
              title={t('app.delete')}
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-200 px-5 text-xs font-medium dark:border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab('details')}
            className={`border-b-2 px-3 py-2.5 ${
              activeTab === 'details'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500'
            }`}
          >
            {t('workItem.detailsTab')}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('discussion')}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2.5 ${
              activeTab === 'discussion'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            {t('workItem.discussionTab')}
          </button>
          <button
            data-testid="wi-history-tab"
            type="button"
            onClick={() => setActiveTab('history')}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2.5 ${
              activeTab === 'history'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            {t('workItem.historyTab')}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}

          {activeTab === 'details' && (
            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t('workItem.title')}
                </label>
                <input
                  data-testid="wi-title-input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {t('workItem.state')}
                  </label>
                  <select
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="NEW">NEW</option>
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="RESOLVED">RESOLVED</option>
                    <option value="CLOSED">CLOSED</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {t('workItem.assignee')}
                  </label>
                  <select
                    value={assigneeId}
                    onChange={(e) => setAssigneeId(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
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
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Sprint (Iteration ของโปรเจกต์นี้)
                  </label>
                  <select
                    data-testid="wi-sprint-select"
                    value={iterationId}
                    onChange={(e) => setIterationId(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">— Backlog (ยังไม่กำหนด Sprint) —</option>
                    {projectSprints.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.startDate} → {s.endDate}) [{s.status}]
                      </option>
                    ))}
                  </select>
                  {(item.type === 'STORY' ||
                    (item.type === 'BUG' && item.bugLevel === 'STORY_LEVEL')) && (
                    <p className="mt-1 text-[11px] text-slate-400">
                      หากเปลี่ยน Sprint ของ Story นี้ Task ย่อยทั้งหมดใต้ Story จะย้ายตามอัตโนมัติ
                    </p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {t('workItem.priority')}
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value={1}>P1 — Critical</option>
                    <option value={2}>P2 — High</option>
                    <option value={3}>P3 — Normal</option>
                    <option value={4}>P4 — Low</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Story Points
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={storyPoints}
                    onChange={(e) => setStoryPoints(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              {/* Effort tracking (hours) */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {t('workItem.originalEstimate')}
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={originalEstimate}
                    onChange={(e) => setOriginalEstimate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {t('workItem.completedWork')}
                  </label>
                  <input
                    data-testid="wi-completed-input"
                    type="number"
                    step="0.5"
                    min="0"
                    value={completedWork}
                    onChange={(e) => setCompletedWork(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {t('workItem.remainingWork')}
                  </label>
                  <input
                    data-testid="wi-remaining-input"
                    type="number"
                    step="0.5"
                    min="0"
                    value={remainingWork}
                    onChange={(e) => setRemainingWork(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              {/* Planned dates (used for Cross-Project Overlap Timeline) */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {t('workItem.plannedStart')}
                  </label>
                  <input
                    type="date"
                    value={plannedStartDate}
                    onChange={(e) => setPlannedStartDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {t('workItem.dueDate')}
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t('projects.description')}
                </label>
                <textarea
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium dark:border-slate-700"
                >
                  {t('app.cancel')}
                </button>
                <button
                  data-testid="wi-save-button"
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {saving ? '...' : t('app.save')}
                </button>
              </div>
            </form>
          )}

          {activeTab === 'discussion' && (
            <div className="space-y-4">
              <form onSubmit={(e) => void handleAddComment(e)} className="space-y-2">
                <textarea
                  data-testid="wi-comment-input"
                  rows={3}
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  placeholder={t('workItem.commentPlaceholder')}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <div className="flex justify-end">
                  <button
                    data-testid="wi-comment-submit"
                    type="submit"
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    {t('workItem.postComment')}
                  </button>
                </div>
              </form>

              <div className="space-y-2.5">
                {comments.length === 0 ? (
                  <p className="text-xs text-slate-400">{t('workItem.noComments')}</p>
                ) : (
                  comments.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/50"
                    >
                      <div className="mb-1 flex items-center justify-between text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          {c.authorName}
                        </span>
                        <span>{new Date(c.createdAt).toLocaleString()}</span>
                      </div>
                      <p className="whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                        {c.bodySanitized}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'history' && (
            <div className="space-y-2">
              {history.length === 0 ? (
                <p className="text-xs text-slate-400">{t('workItem.noHistory')}</p>
              ) : (
                history.map((h) => (
                  <div
                    key={h.id}
                    className="rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {h.actorName} • <span className="font-mono">{h.fieldName}</span>
                      </span>
                      <span>{new Date(h.createdAt).toLocaleString()}</span>
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      {JSON.stringify(h.oldValue)} → {JSON.stringify(h.newValue)}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
