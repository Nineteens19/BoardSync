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
  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(14); // Q1 = A default 14 days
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">{t('myWork.title')}</h1>
          <p className="text-xs text-slate-500">{t('myWork.subtitle')}</p>
        </div>

        <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          {([7, 14, 30] as const).map((d) => (
            <button
              key={d}
              data-testid={`overlap-range-${d}`}
              type="button"
              onClick={() => setRangeDays(d)}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                rangeDays === d
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {d} {t('myWork.days')}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium text-slate-500">{t('myWork.totalRemaining')}</div>
          <div className="mt-1 text-2xl font-bold">{myWork?.totalRemainingHours ?? 0}h</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium text-slate-500">{t('myWork.dailyCap')}</div>
          <div className="mt-1 text-2xl font-bold">{dailyCap}h / day</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium text-slate-500">{t('myWork.overlapDays')}</div>
          <div className="mt-1 text-2xl font-bold text-amber-600">
            {timeline?.multiProjectOverlapDaysCount ?? 0}
          </div>
        </div>
        <div
          data-testid="overlap-summary-overloaded"
          className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="text-[11px] font-medium text-slate-500">{t('myWork.overloadedDays')}</div>
          <div className="mt-1 flex items-center gap-1.5 text-2xl font-bold text-rose-600">
            {timeline?.overloadedDaysCount ?? 0}
            {(timeline?.overloadedDaysCount ?? 0) > 0 && <AlertTriangle className="h-5 w-5" />}
          </div>
        </div>
      </div>

      {/* Cross-Project Overlap Timeline BarChart */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold">
            <CalendarRange className="h-4 w-4 text-indigo-600" />
            {t('myWork.timelineTitle')}
          </div>
          {timeline && (
            <span className="font-mono text-xs text-slate-400">
              {timeline.rangeStartDate} → {timeline.rangeEndDate}
            </span>
          )}
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={timeline?.days ?? []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} unit="h" />
              <Tooltip />
              <ReferenceLine
                y={dailyCap}
                stroke="#e11d48"
                strokeDasharray="4 4"
                label={{ value: `Cap ${dailyCap}h`, fill: '#e11d48', fontSize: 11 }}
              />
              <Bar dataKey="totalAllocatedHours" name="Allocated Hours" radius={[4, 4, 0, 0]}>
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

        {/* Overlapping / Overloaded Days Breakdown */}
        <div className="mt-4 space-y-2">
          {(timeline?.days ?? [])
            .filter((d) => d.allocations.length > 0)
            .map((day) => (
              <div
                key={day.date}
                data-testid="overlap-day-row"
                className={`rounded-lg border p-3 text-xs ${
                  day.isOverloaded
                    ? 'border-rose-300 bg-rose-50/70 dark:border-rose-900 dark:bg-rose-950/30'
                    : day.hasMultiProjectOverlap
                      ? 'border-amber-300 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/30'
                      : 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-800/40'
                }`}
              >
                <div className="mb-1 flex items-center justify-between font-semibold">
                  <span className="font-mono">{day.date}</span>
                  <span>
                    {day.totalAllocatedHours}h / {day.personalCapacityHours}h
                    {day.isOverloaded && (
                      <span className="ml-2 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] text-white">
                        OVERLOAD
                      </span>
                    )}
                    {!day.isOverloaded && day.hasMultiProjectOverlap && (
                      <span className="ml-2 rounded bg-amber-500 px-1.5 py-0.5 text-[10px] text-white">
                        MULTI-PROJECT
                      </span>
                    )}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {day.allocations.map((a, idx) => (
                    <span
                      key={`${day.date}-${a.taskId}-${idx}`}
                      className="rounded bg-white px-2 py-0.5 text-[11px] shadow-2xs dark:bg-slate-900"
                    >
                      <strong>{a.projectName}:</strong> {a.title} ({a.allocatedHours}h)
                    </span>
                  ))}
                </div>
              </div>
            ))}
        </div>
      </div>

      {/* Personal My Work Grouped by Project (US-24) */}
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold">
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
          (myWork?.groups ?? []).map((group) => (
            <div
              key={group.projectId}
              data-testid="my-work-project-group"
              className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/60">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-indigo-100 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                    {group.projectKey}
                  </span>
                  <span className="text-sm font-bold">{group.projectName}</span>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">
                    {group.totalRemainingHours}h
                  </span>
                  <Link
                    to={`/projects/${group.projectId}/board`}
                    className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    Board
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {group.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between px-4 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold dark:bg-slate-800">
                        {item.type}
                      </span>
                      <span className="font-medium">{item.title}</span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {item.state}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 font-mono text-[11px] text-slate-500">
                      {item.dueDate && <span>Due: {item.dueDate}</span>}
                      <span>{item.remainingWork}h</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
