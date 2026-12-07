import { PolicyEvaluator } from '@boardsync/shared';
import { BarChart3, Calendar, ChevronDown, TrendingDown } from 'lucide-react';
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
import { BlurFade, MagicCard, NumberTicker } from '../../components/magicui/index.js';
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
  const { t, i18n } = useTranslation();
  const isTh = i18n.language === 'th';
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

  const latestActualPoint = [...burndown].reverse().find((b) => b.actualRemaining !== null);
  const currentRemainingHrs = latestActualPoint?.actualRemaining ?? 0;
  const currentCompletedHrs = latestActualPoint?.completedWork ?? 0;
  const avgVelocityPts =
    velocity.length > 0
      ? velocity.reduce((sum, v) => sum + v.completedPoints, 0) / velocity.length
      : 0;
  const avgPortfolioPct =
    portfolio.length > 0
      ? Math.round(portfolio.reduce((sum, n) => sum + n.progressPercent, 0) / portfolio.length)
      : 0;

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
              {t('analytics.title')}
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-zinc-500">{t('analytics.subtitle')}</p>
        </div>

        <div className="relative flex items-center rounded-xl border border-zinc-200/90 bg-white shadow-2xs transition focus-within:border-cerulean-600 focus-within:ring-2 focus-within:ring-cerulean-600/15 dark:border-zinc-800 dark:bg-zinc-900 dark:focus-within:border-cerulean-400 dark:focus-within:ring-cerulean-400/20">
          <Calendar className="pointer-events-none ml-3 h-3.5 w-3.5 shrink-0 text-zinc-500" />
          <select
            data-testid="analytics-sprint-select"
            value={selectedSprintId}
            onChange={(e) =>
              setSprintSelection({ projectId: projectId ?? '', sprintId: e.target.value })
            }
            disabled={sprints.length === 0}
            className="h-9 max-w-[300px] cursor-pointer appearance-none bg-transparent pl-2 pr-8 text-xs font-semibold text-zinc-700 focus:outline-none disabled:opacity-60 dark:text-zinc-200"
          >
            {sprints.length === 0 ? (
              <option value="">
                {isTh ? 'โปรเจกต์นี้ยังไม่มี Sprint' : 'No sprints in this project yet'}
              </option>
            ) : (
              sprints.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.startDate} → {s.endDate}) [{s.status}]
                </option>
              ))
            )}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-zinc-400" />
        </div>
      </BlurFade>

      {/* Executive KPI Bento Strip */}
      <BlurFade delay={60} className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <MagicCard className="p-4" gradientColor="rgba(0, 114, 206, 0.09)">
          <div className="text-xs font-medium text-zinc-500">
            {isTh ? 'งานคงเหลือใน Sprint' : 'Sprint Remaining Work'}
          </div>
          <div className="mt-1.5 text-2xl font-bold tracking-tight text-cerulean-700 dark:text-cerulean-300">
            <NumberTicker
              value={currentRemainingHrs}
              decimalPlaces={1}
              suffix={isTh ? ' ชม.' : ' h'}
            />
          </div>
          <div className="mt-1 text-[11px] text-zinc-400">
            {isTh ? 'ชั่วโมงคงเหลือจริง' : 'Actual Remaining Work'}
          </div>
        </MagicCard>

        <MagicCard className="p-4" gradientColor="rgba(16, 185, 129, 0.1)">
          <div className="text-xs font-medium text-zinc-500">
            {isTh ? 'งานที่ทำเสร็จแล้ว' : 'Completed Work'}
          </div>
          <div className="mt-1.5 text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400">
            <NumberTicker
              value={currentCompletedHrs}
              decimalPlaces={1}
              suffix={isTh ? ' ชม.' : ' h'}
            />
          </div>
          <div className="mt-1 text-[11px] text-zinc-400">
            {isTh ? 'ชั่วโมงสะสมที่เสร็จสิ้น' : 'Completed Burnup'}
          </div>
        </MagicCard>

        <MagicCard className="p-4" gradientColor="rgba(0, 114, 206, 0.09)">
          <div className="text-xs font-medium text-zinc-500">
            {isTh ? 'Velocity เฉลี่ยต่อ Sprint' : 'Avg Velocity / Sprint'}
          </div>
          <div className="mt-1.5 text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
            <NumberTicker value={avgVelocityPts} decimalPlaces={1} suffix=" pts" />
          </div>
          <div className="mt-1 text-[11px] text-zinc-400">
            {isTh ? `จาก ${velocity.length} Sprint` : `Across ${velocity.length} sprint(s)`}
          </div>
        </MagicCard>

        <MagicCard className="p-4" gradientColor="rgba(16, 185, 129, 0.1)">
          <div className="text-xs font-medium text-zinc-500">
            {isTh ? 'ความคืบหน้า Portfolio' : 'Portfolio Progress'}
          </div>
          <div className="mt-1.5 text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
            <NumberTicker value={avgPortfolioPct} suffix="%" />
          </div>
          <div className="mt-1 text-[11px] text-zinc-400">
            {isTh
              ? `${portfolio.length} รายการระดับแผน`
              : `${portfolio.length} portfolio item(s)`}
          </div>
        </MagicCard>
      </BlurFade>

      <BlurFade delay={110} className="grid gap-5 lg:grid-cols-2">
        {/* Sprint Burndown & Burnup Chart */}
        <div
          data-testid="analytics-burndown-chart"
          className="surface-card rounded-2xl p-5"
        >
          <div className="mb-3 flex items-center gap-2 text-sm font-bold tracking-tight text-zinc-950 dark:text-white">
            <TrendingDown className="h-4 w-4 text-cerulean-600 dark:text-cerulean-400" />
            {t('analytics.burndownTitle')}
          </div>
          <div className="h-72 w-full">
            {burndown.length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-zinc-200 text-xs text-zinc-400 dark:border-zinc-800">
                {isTh
                  ? 'ยังไม่มีข้อมูล Burndown สำหรับ Sprint นี้ (สร้าง Sprint และเพิ่มงานเพื่อเริ่มเก็บข้อมูล)'
                  : 'No Burndown data for this sprint yet (create a sprint and assign tasks to start tracking).'}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={burndown} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.28)" />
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
                    stroke="#0072ce"
                    strokeWidth={2.5}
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
          className="surface-card rounded-2xl p-5"
        >
          <div className="mb-3 flex items-center gap-2 text-sm font-bold tracking-tight text-zinc-950 dark:text-white">
            <BarChart3 className="h-4 w-4 text-cerulean-600 dark:text-cerulean-400" />
            {t('analytics.velocityTitle')}
          </div>
          <div className="h-72 w-full">
            {velocity.length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-zinc-200 text-xs text-zinc-400 dark:border-zinc-800">
                {isTh
                  ? 'ยังไม่มีข้อมูล Team Velocity ของโปรเจกต์นี้'
                  : 'No Team Velocity data available for this project yet.'}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={velocity} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.28)" />
                  <XAxis dataKey="iterationName" tick={{ fontSize: 11 }} tickMargin={6} />
                  <YAxis tick={{ fontSize: 11 }} width={36} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
                  <Bar dataKey="committedPoints" name="Committed Pts" fill="#cbd5e1" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="completedPoints" name="Completed Pts" fill="#0072ce" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </BlurFade>

      {/* Portfolio Rollup Table (Executive / Admin) */}
      {canViewPortfolio && (
        <BlurFade delay={160}>
          <div
            data-testid="analytics-portfolio-table"
            className="surface-card overflow-hidden rounded-2xl"
          >
            <div className="border-b border-zinc-200 px-5 py-3 text-sm font-bold dark:border-zinc-800">
              {t('analytics.portfolioTitle')}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="bg-zinc-50 text-[11px] uppercase text-zinc-500 dark:bg-zinc-800/60">
                  <tr>
                    <th className="px-4 py-2.5">{isTh ? 'โปรเจกต์' : 'Project'}</th>
                    <th className="px-4 py-2.5">{isTh ? 'ประเภท' : 'Type'}</th>
                    <th className="px-4 py-2.5">{isTh ? 'ชื่องาน' : 'Title'}</th>
                    <th className="px-4 py-2.5">{isTh ? 'Task ย่อย' : 'Leaf Tasks'}</th>
                    <th className="px-4 py-2.5">
                      {isTh ? 'ชั่วโมง (เสร็จ / คงเหลือ)' : 'Hours (Done / Rem)'}
                    </th>
                    <th className="px-4 py-2.5">{isTh ? 'ความคืบหน้า' : 'Progress'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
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
                          <div className="h-2 w-24 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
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
        </BlurFade>
      )}
    </div>
  );
}
