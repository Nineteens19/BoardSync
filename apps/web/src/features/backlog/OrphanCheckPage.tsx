import { AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { apiRequest } from '../../lib/api-client.js';
import { BlurFade } from '../../components/magicui/index.js';
import type { BoardMemberDTO, WorkItemViewDTO } from '../../stores/board.store.js';
import { useProjectStore } from '../../stores/project.store.js';
import { WorkItemDetailDrawer } from './WorkItemDetailDrawer.js';

interface OrphanIssueDTO {
  category:
  | 'MISSING_PARENT'
  | 'UNLINKED_STORY_OR_BUG'
  | 'ITERATION_MISMATCH'
  | 'ZERO_REMAINING_OPEN_TASK';
  workItemId: string;
  title: string;
  type: string;
  state: string;
  assigneeId: string | null;
  detail: string;
}

const CATEGORY_META: Record<
  OrphanIssueDTO['category'],
  { color: string; labelTh: string; labelEn: string }
> = {
  MISSING_PARENT: {
    color: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
    labelTh: 'ขาดงานแม่ (Missing Parent)',
    labelEn: 'Missing Parent',
  },
  UNLINKED_STORY_OR_BUG: {
    color: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
    labelTh: 'ยังไม่เชื่อม Feature/Story แม่',
    labelEn: 'Unlinked Story/Bug',
  },
  ITERATION_MISMATCH: {
    color: 'bg-cerulean-700 text-white dark:bg-cerulean-600 dark:text-white',
    labelTh: 'Sprint ไม่ตรงกับ Story แม่',
    labelEn: 'Sprint Mismatch',
  },
  ZERO_REMAINING_OPEN_TASK: {
    color: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300',
    labelTh: 'เหลือ 0 ชม. แต่ยังไม่ปิดงาน',
    labelEn: '0h Remaining (Still Open)',
  },
};

export function OrphanCheckPage() {
  const { t, i18n } = useTranslation();
  const isTh = i18n.language === 'th';
  const { projectId } = useParams<{ projectId: string }>();
  const { projects, setActiveProject } = useProjectStore();
  const activeProject = projects.find((p) => p.id === projectId);

  const [issues, setIssues] = useState<OrphanIssueDTO[]>([]);
  const [members, setMembers] = useState<BoardMemberDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedItem, setSelectedItem] = useState<WorkItemViewDTO | null>(null);

  async function refresh() {
    if (!projectId) return;
    setLoading(true);
    try {
      const [res, boardRes] = await Promise.all([
        apiRequest<{ issues: OrphanIssueDTO[] }>(`/api/v1/projects/${projectId}/hygiene/orphans`),
        apiRequest<{ members: BoardMemberDTO[] }>(`/api/v1/projects/${projectId}/board`),
      ]);
      setIssues(res.issues);
      setMembers(boardRes.members);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!projectId) return;
    setActiveProject(projectId);
    void refresh();
  }, [projectId, setActiveProject]);

  async function openIssue(workItemId: string) {
    const res = await apiRequest<{ item: WorkItemViewDTO }>(`/api/v1/work-items/${workItemId}`);
    setSelectedItem(res.item);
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
              {t('hygiene.title')}
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-zinc-500">{t('hygiene.subtitle')}</p>
        </div>
        <button
          data-testid="orphan-refresh-button"
          type="button"
          onClick={() => void refresh()}
          className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-zinc-200/90 bg-white px-3.5 text-xs font-semibold shadow-2xs transition hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          {t('hygiene.refresh')}
        </button>
      </BlurFade>

      <div className="surface-card overflow-hidden rounded-2xl">
        {issues.length === 0 && !loading ? (
          <div className="flex flex-col items-center gap-2 p-10 text-center">
            <CheckCircle2 className="h-8 w-8 text-emerald-500" />
            <div className="text-sm font-semibold">{t('hygiene.allClean')}</div>
          </div>
        ) : (
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {issues.map((issue, idx) => {
              const cat = CATEGORY_META[issue.category];
              return (
                <div
                  key={`${issue.workItemId}-${issue.category}-${idx}`}
                  data-testid="orphan-issue-row"
                  onClick={() => void openIssue(issue.workItemId)}
                  className="flex cursor-pointer items-center justify-between gap-4 p-4 text-xs transition hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-bold ${cat.color}`}>
                          {isTh ? cat.labelTh : cat.labelEn}
                        </span>
                        <span className="truncate font-semibold text-zinc-950 dark:text-zinc-100">
                          [{issue.type}] {issue.title}
                        </span>
                      </div>
                      <p className="mt-1 text-zinc-500">{issue.detail}</p>
                    </div>
                  </div>
                  <span className="shrink-0 font-semibold text-zinc-900 hover:underline dark:text-zinc-100">
                    {t('hygiene.inspect')}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {selectedItem && (
        <WorkItemDetailDrawer
          item={selectedItem}
          members={members}
          onClose={() => setSelectedItem(null)}
          onUpdated={(updated) => {
            setSelectedItem(updated);
            void refresh();
          }}
          onDeleted={() => {
            setSelectedItem(null);
            void refresh();
          }}
        />
      )}
    </div>
  );
}
