import { AlertTriangle, CalendarRange, ExternalLink, Layers } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../../lib/api-client.js';
import {
  BlurFade,
  BorderBeam,
  MagicCard,
  NumberTicker,
} from '../../components/magicui/index.js';
import type { WorkItemViewDTO } from '../../stores/board.store.js';

interface MyWorkProjectGroupDTO {
  projectId: string;
  projectKey: string;
  projectName: string;
  totalRemainingHours: number;
  items: WorkItemViewDTO[];
}

interface MyWorkResponse {
  userId: string;
  defaultDailyHours: number;
  totalRemainingHours: number;
  groups: MyWorkProjectGroupDTO[];
}

interface OverlapDayEntry {
  date: string;
  isWorkingDay: boolean;
  personalCapacityHours: number;
  totalAllocatedHours: number;
  projectIds: string[];
  hasMultiProjectOverlap: boolean;
  isOverloaded: boolean;
  allocations: Array<{
    taskId: string;
    projectId: string;
    projectName: string;
    title: string;
    allocatedHours: number;
    dateSource: 'TASK' | 'SPRINT_FALLBACK';
  }>;
}

interface OverlapTimelineResponse {
  timeline: {
    rangeStartDate: string;
    rangeEndDate: string;
    totalRemainingHours: number;
    overloadedDaysCount: number;
    multiProjectOverlapDaysCount: number;
    days: OverlapDayEntry[];
  };
}

export function MyWorkOverlapPage() {
  const { t } = useTranslation();
  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(14);
  const [myWork, setMyWork] = useState<MyWorkResponse | null>(null);
  const [timeline, setTimeline] = useState<OverlapTimelineResponse['timeline'] | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    void Promise.all([
      apiRequest<MyWorkResponse>('/api/v1/my-work'),
      apiRequest<OverlapTimelineResponse>(`/api/v1/my-work/overlap-timeline?days=${rangeDays}`),
    ])
      .then(([mw, tl]) => {
        setMyWork(mw);
        setTimeline(tl.timeline);
      })
      .finally(() => setLoading(false));
  }, [rangeDays]);

  const dailyCap = myWork?.defaultDailyHours ?? 8;
  const projectCount = myWork?.groups.length ?? 0;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      {/* Header + Segmented Range Switch */}
      <BlurFade delay={20} className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-[-0.025em] text-zinc-950 dark:text-white">
            {t('myWork.title')}
          </h1>
          <p className="mt-0.5 text-xs text-zinc-500">{t('myWork.subtitle')}</p>
        </div>

        <div className="flex items-center gap-0.5 rounded-xl border border-zinc-200/90 bg-white/90 p-1 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
          {([7, 14, 30] as const).map((d) => (
            <button
              key={d}
              data-testid={`overlap-range-${d}`}
              type="button"
              onClick={() => setRangeDays(d)}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${rangeDays === d
                ? 'bg-cerulean-600 text-white shadow-2xs dark:bg-cerulean-600 dark:text-white'
                : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
                }`}
            >
              {d} {t('myWork.days')}
            </button>
          ))}
        </div>
      </BlurFade>

      {/* 4 MagicCard KPI Tiles with NumberTicker */}
      <BlurFade delay={60} className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <MagicCard className="p-4" gradientColor="rgba(0, 114, 206, 0.09)">
          <div className="text-xs font-medium text-zinc-500">{t('myWork.totalRemaining')}</div>
          <div className="mt-1.5 text-2xl font-bold tracking-tight text-cerulean-700 dark:text-cerulean-300">
            <NumberTicker value={myWork?.totalRemainingHours ?? 0} decimalPlaces={1} suffix=" ชม." />
          </div>
          <div className="mt-1 text-[11px] text-zinc-400">
            กระจายอยู่ใน {projectCount} โปรเจกต์
          </div>
        </MagicCard>

        <MagicCard className="p-4" gradientColor="rgba(0, 114, 206, 0.08)">
          <div className="text-xs font-medium text-zinc-500">{t('myWork.dailyCap')}</div>
          <div className="mt-1.5 text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
            <NumberTicker value={dailyCap} decimalPlaces={1} suffix=" ชม./วัน" />
          </div>
          <div className="mt-1 text-[11px] text-zinc-400">วันทำงาน จันทร์–ศุกร์</div>
        </MagicCard>

        <MagicCard className="p-4" gradientColor="rgba(245, 158, 11, 0.12)">
          <div className="text-xs font-medium text-zinc-500">{t('myWork.overlapDays')}</div>
          <div className="mt-1.5 text-2xl font-bold tracking-tight text-amber-600 dark:text-amber-400">
            <NumberTicker value={timeline?.multiProjectOverlapDaysCount ?? 0} suffix=" วัน" />
          </div>
          <div className="mt-1 text-[11px] text-zinc-400">ในช่วง {rangeDays} วันข้างหน้า</div>
        </MagicCard>

        <MagicCard
          data-testid="overlap-summary-overloaded"
          className="p-4"
          gradientColor="rgba(225, 29, 72, 0.12)"
        >
          {(timeline?.overloadedDaysCount ?? 0) > 0 && (
            <BorderBeam size={110} duration={8} colorFrom="#f43f5e" colorTo="#fb7185" radius={16} />
          )}
          <div className="text-xs font-medium text-zinc-500">{t('myWork.overloadedDays')}</div>
          <div className="mt-1.5 flex items-center gap-1.5 text-2xl font-bold tracking-tight text-rose-600 dark:text-rose-400">
            <NumberTicker value={timeline?.overloadedDaysCount ?? 0} suffix=" วัน" />
            {(timeline?.overloadedDaysCount ?? 0) > 0 && <AlertTriangle className="h-5 w-5" />}
          </div>
          <div className="mt-1 text-[11px] text-zinc-400">
            {(timeline?.overloadedDaysCount ?? 0) > 0
              ? 'แนะนำปรับแผนหรือโอนงาน'
              : 'ภาระงานอยู่ในเกณฑ์ปกติ'}
          </div>
        </MagicCard>
      </BlurFade>

      {/* Hero Cross-Project Overlap Timeline BarChart */}
      <BlurFade delay={110}>
        <div className="surface-card rounded-2xl p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold tracking-tight text-zinc-950 dark:text-white">
              <CalendarRange className="h-4 w-4 text-cerulean-600 dark:text-cerulean-400" />
              {t('myWork.timelineTitle')}
              {timeline && (
                <span className="font-mono text-xs font-normal text-zinc-400">
                  ({timeline.rangeStartDate} → {timeline.rangeEndDate})
                </span>
              )}
            </div>

            <div className="flex items-center gap-3.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-cerulean-600 dark:bg-cerulean-500" />
                ปกติ
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" />
                ชนข้ามโปรเจกต์
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-rose-600" />
                เกิน Cap (&gt;{dailyCap}h)
              </span>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={timeline?.days ?? []}
                margin={{ top: 18, right: 20, left: 0, bottom: 6 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.28)" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} tickMargin={6} />
                <YAxis tick={{ fontSize: 11 }} unit="h" width={44} />
                <Tooltip />
                <ReferenceLine
                  y={dailyCap}
                  stroke="#e11d48"
                  strokeDasharray="4 4"
                  label={{
                    value: `Cap ${dailyCap}h`,
                    fill: '#e11d48',
                    fontSize: 11,
                    position: 'insideTopRight',
                  }}
                />
                <Bar dataKey="totalAllocatedHours" name="Allocated Hours" radius={[6, 6, 0, 0]}>
                  {(timeline?.days ?? []).map((entry) => (
                    <Cell
                      key={entry.date}
                      fill={
                        entry.isOverloaded
                          ? '#e11d48'
                          : entry.hasMultiProjectOverlap
                            ? '#d97706'
                            : '#0072ce'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Highlighted Overloaded / Overlapping Days Breakdown */}
          <div className="mt-4 space-y-2">
            {(timeline?.days ?? [])
              .filter((d) => d.allocations.length > 0)
              .map((day) => (
                <div
                  key={day.date}
                  data-testid="overlap-day-row"
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-[10px] border px-3.5 py-2.5 text-xs ${day.isOverloaded
                    ? 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200'
                    : day.hasMultiProjectOverlap
                      ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200'
                      : 'border-zinc-200 bg-zinc-50/70 text-zinc-700 dark:border-zinc-800 dark:bg-zinc-800/40 dark:text-zinc-300'
                    }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${day.isOverloaded
                        ? 'bg-rose-600 text-white'
                        : day.hasMultiProjectOverlap
                          ? 'bg-amber-500 text-white'
                          : 'bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200'
                        }`}
                    >
                      {day.isOverloaded ? `OVERLOAD ${day.date}` : day.date}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {day.allocations.map((a, idx) => (
                        <span
                          key={`${day.date}-${a.taskId}-${idx}`}
                          className="rounded-md bg-white/90 px-2 py-0.5 text-[11px] font-medium shadow-2xs dark:bg-zinc-900"
                        >
                          <strong>{a.projectName}:</strong> {a.title} ({a.allocatedHours}h)
                        </span>
                      ))}
                    </div>
                  </div>
                  <span className="font-mono text-xs font-bold">
                    รวม {day.totalAllocatedHours}h / {day.personalCapacityHours}h
                  </span>
                </div>
              ))}
          </div>
        </div>
      </BlurFade>

      {/* 2-Column Project Group Cards */}
      <BlurFade delay={160} className="space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold tracking-tight text-zinc-950 dark:text-white">
          <Layers className="h-4 w-4 text-zinc-900 dark:text-zinc-100" />
          {t('myWork.groupedTitle')}
        </div>

        {loading && !myWork ? (
          <div className="text-xs text-zinc-500">{t('app.loading')}</div>
        ) : (myWork?.groups ?? []).length === 0 ? (
          <div className="surface-card rounded-2xl p-8 text-center text-xs text-zinc-400">
            {t('myWork.empty')}
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {(myWork?.groups ?? []).map((group) => (
              <MagicCard
                key={group.projectId}
                data-testid="my-work-project-group"
                gradientColor="rgba(14, 165, 233, 0.08)"
              >
                <div className="flex items-center justify-between border-b border-zinc-200/80 bg-zinc-50/70 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950/50">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-cerulean-600 px-2 py-0.5 font-mono text-[11px] font-bold text-white dark:bg-cerulean-600 dark:text-white">
                      {group.projectKey}
                    </span>
                    <span className="text-[13px] font-bold text-zinc-950 dark:text-white">
                      {group.projectName}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <span className="font-mono font-semibold text-zinc-600 dark:text-zinc-300">
                      {group.totalRemainingHours.toFixed(1)} ชม.
                    </span>
                    <Link
                      to={`/projects/${group.projectId}/board`}
                      className="inline-flex items-center gap-1 font-semibold text-cerulean-600 hover:underline dark:text-cerulean-400"
                    >
                      เปิดบอร์ด
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                </div>

                <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                  {group.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs transition hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${item.type === 'BUG'
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                            : 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300'
                            }`}
                        >
                          {item.type}
                        </span>
                        <span className="truncate font-medium text-zinc-800 dark:text-zinc-100">
                          {item.title}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2.5 font-mono text-[11px]">
                        {item.dueDate && <span className="text-zinc-400">{item.dueDate}</span>}
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {item.remainingWork}h
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </MagicCard>
            ))}
          </div>
        )}
      </BlurFade>
    </div>
  );
}
