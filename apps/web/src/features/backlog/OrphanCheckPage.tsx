import { AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { apiRequest } from '../../lib/api-client.js';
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

const CATEGORY_COLORS: Record<OrphanIssueDTO['category'], string> = {
  MISSING_PARENT: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
  UNLINKED_STORY_OR_BUG: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  ITERATION_MISMATCH: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300',
  ZERO_REMAINING_OPEN_TASK: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300',
};

export function OrphanCheckPage() {
  const { t } = useTranslation();
  const { projectId } = useParams<{ projectId: string }>();
  const { setActiveProject } = useProjectStore();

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
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold">{t('hygiene.title')}</h1>
          <p className="text-xs text-slate-500">{t('hygiene.subtitle')}</p>
        </div>
        <button
          data-testid="orphan-refresh-button"
          type="button"
          onClick={() => void refresh()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          {t('hygiene.refresh')}
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {issues.length === 0 && !loading ? (
          <div className="flex flex-col items-center gap-2 p-10 text-center">
            <CheckCircle2 className="h-8 w-8 text-emerald-500" />
            <div className="text-sm font-semibold">{t('hygiene.allClean')}</div>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {issues.map((issue, idx) => (
              <div
                key={`${issue.workItemId}-${issue.category}-${idx}`}
                data-testid="orphan-issue-row"
                onClick={() => void openIssue(issue.workItemId)}
                className="flex cursor-pointer items-center justify-between p-4 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40"
              >
                <div className="flex items-center gap-3">
                  <AlertCircle className="h-4 w-4 text-amber-500" />
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          CATEGORY_COLORS[issue.category]
                        }`}
                      >
                        {issue.category}
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        [{issue.type}] {issue.title}
                      </span>
                    </div>
                    <p className="mt-0.5 text-slate-500">{issue.detail}</p>
                  </div>
                </div>
                <span className="text-indigo-600 hover:underline dark:text-indigo-400">
                  {t('hygiene.inspect')}
                </span>
              </div>
            ))}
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
