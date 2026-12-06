import { PolicyEvaluator } from '@boardsync/shared';
import { BarChart3, Calendar, TrendingDown } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../../lib/api-client.js';
import { useAuthStore } from '../../stores/auth.store.js';
import type { SprintOptionDTO } from '../../stores/board.store.js';
import { useProjectStore } from '../../stores/project.store.js';

interface BurndownPointDTO {
  date: string;
  idealRemaining: number;
  actualRemaining: number | null;
  completedWork: number | null;
  scopeWork: number | null;
  isLiveProjection: boolean;
}

interface VelocityBarDTO {
  iterationId: string;
  iterationName: string;
  committedPoints: number;
  completedPoints: number;
  completedHours: number;
}

interface PortfolioNodeDTO {
  id: string;
  type: 'EPIC' | 'FEATURE' | 'STORY';
  title: string;
  projectKey: string;
  projectName: string;
  totalLeafTasks: number;
  completedLeafTasks: number;
  totalRemainingHours: number;
  totalCompletedHours: number;
  progressPercent: number;
}

export function AnalyticsDashboardPage() {
  const { t } = useTranslation();
  const { projectId } = useParams<{ projectId: string }>();
  const { policy } = useAuthStore();
  const { projects, setActiveProject } = useProjectStore();
  const activeProject = projects.find((p) => p.id === projectId);

  const [sprints, setSprints] = useState<SprintOptionDTO[]>([]);
  const [sprintSelection, setSprintSelection] = useState<{ projectId: string; sprintId: string }>({
    projectId: '',
    sprintId: '',
  });
  const selectedSprintId =
    sprintSelection.projectId === (projectId ?? '') ? sprintSelection.sprintId : '';

  const [burndown, setBurndown] = useState<BurndownPointDTO[]>([]);
  const [velocity, setVelocity] = useState<VelocityBarDTO[]>([]);
  const [portfolio, setPortfolio] = useState<PortfolioNodeDTO[]>([]);

  const canViewPortfolio = PolicyEvaluator.hasPermission(policy, 'analytics.view_portfolio');

  useEffect(() => {
    if (!projectId) return;
    setActiveProject(projectId);
    setSprints([]);
    setBurndown([]);
    setVelocity([]);

    let cancelled = false;
    void apiRequest<{ sprints: SprintOptionDTO[] }>(`/api/v1/projects/${projectId}/sprints`)
      .then((res) => {
        if (cancelled) return;
        setSprints(res.sprints);
        const defaultSprint =
          res.sprints.find((s) => s.status === 'ACTIVE') ?? res.sprints[0] ?? null;
        setSprintSelection({
          projectId,
          sprintId: defaultSprint?.id ?? '',
        });
      })
      .catch(() => {
        if (!cancelled) {
          setSprints([]);
          setSprintSelection({ projectId, sprintId: '' });
        }
      });

    if (canViewPortfolio) {
      void apiRequest<{ nodes: PortfolioNodeDTO[] }>('/api/v1/analytics/portfolio')
        .then((res) => {
          if (!cancelled) setPortfolio(res.nodes);
        })
        .catch(() => undefined);
    }

    return () => {
      cancelled = true;
    };
  }, [projectId, canViewPortfolio, setActiveProject]);

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    const qs = selectedSprintId ? `?sprintId=${encodeURIComponent(selectedSprintId)}` : '';
    void apiRequest<{ burndown: BurndownPointDTO[]; velocity: VelocityBarDTO[] }>(
      `/api/v1/projects/${projectId}/analytics${qs}`,
    )
      .then((res) => {
        if (cancelled) return;
        setBurndown(res.burndown);
        setVelocity(res.velocity);
      })
      .catch(() => {
        if (!cancelled) {
          setBurndown([]);
          setVelocity([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, selectedSprintId]);

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            {activeProject && (
              <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-xs font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                {activeProject.projectKey}
              </span>
            )}
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              {t('analytics.title')}
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">{t('analytics.subtitle')}</p>
        </div>

        <div className="relative flex items-center">
          <Calendar className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-indigo-500" />
          <select
            data-testid="analytics-sprint-select"
            value={selectedSprintId}
            onChange={(e) =>
              setSprintSelection({ projectId: projectId ?? '', sprintId: e.target.value })
            }
            disabled={sprints.length === 0}
            className="h-9 max-w-[300px] rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs font-semibold text-slate-700 shadow-2xs disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            {sprints.length === 0 ? (
              <option value="">โปรเจกต์นี้ยังไม่มี Sprint</option>
            ) : (
              sprints.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.startDate} → {s.endDate}) [{s.status}]
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Sprint Burndown & Burnup Chart */}
        <div
          data-testid="analytics-burndown-chart"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <TrendingDown className="h-4 w-4 text-indigo-600" />
            {t('analytics.burndownTitle')}
          </div>
          <div className="h-72 w-full">
            {burndown.length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-400 dark:border-slate-800">
                ยังไม่มีข้อมูล Burndown สำหรับ Sprint นี้ (สร้าง Sprint และเพิ่มงานเพื่อเริ่มเก็บข้อมูล)
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={burndown} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} tickMargin={6} />
                  <YAxis tick={{ fontSize: 11 }} unit="h" width={46} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
                  <Line
                    type="monotone"
                    dataKey="idealRemaining"
                    name="Ideal Remaining"
                    stroke="#94a3b8"
                    strokeDasharray="5 5"
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="actualRemaining"
                    name="Actual Remaining"
                    stroke="#4f46e5"
                    strokeWidth={2}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="completedWork"
                    name="Completed (Burnup)"
                    stroke="#10b981"
                    strokeWidth={2}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Team Velocity Bar Chart */}
        <div
          data-testid="analytics-velocity-chart"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <BarChart3 className="h-4 w-4 text-indigo-600" />
            {t('analytics.velocityTitle')}
          </div>
          <div className="h-72 w-full">
            {velocity.length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-400 dark:border-slate-800">
                ยังไม่มีข้อมูล Team Velocity ของโปรเจกต์นี้
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={velocity} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="iterationName" tick={{ fontSize: 11 }} tickMargin={6} />
                  <YAxis tick={{ fontSize: 11 }} width={36} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
                  <Bar dataKey="committedPoints" name="Committed Pts" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="completedPoints" name="Completed Pts" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Portfolio Rollup Table (Executive / Admin) */}
      {canViewPortfolio && (
        <div
          data-testid="analytics-portfolio-table"
          className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="border-b border-slate-200 px-5 py-3 text-sm font-bold dark:border-slate-800">
            {t('analytics.portfolioTitle')}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-800/60">
                <tr>
                  <th className="px-4 py-2.5">Project</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Title</th>
                  <th className="px-4 py-2.5">Leaf Tasks</th>
                  <th className="px-4 py-2.5">Hours (Done / Rem)</th>
                  <th className="px-4 py-2.5">Progress</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {portfolio.map((node) => (
                  <tr key={node.id}>
                    <td className="px-4 py-2.5 font-mono text-[11px]">{node.projectKey}</td>
                    <td className="px-4 py-2.5 font-bold">{node.type}</td>
                    <td className="px-4 py-2.5 font-medium">{node.title}</td>
                    <td className="px-4 py-2.5 font-mono">
                      {node.completedLeafTasks} / {node.totalLeafTasks}
                    </td>
                    <td className="px-4 py-2.5 font-mono">
                      {node.totalCompletedHours}h / {node.totalRemainingHours}h
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                          <div
                            className="h-full bg-emerald-500"
                            style={{ width: `${node.progressPercent}%` }}
                          />
                        </div>
                        <span className="font-mono text-[11px]">{node.progressPercent}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
