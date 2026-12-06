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
      {/* Header + Segmented Range Switch (Figma Screen 02) */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t('myWork.title')}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">{t('myWork.subtitle')}</p>
        </div>

        <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          {([7, 14, 30] as const).map((d) => (
            <button
              key={d}
              data-testid={`overlap-range-${d}`}
              type="button"
              onClick={() => setRangeDays(d)}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                rangeDays === d
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {d} {t('myWork.days')}
            </button>
          ))}
        </div>
      </div>

      {/* 4 Crisp KPI Cards matching Figma KpiCard */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500">{t('myWork.totalRemaining')}</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {(myWork?.totalRemainingHours ?? 0).toFixed(1)} ชม.
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            กระจายอยู่ใน {projectCount} โปรเจกต์
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500">{t('myWork.dailyCap')}</div>
          <div className="mt-1.5 text-2xl font-bold text-indigo-600 dark:text-indigo-400">
            {dailyCap.toFixed(1)} ชม./วัน
          </div>
          <div className="mt-1 text-[11px] text-slate-400">วันทำงาน จันทร์–ศุกร์</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500">{t('myWork.overlapDays')}</div>
          <div className="mt-1.5 text-2xl font-bold text-amber-600">
            {timeline?.multiProjectOverlapDaysCount ?? 0} วัน
          </div>
          <div className="mt-1 text-[11px] text-slate-400">ในช่วง {rangeDays} วันข้างหน้า</div>
        </div>

        <div
          data-testid="overlap-summary-overloaded"
          className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="text-xs font-medium text-slate-500">{t('myWork.overloadedDays')}</div>
          <div className="mt-1.5 flex items-center gap-1.5 text-2xl font-bold text-rose-600">
            {timeline?.overloadedDaysCount ?? 0} วัน
            {(timeline?.overloadedDaysCount ?? 0) > 0 && <AlertTriangle className="h-5 w-5" />}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {(timeline?.overloadedDaysCount ?? 0) > 0
              ? 'แนะนำปรับแผนหรือโอนงาน'
              : 'ภาระงานอยู่ในเกณฑ์ปกติ'}
          </div>
        </div>
      </div>

      {/* Hero Cross-Project Overlap Timeline BarChart */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <CalendarRange className="h-4 w-4 text-indigo-600" />
            {t('myWork.timelineTitle')}
            {timeline && (
              <span className="font-mono text-xs font-normal text-slate-400">
                ({timeline.rangeStartDate} → {timeline.rangeEndDate})
              </span>
            )}
          </div>

          <div className="flex items-center gap-3.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-indigo-600" />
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
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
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
                          : '#4f46e5'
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
                className={`flex flex-wrap items-center justify-between gap-2 rounded-[10px] border px-3.5 py-2.5 text-xs ${
                  day.isOverloaded
                    ? 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200'
                    : day.hasMultiProjectOverlap
                      ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200'
                      : 'border-slate-200 bg-slate-50/70 text-slate-700 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                      day.isOverloaded
                        ? 'bg-rose-600 text-white'
                        : day.hasMultiProjectOverlap
                          ? 'bg-amber-500 text-white'
                          : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {day.isOverloaded ? `OVERLOAD ${day.date}` : day.date}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {day.allocations.map((a, idx) => (
                      <span
                        key={`${day.date}-${a.taskId}-${idx}`}
                        className="rounded-md bg-white/90 px-2 py-0.5 text-[11px] font-medium shadow-2xs dark:bg-slate-900"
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

      {/* 2-Column Project Group Cards (Figma Screen 02) */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Layers className="h-4 w-4 text-indigo-600" />
          {t('myWork.groupedTitle')}
        </div>

        {loading && !myWork ? (
          <div className="text-xs text-slate-500">{t('app.loading')}</div>
        ) : (myWork?.groups ?? []).length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-400 dark:border-slate-800 dark:bg-slate-900">
            {t('myWork.empty')}
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {(myWork?.groups ?? []).map((group) => (
              <div
                key={group.projectId}
                data-testid="my-work-project-group"
                className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/60">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300">
                      {group.projectKey}
                    </span>
                    <span className="text-[13px] font-bold text-slate-900 dark:text-white">
                      {group.projectName}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">
                      {group.totalRemainingHours.toFixed(1)} ชม.
                    </span>
                    <Link
                      to={`/projects/${group.projectId}/board`}
                      className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      เปิดบอร์ด
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {group.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                            item.type === 'BUG'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                              : 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300'
                          }`}
                        >
                          {item.type}
                        </span>
                        <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                          {item.title}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2.5 font-mono text-[11px]">
                        {item.dueDate && <span className="text-slate-400">{item.dueDate}</span>}
                        <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                          {item.remainingWork}h
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
