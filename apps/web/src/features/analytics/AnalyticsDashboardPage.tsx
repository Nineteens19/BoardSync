import { PolicyEvaluator } from '@boardsync/shared';
import { BarChart3, TrendingDown } from 'lucide-react';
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
  const { setActiveProject } = useProjectStore();

  const [burndown, setBurndown] = useState<BurndownPointDTO[]>([]);
  const [velocity, setVelocity] = useState<VelocityBarDTO[]>([]);
  const [portfolio, setPortfolio] = useState<PortfolioNodeDTO[]>([]);

  const canViewPortfolio = PolicyEvaluator.hasPermission(policy, 'analytics.view_portfolio');

  useEffect(() => {
    if (!projectId) return;
    setActiveProject(projectId);

    void apiRequest<{ burndown: BurndownPointDTO[]; velocity: VelocityBarDTO[] }>(
      `/api/v1/projects/${projectId}/analytics`,
    ).then((res) => {
      setBurndown(res.burndown);
      setVelocity(res.velocity);
    });

    if (canViewPortfolio) {
      void apiRequest<{ nodes: PortfolioNodeDTO[] }>('/api/v1/analytics/portfolio')
        .then((res) => setPortfolio(res.nodes))
        .catch(() => undefined);
    }
  }, [projectId, canViewPortfolio, setActiveProject]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-bold">{t('analytics.title')}</h1>
        <p className="text-xs text-slate-500">{t('analytics.subtitle')}</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Sprint Burndown & Burnup Chart */}
        <div
          data-testid="analytics-burndown-chart"
          className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="mb-3 flex items-center gap-2 text-sm font-bold">
            <TrendingDown className="h-4 w-4 text-indigo-600" />
            {t('analytics.burndownTitle')}
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={burndown}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} unit="h" />
                <Tooltip />
                <Legend />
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
          </div>
        </div>

        {/* Team Velocity Bar Chart */}
        <div
          data-testid="analytics-velocity-chart"
          className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="mb-3 flex items-center gap-2 text-sm font-bold">
            <BarChart3 className="h-4 w-4 text-indigo-600" />
            {t('analytics.velocityTitle')}
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={velocity}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="iterationName" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="committedPoints" name="Committed Pts" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="completedPoints" name="Completed Pts" fill="#4f46e5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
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
            <table className="w-full text-left text-xs">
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
