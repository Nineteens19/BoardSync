import { Calendar, GitBranchPlus, HelpCircle, Info, Plus } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { BlurFade, ShimmerButton } from '../../components/magicui/index.js';
import { apiRequest } from '../../lib/api-client.js';
import { BUG_LEVEL_GUIDES, WORK_ITEM_GUIDES } from '../../lib/work-item-guide.js';
import { useAuthStore } from '../../stores/auth.store.js';
import type {
  BoardMemberDTO,
  SprintOptionDTO,
  WorkItemViewDTO,
} from '../../stores/board.store.js';
import { useProjectStore } from '../../stores/project.store.js';
import { toast } from '../../stores/toast.store.js';
import { WorkItemDetailDrawer } from './WorkItemDetailDrawer.js';

interface TreeNode {
  item: WorkItemViewDTO;
  children: TreeNode[];
}

const TYPE_CHIP_STYLES: Record<string, string> = {
  EPIC: 'bg-cerulean-700 text-white dark:bg-cerulean-600 dark:text-white',
  FEATURE: 'bg-cerulean-100 text-cerulean-800 dark:bg-cerulean-950 dark:text-cerulean-300',
  STORY: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  TASK: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300',
  BUG: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
};

export function BacklogTreePage() {
  const { t, i18n } = useTranslation();
  const isTh = i18n.language === 'th';
  const { projectId } = useParams<{ projectId: string }>();
  const { user } = useAuthStore();
  const { projects, setActiveProject } = useProjectStore();
  const activeProject = projects.find((p) => p.id === projectId);
  const [showTypeGuide, setShowTypeGuide] = useState(false);

  const [items, setItems] = useState<WorkItemViewDTO[]>([]);
  const [members, setMembers] = useState<BoardMemberDTO[]>([]);
  const [sprints, setSprints] = useState<SprintOptionDTO[]>([]);
  const [sprintFilter, setSprintFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<WorkItemViewDTO | null>(null);

  // Inline Quick Split Task state (Figma Screen 04: zero modal friction!)
  const [inlineSplitStoryId, setInlineSplitStoryId] = useState<string | null>(null);
  const [inlineTaskTitle, setInlineTaskTitle] = useState('');
  const [inlineTaskEst, setInlineTaskEst] = useState('4');

  // Create modal state for EPIC / FEATURE / STORY / BUG
  const [showCreate, setShowCreate] = useState(false);
  const [createType, setCreateType] = useState<WorkItemViewDTO['type']>('STORY');
  const [bugLevel, setBugLevel] = useState<'TASK_LEVEL' | 'STORY_LEVEL'>('TASK_LEVEL');
  const [parentId, setParentId] = useState<string>('');
  const [createIterationId, setCreateIterationId] = useState<string>('');
  const [title, setTitle] = useState('');
  const [originalEstimate, setOriginalEstimate] = useState('4');
  const [storyPoints, setStoryPoints] = useState('3');

  async function loadBacklog(targetProjectId = projectId) {
    if (!targetProjectId) return;
    setLoading(true);
    setError(null);
    try {
      const [wiRes, boardRes, sprintsRes] = await Promise.all([
        apiRequest<{ items: WorkItemViewDTO[] }>(`/api/v1/projects/${targetProjectId}/work-items`),
        apiRequest<{ members: BoardMemberDTO[] }>(`/api/v1/projects/${targetProjectId}/board`),
        apiRequest<{ sprints: SprintOptionDTO[] }>(`/api/v1/projects/${targetProjectId}/sprints`),
      ]);
      setItems(wiRes.items);
      setMembers(boardRes.members);
      setSprints(sprintsRes.sprints);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load backlog.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!projectId) return;
    setActiveProject(projectId);
    // Reset project-scoped state cleanly when switching projects
    setItems([]);
    setMembers([]);
    setSprints([]);
    setSprintFilter('ALL');
    setSelectedItem(null);
    setInlineSplitStoryId(null);
    setError(null);
    void loadBacklog(projectId);
  }, [projectId, setActiveProject]);

  const sprintById = useMemo(() => {
    const map = new Map<string, SprintOptionDTO>();
    for (const s of sprints) {
      map.set(s.id, s);
    }
    return map;
  }, [sprints]);

  const visibleItems = useMemo(() => {
    if (sprintFilter === 'ALL') return items;
    const byId = new Map<string, WorkItemViewDTO>();
    for (const item of items) byId.set(item.id, item);

    const included = new Set<string>();
    for (const item of items) {
      const matches =
        sprintFilter === 'BACKLOG'
          ? (item.type === 'STORY' || item.type === 'TASK' || item.type === 'BUG') &&
            item.iterationId === null
          : item.iterationId === sprintFilter;
      if (matches) {
        let cur: WorkItemViewDTO | undefined = item;
        while (cur) {
          included.add(cur.id);
          cur = cur.parentId ? byId.get(cur.parentId) : undefined;
        }
      }
    }
    return items.filter((item) => included.has(item.id));
  }, [items, sprintFilter]);

  const tree = useMemo<TreeNode[]>(() => {
    const byId = new Map<string, TreeNode>();
    for (const item of visibleItems) {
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
  }, [visibleItems]);

  const storyParents = useMemo(
    () =>
      items.filter(
        (i) => i.type === 'STORY' || (i.type === 'BUG' && i.bugLevel === 'STORY_LEVEL'),
      ),
    [items],
  );
  const featureParents = useMemo(() => items.filter((i) => i.type === 'FEATURE'), [items]);
  const epicParents = useMemo(() => items.filter((i) => i.type === 'EPIC'), [items]);

  async function handleInlineSplitSubmit(e: FormEvent, storyId: string) {
    e.preventDefault();
    if (!projectId || !inlineTaskTitle.trim()) return;
    setError(null);
    const parentStory = items.find((i) => i.id === storyId);
    try {
      const res = await apiRequest<{ item: WorkItemViewDTO }>(
        `/api/v1/projects/${projectId}/work-items`,
        {
          method: 'POST',
          body: JSON.stringify({
            type: 'TASK',
            parentId: storyId,
            iterationId: parentStory?.iterationId ?? null,
            assigneeId: user?.id ?? null,
            title: inlineTaskTitle.trim(),
            originalEstimate: Number(inlineTaskEst) || 0,
          }),
        },
      );
      setItems((prev) => [...prev, res.item]);
      setInlineTaskTitle('');
      setInlineTaskEst('4');
      toast.success(
        isTh ? 'แตก Task ย่อยเรียบร้อยแล้ว' : 'Child task created',
        res.item.title,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to split task.';
      setError(msg);
      toast.error(isTh ? 'แตก Task ไม่สำเร็จ' : 'Failed to split task', msg);
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!projectId || !title.trim()) return;
    setError(null);
    const supportsSprint =
      createType === 'STORY' || createType === 'TASK' || createType === 'BUG';
    try {
      const res = await apiRequest<{ item: WorkItemViewDTO }>(
        `/api/v1/projects/${projectId}/work-items`,
        {
          method: 'POST',
          body: JSON.stringify({
            type: createType,
            bugLevel: createType === 'BUG' ? bugLevel : undefined,
            parentId: parentId || null,
            iterationId: supportsSprint ? createIterationId || null : null,
            assigneeId: createType === 'TASK' ? (user?.id ?? null) : null,
            title: title.trim(),
            originalEstimate:
              createType === 'TASK' || createType === 'BUG' ? Number(originalEstimate) || 0 : 0,
            storyPoints: createType === 'STORY' ? Number(storyPoints) || 0 : 0,
          }),
        },
      );
      setItems((prev) => [...prev, res.item]);
      setShowCreate(false);
      setTitle('');
      toast.success(
        isTh ? 'สร้างงานใน Backlog เรียบร้อยแล้ว' : 'Work item created',
        `[${res.item.type}] ${res.item.title}`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create work item.';
      setError(msg);
      toast.error(isTh ? 'สร้างงานไม่สำเร็จ' : 'Failed to create work item', msg);
    }
  }

  function renderNode(node: TreeNode, depth: number) {
    const { item } = node;
    const canSplitTask =
      item.type === 'STORY' || (item.type === 'BUG' && item.bugLevel === 'STORY_LEVEL');
    const isSelected = selectedItem?.id === item.id;
    const isInlineOpen = inlineSplitStoryId === item.id;

    return (
      <div key={item.id}>
        <div
          data-testid="backlog-tree-row"
          style={{ paddingLeft: `${depth * 24 + 16}px` }}
          className={`flex items-center justify-between border-b border-zinc-100 py-2.5 pr-4 text-xs transition dark:border-zinc-800/80 ${
            isSelected
              ? 'bg-zinc-100 dark:bg-zinc-800/80'
              : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
          }`}
        >
          <div
            onClick={() => setSelectedItem(item)}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5"
          >
            <span
              className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                TYPE_CHIP_STYLES[item.type] ?? 'bg-zinc-100 text-zinc-700'
              }`}
            >
              {item.type}
              {item.type === 'BUG' && item.bugLevel === 'STORY_LEVEL' ? ' (S)' : ''}
            </span>
            <span
              className={`truncate ${
                depth <= 1 ? 'font-bold' : 'font-medium'
              } text-zinc-950 dark:text-zinc-100`}
            >
              {item.title}
            </span>
            <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
              {item.state}
            </span>
            {item.iterationId && sprintById.has(item.iterationId) ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-zinc-200 bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                <Calendar className="h-2.5 w-2.5" />
                {sprintById.get(item.iterationId)!.name}
              </span>
            ) : item.type === 'STORY' ? (
              <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-400 dark:bg-zinc-800">
                Backlog
              </span>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-3">
            {item.type === 'STORY' && (
              <span className="font-mono text-[11px] font-semibold text-zinc-500">
                {item.storyPoints} pts
              </span>
            )}
            {(item.type === 'TASK' || item.type === 'BUG') && (
              <span className="font-mono text-[11px] font-semibold text-zinc-900 dark:text-zinc-100">
                {item.remainingWork}h
              </span>
            )}
            {canSplitTask && (
              <button
                data-testid="backlog-split-task-button"
                type="button"
                onClick={() => {
                  setInlineSplitStoryId(isInlineOpen ? null : item.id);
                  setInlineTaskTitle('');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-800 shadow-2xs transition hover:border-cerulean-600 hover:bg-cerulean-50 hover:text-cerulean-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-cerulean-400 dark:hover:bg-cerulean-950/40 dark:hover:text-cerulean-300"
              >
                <GitBranchPlus className="h-3 w-3" />
                {t('backlog.splitTask')}
              </button>
            )}
          </div>
        </div>

        {node.children.map((child) => renderNode(child, depth + 1))}

        {/* Inline Quick Split Task row */}
        {isInlineOpen && (
          <form
            onSubmit={(e) => void handleInlineSplitSubmit(e, item.id)}
            style={{ paddingLeft: `${(depth + 1) * 24 + 16}px` }}
            className="flex flex-wrap items-center gap-2 border-b border-zinc-200 bg-zinc-50 py-2 pr-4 dark:border-zinc-800 dark:bg-zinc-800/50"
          >
            <input
              value={inlineTaskTitle}
              onChange={(e) => setInlineTaskTitle(e.target.value)}
              placeholder={
                isTh
                  ? '+ พิมพ์ชื่อ Task ย่อยใต้ Story นี้เพื่อประเมินเวลาทันที...'
                  : '+ Enter child Task title under this Story...'
              }
              required
              autoFocus
              className="min-w-[240px] flex-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs focus:border-cerulean-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:focus:border-cerulean-400"
            />
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                step="0.5"
                min="0"
                value={inlineTaskEst}
                onChange={(e) => setInlineTaskEst(e.target.value)}
                className="w-16 rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-right font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
              <span className="text-[11px] text-zinc-500">{isTh ? 'ชม.' : 'h'}</span>
              <button
                type="submit"
                className="rounded-lg bg-cerulean-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-cerulean-700 dark:bg-cerulean-600 dark:hover:bg-cerulean-500"
              >
                {isTh ? 'เพิ่ม' : 'Add'}
              </button>
              <button
                type="button"
                onClick={() => setInlineSplitStoryId(null)}
                className="rounded-lg px-2 py-1.5 text-[11px] text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
              >
                {isTh ? 'ปิด' : 'Close'}
              </button>
            </div>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <BlurFade delay={20} className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            {activeProject && (
              <span className="rounded-lg bg-cerulean-600 px-2.5 py-0.5 font-mono text-xs font-bold text-white dark:bg-cerulean-600 dark:text-white">
                {activeProject.projectKey}
              </span>
            )}
            <h1 className="text-xl font-bold tracking-[-0.025em] text-zinc-950 dark:text-white">
              {t('backlog.title')}
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-zinc-500">{t('backlog.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            data-testid="backlog-sprint-filter"
            value={sprintFilter}
            onChange={(e) => setSprintFilter(e.target.value)}
            className="h-9 max-w-[240px] rounded-xl border border-zinc-200/90 bg-white px-3 text-xs font-medium text-zinc-700 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
          >
            <option value="ALL">
              {isTh ? 'ทุก Sprint & Backlog' : 'All Sprints & Backlog'}
            </option>
            <option value="BACKLOG">
              {isTh ? 'เฉพาะ Backlog (ยังไม่ลง Sprint)' : 'Backlog Only (Unassigned)'}
            </option>
            {sprints.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.status})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowTypeGuide((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-zinc-200/90 bg-white px-3 text-xs font-semibold text-zinc-700 shadow-2xs transition hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <HelpCircle className="h-4 w-4 text-cerulean-600 dark:text-cerulean-400" />
            {isTh ? 'คู่มือประเภทงาน' : 'Type Guide'}
          </button>

          <ShimmerButton
            data-testid="backlog-create-item-button"
            type="button"
            onClick={() => {
              setCreateType('STORY');
              setParentId('');
              setCreateIterationId(
                sprintFilter !== 'ALL' && sprintFilter !== 'BACKLOG' ? sprintFilter : '',
              );
              setTitle('');
              setShowCreate(true);
            }}
            className="h-9 px-3.5 text-xs"
          >
            <Plus className="h-4 w-4" />
            {t('backlog.createItem')}
          </ShimmerButton>
        </div>
      </BlurFade>

      {showTypeGuide && (
        <div className="surface-card rounded-2xl p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-zinc-950 dark:text-white">
              <Info className="h-4 w-4 text-cerulean-600 dark:text-cerulean-400" />
              {isTh
                ? 'วิธีเลือกใช้ประเภทงาน (EPIC → FEATURE → STORY → TASK / BUG)'
                : 'How to use Work Item Types (4-Level Hierarchy)'}
            </div>
            <button
              type="button"
              onClick={() => setShowTypeGuide(false)}
              className="text-xs font-semibold text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            >
              {isTh ? 'ซ่อนคู่มือ' : 'Hide'}
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-5">
            {(['EPIC', 'FEATURE', 'STORY', 'TASK', 'BUG'] as const).map((tp) => {
              const g = WORK_ITEM_GUIDES[tp];
              return (
                <div key={tp} className={`rounded-xl border p-3.5 text-xs ${g.boxClass}`}>
                  <div className="flex items-center justify-between gap-1">
                    <span className={`rounded px-2 py-0.5 font-mono text-xs font-bold ${g.badgeClass}`}>
                      {tp}
                    </span>
                  </div>
                  <div className="mt-2 font-bold">
                    {isTh ? g.levelLabelTh : g.levelLabelEn}
                  </div>
                  <p className="mt-1 leading-relaxed opacity-90">
                    {isTh ? g.whatTh : g.whatEn}
                  </p>
                  <p className="mt-1.5 text-[11px] font-semibold opacity-80">
                    • {isTh ? g.estimateRuleTh : g.estimateRuleEn}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="surface-card overflow-x-auto rounded-2xl">
        {loading ? (
          <div className="p-8 text-center text-xs text-zinc-500">{t('app.loading')}</div>
        ) : tree.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-10 text-center">
            <div className="text-sm font-bold text-zinc-700 dark:text-zinc-200">
              {t('backlog.empty')}
            </div>
            <p className="text-xs text-zinc-400">
              {isTh
                ? `กดปุ่ม "+ ${t('backlog.createItem')}" เพื่อสร้าง Epic, Feature หรือ Story แรกของคุณ`
                : `Click "+ ${t('backlog.createItem')}" to create your first Epic, Feature, or Story.`}
            </p>
          </div>
        ) : (
          <div className="min-w-[680px]">{tree.map((node) => renderNode(node, 0))}</div>
        )}
      </div>

      {showCreate && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCreate(false);
          }}
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-[2px]"
        >
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="animate-modal-pop max-h-[90vh] w-full max-w-lg space-y-3.5 overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
          >
            <h2 className="text-base font-bold text-zinc-950 dark:text-white">
              {t('backlog.createItem')}
            </h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className={createType === 'BUG' ? '' : 'sm:col-span-2'}>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                  {isTh ? 'ประเภทงาน (Work Item Type)' : 'Type'}
                </label>
                <select
                  value={createType}
                  onChange={(e) => {
                    setCreateType(e.target.value as WorkItemViewDTO['type']);
                    setParentId('');
                  }}
                  className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium dark:border-zinc-700 dark:bg-zinc-950"
                >
                  <option value="EPIC">
                    {isTh ? WORK_ITEM_GUIDES.EPIC.optionLabelTh : WORK_ITEM_GUIDES.EPIC.optionLabelEn}
                  </option>
                  <option value="FEATURE">
                    {isTh
                      ? WORK_ITEM_GUIDES.FEATURE.optionLabelTh
                      : WORK_ITEM_GUIDES.FEATURE.optionLabelEn}
                  </option>
                  <option value="STORY">
                    {isTh
                      ? WORK_ITEM_GUIDES.STORY.optionLabelTh
                      : WORK_ITEM_GUIDES.STORY.optionLabelEn}
                  </option>
                  <option value="TASK">
                    {isTh ? WORK_ITEM_GUIDES.TASK.optionLabelTh : WORK_ITEM_GUIDES.TASK.optionLabelEn}
                  </option>
                  <option value="BUG">
                    {isTh ? WORK_ITEM_GUIDES.BUG.optionLabelTh : WORK_ITEM_GUIDES.BUG.optionLabelEn}
                  </option>
                </select>
              </div>

              {createType === 'BUG' && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                    {isTh ? 'โหมดการติดตาม Bug' : 'Bug Mode'}
                  </label>
                  <select
                    value={bugLevel}
                    onChange={(e) => setBugLevel(e.target.value as 'TASK_LEVEL' | 'STORY_LEVEL')}
                    className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium dark:border-zinc-700 dark:bg-zinc-950"
                  >
                    <option value="TASK_LEVEL">
                      {isTh
                        ? 'TASK_LEVEL (ชั่วโมง / การ์ดบอร์ด)'
                        : 'TASK_LEVEL (Hours / Board Card)'}
                    </option>
                    <option value="STORY_LEVEL">
                      {isTh
                        ? 'STORY_LEVEL (Story Points / แตก Task)'
                        : 'STORY_LEVEL (Story Points / Split Tasks)'}
                    </option>
                  </select>
                </div>
              )}
            </div>

            {/* Contextual Live Explanation Box for the selected Work Item Type */}
            {(() => {
              const guide = WORK_ITEM_GUIDES[createType];
              return (
                <div className={`rounded-xl border p-3.5 text-xs ${guide.boxClass}`}>
                  <div className="flex items-center gap-2 font-bold">
                    <Info className="h-4 w-4 shrink-0" />
                    <span>{isTh ? guide.levelLabelTh : guide.levelLabelEn}</span>
                  </div>
                  <p className="mt-1 leading-relaxed opacity-90">
                    {isTh ? guide.howToUseTh : guide.howToUseEn}
                  </p>
                  {createType === 'BUG' && (
                    <p className="mt-1.5 rounded-lg bg-white/75 px-2.5 py-1.5 text-xs font-medium dark:bg-zinc-900/70">
                      <strong>{bugLevel}:</strong>{' '}
                      {isTh ? BUG_LEVEL_GUIDES[bugLevel].descTh : BUG_LEVEL_GUIDES[bugLevel].descEn}
                    </p>
                  )}
                  <div className="mt-1.5 text-xs opacity-75">
                    <strong>{isTh ? 'ตัวอย่าง:' : 'Example:'}</strong>{' '}
                    {isTh ? guide.exampleTh : guide.exampleEn}
                  </div>
                </div>
              );
            })()}

            {createType !== 'EPIC' && (
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  {isTh
                    ? `Parent ${createType === 'TASK' ? '(บังคับ — Must-Link)' : '(ไม่บังคับ)'}`
                    : `Parent ${createType === 'TASK' ? '(Required — Must-Link)' : '(Optional)'}`}
                </label>
                <select
                  value={parentId}
                  onChange={(e) => {
                    const nextParentId = e.target.value;
                    setParentId(nextParentId);
                    if (createType === 'TASK' || createType === 'BUG') {
                      const parentObj = items.find((i) => i.id === nextParentId);
                      if (parentObj?.iterationId) {
                        setCreateIterationId(parentObj.iterationId);
                      }
                    }
                  }}
                  required={createType === 'TASK'}
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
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

            {(createType === 'STORY' || createType === 'TASK' || createType === 'BUG') && (
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  {isTh ? 'Sprint ของโปรเจกต์นี้ (ไม่บังคับ)' : 'Project Sprint (Optional)'}
                </label>
                <select
                  value={createIterationId}
                  onChange={(e) => setCreateIterationId(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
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
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold">{t('workItem.title')}</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                autoFocus
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
              />
            </div>

            {(createType === 'TASK' || createType === 'BUG') && (
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  {t('workItem.originalEstimate')}
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={originalEstimate}
                  onChange={(e) => setOriginalEstimate(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
            )}

            {createType === 'STORY' && (
              <div>
                <label className="mb-1 block text-xs font-semibold">Story Points</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={storyPoints}
                  onChange={(e) => setStoryPoints(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
            )}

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

      {selectedItem && (
        <WorkItemDetailDrawer
          item={selectedItem}
          members={members}
          sprints={sprints}
          onClose={() => setSelectedItem(null)}
          onUpdated={(updated) => {
            setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
            setSelectedItem(updated);
          }}
          onSprintMoved={() => void loadBacklog(projectId)}
          onDeleted={(id) => {
            setItems((prev) => prev.filter((i) => i.id !== id));
            setSelectedItem(null);
          }}
        />
      )}
    </div>
  );
}
