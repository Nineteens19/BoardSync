import { GitBranchPlus, Plus } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { apiRequest } from '../../lib/api-client.js';
import { useAuthStore } from '../../stores/auth.store.js';
import type { BoardMemberDTO, WorkItemViewDTO } from '../../stores/board.store.js';
import { useProjectStore } from '../../stores/project.store.js';
import { WorkItemDetailDrawer } from './WorkItemDetailDrawer.js';

interface TreeNode {
  item: WorkItemViewDTO;
  children: TreeNode[];
}

export function BacklogTreePage() {
  const { t } = useTranslation();
  const { projectId } = useParams<{ projectId: string }>();
  const { user } = useAuthStore();
  const { setActiveProject } = useProjectStore();

  const [items, setItems] = useState<WorkItemViewDTO[]>([]);
  const [members, setMembers] = useState<BoardMemberDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<WorkItemViewDTO | null>(null);

  // Create modal / quick split task state
  const [showCreate, setShowCreate] = useState(false);
  const [createType, setCreateType] = useState<WorkItemViewDTO['type']>('STORY');
  const [bugLevel, setBugLevel] = useState<'TASK_LEVEL' | 'STORY_LEVEL'>('TASK_LEVEL');
  const [parentId, setParentId] = useState<string>('');
  const [title, setTitle] = useState('');
  const [originalEstimate, setOriginalEstimate] = useState('4');
  const [storyPoints, setStoryPoints] = useState('3');

  async function loadBacklog() {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const [wiRes, boardRes] = await Promise.all([
        apiRequest<{ items: WorkItemViewDTO[] }>(`/api/v1/projects/${projectId}/work-items`),
        apiRequest<{ members: BoardMemberDTO[] }>(`/api/v1/projects/${projectId}/board`),
      ]);
      setItems(wiRes.items);
      setMembers(boardRes.members);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load backlog.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!projectId) return;
    setActiveProject(projectId);
    void loadBacklog();
  }, [projectId, setActiveProject]);

  const tree = useMemo<TreeNode[]>(() => {
    const byId = new Map<string, TreeNode>();
    for (const item of items) {
      byId.set(item.id, { item, children: [] });
    }
    const roots: TreeNode[] = [];
    for (const node of byId.values()) {
      if (node.item.parentId && byId.has(node.item.parentId)) {
        byId.get(node.item.parentId)!.children.push(node);
      } else {
        roots.push(node);
      }
    }
    return roots;
  }, [items]);

  const storyParents = useMemo(
    () =>
      items.filter(
        (i) => i.type === 'STORY' || (i.type === 'BUG' && i.bugLevel === 'STORY_LEVEL'),
      ),
    [items],
  );
  const featureParents = useMemo(() => items.filter((i) => i.type === 'FEATURE'), [items]);
  const epicParents = useMemo(() => items.filter((i) => i.type === 'EPIC'), [items]);

  function openSplitTaskUnderStory(storyId: string) {
    setCreateType('TASK');
    setParentId(storyId);
    setTitle('');
    setOriginalEstimate('4');
    setShowCreate(true);
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!projectId || !title.trim()) return;
    setError(null);
    try {
      const res = await apiRequest<{ item: WorkItemViewDTO }>(
        `/api/v1/projects/${projectId}/work-items`,
        {
          method: 'POST',
          body: JSON.stringify({
            type: createType,
            bugLevel: createType === 'BUG' ? bugLevel : undefined,
            parentId: parentId || null,
            assigneeId: createType === 'TASK' ? (user?.id ?? null) : null,
            title: title.trim(),
            originalEstimate: createType === 'TASK' || createType === 'BUG' ? Number(originalEstimate) || 0 : 0,
            storyPoints: createType === 'STORY' ? Number(storyPoints) || 0 : 0,
          }),
        },
      );
      setItems((prev) => [...prev, res.item]);
      setShowCreate(false);
      setTitle('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create work item.');
    }
  }

  function renderNode(node: TreeNode, depth: number) {
    const { item } = node;
    const canSplitTask =
      item.type === 'STORY' || (item.type === 'BUG' && item.bugLevel === 'STORY_LEVEL');

    return (
      <div key={item.id}>
        <div
          data-testid="backlog-tree-row"
          style={{ paddingLeft: `${depth * 24 + 12}px` }}
          className="flex items-center justify-between border-b border-slate-100 py-2.5 pr-4 text-xs hover:bg-slate-50 dark:border-slate-800/80 dark:hover:bg-slate-800/40"
        >
          <div
            onClick={() => setSelectedItem(item)}
            className="flex flex-1 cursor-pointer items-center gap-2.5"
          >
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {item.type}
              {item.type === 'BUG' && item.bugLevel === 'STORY_LEVEL' ? ' (S)' : ''}
            </span>
            <span className="font-medium text-slate-900 dark:text-slate-100">{item.title}</span>
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
              {item.state}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {item.type === 'STORY' && (
              <span className="font-mono text-[11px] text-slate-500">{item.storyPoints} pts</span>
            )}
            {(item.type === 'TASK' || item.type === 'BUG') && (
              <span className="font-mono text-[11px] text-slate-500">
                Rem: {item.remainingWork}h / Est: {item.originalEstimate}h
              </span>
            )}
            {canSplitTask && (
              <button
                data-testid="backlog-split-task-button"
                type="button"
                onClick={() => openSplitTaskUnderStory(item.id)}
                className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-300"
              >
                <GitBranchPlus className="h-3 w-3" />
                {t('backlog.splitTask')}
              </button>
            )}
          </div>
        </div>

        {node.children.map((child) => renderNode(child, depth + 1))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold">{t('backlog.title')}</h1>
          <p className="text-xs text-slate-500">{t('backlog.subtitle')}</p>
        </div>
        <button
          data-testid="backlog-create-item-button"
          type="button"
          onClick={() => {
            setCreateType('STORY');
            setParentId('');
            setTitle('');
            setShowCreate(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          {t('backlog.createItem')}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">{t('app.loading')}</div>
        ) : tree.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">{t('backlog.empty')}</div>
        ) : (
          tree.map((node) => renderNode(node, 0))
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="w-full max-w-md space-y-3.5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-sm font-bold">{t('backlog.createItem')}</h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Type</label>
                <select
                  value={createType}
                  onChange={(e) => {
                    setCreateType(e.target.value as WorkItemViewDTO['type']);
                    setParentId('');
                  }}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="EPIC">EPIC</option>
                  <option value="FEATURE">FEATURE</option>
                  <option value="STORY">STORY</option>
                  <option value="TASK">TASK</option>
                  <option value="BUG">BUG</option>
                </select>
              </div>

              {createType === 'BUG' && (
                <div>
                  <label className="mb-1 block text-xs font-medium">Bug Mode</label>
                  <select
                    value={bugLevel}
                    onChange={(e) => setBugLevel(e.target.value as 'TASK_LEVEL' | 'STORY_LEVEL')}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="TASK_LEVEL">TASK_LEVEL</option>
                    <option value="STORY_LEVEL">STORY_LEVEL</option>
                  </select>
                </div>
              )}
            </div>

            {createType !== 'EPIC' && (
              <div>
                <label className="mb-1 block text-xs font-medium">
                  Parent {createType === 'TASK' ? '(Required — Must-Link)' : '(Optional)'}
                </label>
                <select
                  value={parentId}
                  onChange={(e) => setParentId(e.target.value)}
                  required={createType === 'TASK'}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="">— None —</option>
                  {(createType === 'FEATURE'
                    ? epicParents
                    : createType === 'STORY' || (createType === 'BUG' && bugLevel === 'STORY_LEVEL')
                      ? featureParents
                      : storyParents
                  ).map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.type}] {p.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium">{t('workItem.title')}</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            {(createType === 'TASK' || createType === 'BUG') && (
              <div>
                <label className="mb-1 block text-xs font-medium">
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
            )}

            {createType === 'STORY' && (
              <div>
                <label className="mb-1 block text-xs font-medium">Story Points</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={storyPoints}
                  onChange={(e) => setStoryPoints(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            )}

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
                className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                {t('app.create')}
              </button>
            </div>
          </form>
        </div>
      )}

      {selectedItem && (
        <WorkItemDetailDrawer
          item={selectedItem}
          members={members}
          onClose={() => setSelectedItem(null)}
          onUpdated={(updated) => {
            setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
            setSelectedItem(updated);
          }}
          onDeleted={(id) => {
            setItems((prev) => prev.filter((i) => i.id !== id));
            setSelectedItem(null);
          }}
        />
      )}
    </div>
  );
}
