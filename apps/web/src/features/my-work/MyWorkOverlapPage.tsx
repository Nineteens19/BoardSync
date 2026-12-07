import { PolicyEvaluator } from '@boardsync/shared';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Flame,
  Layers,
  Lock,
  Search,
  ShieldAlert,
  User,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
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
import { useAuthStore } from '../../stores/auth.store.js';
import type { WorkItemViewDTO } from '../../stores/board.store.js';
import { useProjectStore } from '../../stores/project.store.js';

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

interface OverlapTimelineDTO {
  rangeStartDate: string;
  rangeEndDate: string;
  totalRemainingHours: number;
  overloadedDaysCount: number;
  multiProjectOverlapDaysCount: number;
  days: OverlapDayEntry[];
}

interface OverlapTimelineResponse {
  timeline: OverlapTimelineDTO;
}

type TeamWorkloadRiskLevel = 'CRITICAL' | 'WARNING' | 'HEALTHY';
type TeamWorkloadAlertReason =
  | 'OVERLOADED_DAYS'
  | 'MULTI_PROJECT_OVERLAP'
  | 'HIGH_DAILY_LOAD'
  | 'HAS_RESTRICTED_EXTERNAL_WORK';

interface TeamMemberProjectLoadDTO {
  projectId: string;
  projectKey: string;
  projectName: string;
  isRestricted: boolean;
  allocatedHoursInRange: number;
}

interface TeamMemberWorkloadDTO {
  userId: string;
  displayName: string;
  email: string;
  defaultDailyHours: number;
  riskLevel: TeamWorkloadRiskLevel;
  alertReasons: TeamWorkloadAlertReason[];
  totalRemainingHours: number;
  overloadedDaysCount: number;
  multiProjectOverlapDaysCount: number;
  peakDayHours: number;
  peakDayDate: string | null;
  peakUtilizationPercent: number;
  avgUtilizationPercent: number;
  projects: TeamMemberProjectLoadDTO[];
  timeline: OverlapTimelineDTO;
}

interface TeamWorkloadRadarResponse {
  rangeStartDate: string;
  rangeEndDate: string;
  days: number;
  accessibleProjects: Array<{
    id: string;
    projectKey: string;
    name: string;
  }>;
  summary: {
    totalMembers: number;
    criticalCount: number;
    warningCount: number;
    healthyCount: number;
    totalTeamRemainingHours: number;
  };
  members: TeamMemberWorkloadDTO[];
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

function MiniDailySparkline({
  days,
  dailyCap,
  isTh,
}: {
  days: OverlapDayEntry[];
  dailyCap: number;
  isTh: boolean;
}) {
  const maxVal = Math.max(
    dailyCap * 1.25,
    ...days.map((d) => d.totalAllocatedHours),
    1,
  );
  const capPct = Math.min(100, Math.round((dailyCap / maxVal) * 100));

  return (
    <div className="relative flex h-11 items-end gap-1 rounded-xl border border-zinc-200/80 bg-zinc-50/75 px-2.5 pt-2 pb-1.5 dark:border-zinc-800 dark:bg-zinc-950/60">
      <div
        className="pointer-events-none absolute right-2 left-2 border-t border-dashed border-rose-500/60"
        style={{ bottom: `calc(${capPct}% * 0.72 + 6px)` }}
      />
      {days.map((day) => {
        const heightPct =
          day.totalAllocatedHours > 0
            ? Math.max(12, Math.min(100, Math.round((day.totalAllocatedHours / maxVal) * 100)))
            : day.isWorkingDay
              ? 6
              : 4;
        const barColor = !day.isWorkingDay
          ? 'bg-zinc-200/60 dark:bg-zinc-800/60'
          : day.isOverloaded
            ? 'bg-rose-600 dark:bg-rose-500'
            : day.hasMultiProjectOverlap
              ? 'bg-amber-500 dark:bg-amber-400'
              : day.totalAllocatedHours > 0
                ? 'bg-cerulean-600 dark:bg-cerulean-500'
                : 'bg-zinc-300/70 dark:bg-zinc-700/70';

        const statusLabel = !day.isWorkingDay
          ? isTh
            ? 'วันหยุด'
            : 'Day off'
          : day.isOverloaded
            ? isTh
              ? 'เกิน Cap!'
              : 'Overloaded!'
            : day.hasMultiProjectOverlap
              ? isTh
                ? 'ชนข้ามโปรเจกต์'
                : 'Multi-project overlap'
              : day.totalAllocatedHours > 0
                ? isTh
                  ? 'ปกติ'
                  : 'Normal'
                : isTh
                  ? 'ว่าง'
                  : 'Free';

        return (
          <div
            key={day.date}
            title={`${day.date} (${statusLabel}): ${day.totalAllocatedHours}h / ${day.personalCapacityHours}h`}
            className="flex h-full flex-1 flex-col items-center justify-end"
          >
            <div
              className={`w-full min-w-[4px] rounded-t-[3px] transition-all ${barColor}`}
              style={{ height: `${heightPct}%` }}
            />
          </div>
        );
      })}
    </div>
  );
}

function TeamMemberRadarCard({
  member,
  rank,
  expanded,
  onToggleExpand,
  isCurrentUser,
  isTh,
}: {
  member: TeamMemberWorkloadDTO;
  rank: number;
  expanded: boolean;
  onToggleExpand: () => void;
  isCurrentUser: boolean;
  isTh: boolean;
}) {
  const accentBorder =
    member.riskLevel === 'CRITICAL'
      ? 'border-rose-200/90 border-l-4 border-l-rose-600 dark:border-rose-900/80 dark:border-l-rose-500'
      : member.riskLevel === 'WARNING'
        ? 'border-amber-200/90 border-l-4 border-l-amber-500 dark:border-amber-900/70 dark:border-l-amber-400'
        : 'border-zinc-200/90 border-l-4 border-l-emerald-500/70 dark:border-zinc-800 dark:border-l-emerald-500/60';

  const rankBadge =
    member.riskLevel === 'CRITICAL'
      ? 'bg-rose-600 text-white'
      : member.riskLevel === 'WARNING'
        ? 'bg-amber-500 text-white'
        : 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300';

  const activeDays = member.timeline.days.filter((d) => d.allocations.length > 0);
  const actionableProjects = member.projects.filter((p) => !p.isRestricted);

  return (
    <div
      data-testid="team-radar-member-card"
      data-risk-level={member.riskLevel}
      data-user-id={member.userId}
      className={`overflow-hidden rounded-2xl border bg-white shadow-2xs transition dark:bg-zinc-900 ${accentBorder}`}
    >
      {/* Clickable Summary Header */}
      <button
        type="button"
        onClick={onToggleExpand}
        aria-expanded={expanded}
        className="w-full px-4 py-3.5 text-left transition hover:bg-zinc-50/80 dark:hover:bg-zinc-800/50"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          {/* Left: Rank + Identity + Priority Badges */}
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex shrink-0 items-center gap-2 pt-0.5">
              <span
                className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-bold ${rankBadge}`}
              >
                #{rank}
              </span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cerulean-50 font-mono text-xs font-bold text-cerulean-700 ring-1 ring-cerulean-200/70 dark:bg-cerulean-950/60 dark:text-cerulean-300 dark:ring-cerulean-800/60">
                {getInitials(member.displayName)}
              </div>
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-bold text-zinc-950 dark:text-white">
                  {member.displayName}
                </span>
                {isCurrentUser && (
                  <span className="rounded-md bg-cerulean-100 px-1.5 py-0.5 text-[10px] font-semibold text-cerulean-700 dark:bg-cerulean-950 dark:text-cerulean-300">
                    {isTh ? 'คุณ' : 'You'}
                  </span>
                )}
                <span className="text-[11px] text-zinc-400">
                  • Cap {member.defaultDailyHours}
                  {isTh ? 'h/วัน' : 'h/day'}
                </span>
              </div>

              {/* Priority Alert Badges */}
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {member.riskLevel === 'CRITICAL' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                    <Flame className="h-3 w-3" />
                    {isTh
                      ? `วิกฤต • เกิน Cap ${member.overloadedDaysCount} วัน`
                      : `Critical • Over Cap ${member.overloadedDaysCount}d`}
                  </span>
                )}
                {member.multiProjectOverlapDaysCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                    <AlertTriangle className="h-3 w-3" />
                    {isTh
                      ? `ชนข้ามโปรเจกต์ ${member.multiProjectOverlapDaysCount} วัน`
                      : `Cross-Project ${member.multiProjectOverlapDaysCount}d`}
                  </span>
                )}
                {member.riskLevel === 'WARNING' &&
                  member.alertReasons.includes('HIGH_DAILY_LOAD') && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                      {isTh
                        ? `งานแน่น ${member.peakUtilizationPercent}%`
                        : `High Load ${member.peakUtilizationPercent}%`}
                    </span>
                  )}
                {member.alertReasons.includes('HAS_RESTRICTED_EXTERNAL_WORK') && (
                  <span
                    title={
                      isTh
                        ? 'สมาชิกมีงานในโปรเจกต์ที่คุณไม่มีสิทธิ์เข้าถึง ระบบซ่อนชื่องานแต่ยังคงนับชั่วโมงเพื่อป้องกันภาระงานล้น'
                        : 'Member has commitments in restricted projects. Details are masked while hours remain counted.'
                    }
                    className="inline-flex items-center gap-1 rounded-full border border-zinc-300 bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                  >
                    <Lock className="h-2.5 w-2.5" />
                    {isTh ? 'มีงานโปรเจกต์อื่น (ซ่อนรายละเอียด)' : 'External Work (Masked)'}
                  </span>
                )}
                {member.riskLevel === 'HEALTHY' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" />
                    {isTh ? 'ภาระงานปกติ' : 'Healthy'}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: Key Numbers + Expand Chevron */}
          <div className="flex items-center gap-4">
            <div className="grid grid-cols-3 gap-3 text-right">
              <div>
                <div className="text-[10px] font-medium text-zinc-400">
                  {isTh ? 'Peak รายวัน' : 'Daily Peak'}
                </div>
                <div
                  title={
                    member.peakDayDate
                      ? isTh
                        ? `วันที่ ${member.peakDayDate}`
                        : `Date: ${member.peakDayDate}`
                      : undefined
                  }
                  className={`font-mono text-xs font-bold ${
                    member.riskLevel === 'CRITICAL'
                      ? 'text-rose-600 dark:text-rose-400'
                      : member.peakUtilizationPercent >= 85
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-zinc-900 dark:text-zinc-100'
                  }`}
                >
                  {member.peakDayHours}h ({member.peakUtilizationPercent}%)
                </div>
              </div>
              <div>
                <div className="text-[10px] font-medium text-zinc-400">
                  {isTh ? 'เฉลี่ยช่วงนี้' : 'Avg Load'}
                </div>
                <div className="font-mono text-xs font-bold text-zinc-800 dark:text-zinc-200">
                  {member.avgUtilizationPercent}%
                </div>
              </div>
              <div>
                <div className="text-[10px] font-medium text-zinc-400">
                  {isTh ? 'คงเหลือรวม' : 'Remaining'}
                </div>
                <div className="font-mono text-xs font-bold text-cerulean-700 dark:text-cerulean-300">
                  {member.totalRemainingHours}h
                </div>
              </div>
            </div>

            <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200/80 bg-zinc-50 text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
              {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </div>
          </div>
        </div>

        {/* Mini Sparkline + Project Pills */}
        <div className="mt-3 grid gap-3 lg:grid-cols-[1.2fr_1fr] lg:items-center">
          <MiniDailySparkline
            days={member.timeline.days}
            dailyCap={member.defaultDailyHours}
            isTh={isTh}
          />
          <div className="flex flex-wrap items-center gap-1.5">
            {member.projects.length === 0 ? (
              <span className="text-[11px] text-zinc-400">
                {isTh
                  ? 'ไม่มีภาระงานที่กำหนดวันในช่วงนี้'
                  : 'No scheduled workload in this range'}
              </span>
            ) : (
              member.projects.map((p) => (
                <span
                  key={p.projectId}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium ${
                    p.isRestricted
                      ? 'border-zinc-300 bg-zinc-100 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                      : 'border-zinc-200/90 bg-zinc-50/90 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800/70 dark:text-zinc-200'
                  }`}
                >
                  {p.isRestricted ? (
                    <Lock className="h-3 w-3 shrink-0 text-zinc-400" />
                  ) : (
                    <span className="rounded bg-cerulean-600 px-1 py-0.2 font-mono text-[9px] font-bold text-white">
                      {p.projectKey}
                    </span>
                  )}
                  <span className="max-w-[150px] truncate">{p.projectName}</span>
                  <span className="font-mono text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
                    {p.allocatedHoursInRange}h
                  </span>
                </span>
              ))
            )}
          </div>
        </div>
      </button>

      {/* Expanded Detail Panel: Full Recharts Overlap Chart + Day Breakdown + Quick PM Links */}
      {expanded && (
        <div
          data-testid="team-radar-member-detail"
          className="border-t border-zinc-200/80 bg-zinc-50/50 px-4 py-4 dark:border-zinc-800 dark:bg-zinc-950/40"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-white">
              <CalendarRange className="h-3.5 w-3.5 text-cerulean-600 dark:text-cerulean-400" />
              {isTh
                ? `ไทม์ไลน์ภาระงานรายวันของ ${member.displayName}`
                : `${member.displayName}'s Daily Workload Timeline`}
              <span className="font-mono text-[11px] font-normal text-zinc-400">
                ({member.timeline.rangeStartDate} → {member.timeline.rangeEndDate})
              </span>
            </div>

            {actionableProjects.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {actionableProjects.map((p) => (
                  <div key={p.projectId} className="inline-flex items-center gap-1">
                    <Link
                      to={`/projects/${p.projectId}/sprints`}
                      className="inline-flex items-center gap-1 rounded-lg border border-cerulean-200 bg-cerulean-50 px-2.5 py-1 text-[11px] font-semibold text-cerulean-700 transition hover:bg-cerulean-100 dark:border-cerulean-800/70 dark:bg-cerulean-950/50 dark:text-cerulean-300 dark:hover:bg-cerulean-900/60"
                    >
                      {isTh ? `เกลี่ยงาน [${p.projectKey}]` : `Rebalance [${p.projectKey}]`}
                      <ArrowUpRight className="h-3 w-3" />
                    </Link>
                    <Link
                      to={`/projects/${p.projectId}/board`}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    >
                      {isTh ? 'บอร์ด' : 'Board'}
                      <ExternalLink className="h-2.5 w-2.5" />
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="h-56 w-full rounded-xl border border-zinc-200/80 bg-white p-2 dark:border-zinc-800 dark:bg-zinc-900">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={member.timeline.days}
                margin={{ top: 16, right: 18, left: 0, bottom: 4 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(148, 163, 184, 0.28)"
                  vertical={false}
                />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} tickMargin={6} />
                <YAxis tick={{ fontSize: 10 }} unit="h" width={40} />
                <Tooltip />
                <ReferenceLine
                  y={member.defaultDailyHours}
                  stroke="#e11d48"
                  strokeDasharray="4 4"
                  label={{
                    value: `Cap ${member.defaultDailyHours}h`,
                    fill: '#e11d48',
                    fontSize: 10,
                    position: 'insideTopRight',
                  }}
                />
                <Bar
                  dataKey="totalAllocatedHours"
                  name={isTh ? 'ชั่วโมงที่จัดสรร' : 'Allocated Hours'}
                  radius={[5, 5, 0, 0]}
                >
                  {member.timeline.days.map((entry) => (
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

          {/* Daily Task Allocation Breakdown */}
          {activeDays.length > 0 ? (
            <div className="mt-3 space-y-1.5">
              {activeDays.map((day) => (
                <div
                  key={day.date}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-[10px] border px-3 py-2 text-xs ${
                    day.isOverloaded
                      ? 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/35 dark:text-rose-200'
                      : day.hasMultiProjectOverlap
                        ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/35 dark:text-amber-200'
                        : 'border-zinc-200 bg-white text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                        day.isOverloaded
                          ? 'bg-rose-600 text-white'
                          : day.hasMultiProjectOverlap
                            ? 'bg-amber-500 text-white'
                            : 'bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200'
                      }`}
                    >
                      {day.isOverloaded ? `OVERLOAD ${day.date}` : day.date}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {day.allocations.map((a, idx) => {
                        const isMasked = a.projectId === 'EXTERNAL_MASKED';
                        return (
                          <span
                            key={`${day.date}-${a.taskId}-${idx}`}
                            className="inline-flex items-center gap-1 rounded-md bg-white/95 px-2 py-0.5 text-[11px] font-medium shadow-2xs dark:bg-zinc-950/80"
                          >
                            {isMasked && <Lock className="h-2.5 w-2.5 text-zinc-400" />}
                            <strong>{a.projectName}:</strong> {a.title} ({a.allocatedHours}h)
                          </span>
                        );
                      })}
                    </div>
                  </div>
                  <span className="font-mono text-xs font-bold">
                    {isTh ? 'รวม' : 'Total'} {day.totalAllocatedHours}h /{' '}
                    {day.personalCapacityHours}h
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-3 rounded-xl border border-dashed border-zinc-200 px-3 py-4 text-center text-xs text-zinc-400 dark:border-zinc-800">
              {isTh
                ? `ไม่มีงานที่ถูกจัดสรรลงในช่วง ${member.timeline.rangeStartDate} – ${member.timeline.rangeEndDate}`
                : `No work scheduled between ${member.timeline.rangeStartDate} and ${member.timeline.rangeEndDate}`}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function MyWorkOverlapPage() {
  const { t, i18n } = useTranslation();
  const isTh = i18n.language === 'th';
  const [searchParams, setSearchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const policy = useAuthStore((s) => s.policy);
  const viewMode = useProjectStore((s) => s.viewMode);

  const canViewTeamRadar = useMemo(
    () =>
      policy.isGlobalAdmin ||
      policy.globalVisibilityScope === 'ALL_TEAMS' ||
      policy.globalPermissions.has('capacity.manage_team') ||
      policy.globalPermissions.has('analytics.view_team') ||
      Array.from(policy.projectPolicies.keys()).some(
        (pid) =>
          PolicyEvaluator.hasPermission(policy, 'capacity.manage_team', pid) ||
          PolicyEvaluator.hasPermission(policy, 'analytics.view_team', pid),
      ),
    [policy],
  );

  const initialMemberParam = searchParams.get('member');
  const initialTabParam = searchParams.get('tab');

  const [activeTab, setActiveTab] = useState<'personal' | 'team'>(() =>
    initialTabParam === 'team' || initialMemberParam ? 'team' : 'personal',
  );
  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(14);

  // Personal My Work state
  const [myWork, setMyWork] = useState<MyWorkResponse | null>(null);
  const [timeline, setTimeline] = useState<OverlapTimelineDTO | null>(null);
  const [loading, setLoading] = useState(false);

  // PM Team Workload Radar state
  const [radar, setRadar] = useState<TeamWorkloadRadarResponse | null>(null);
  const [radarLoading, setRadarLoading] = useState(false);
  const [radarError, setRadarError] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [riskFilter, setRiskFilter] = useState<'ALL' | TeamWorkloadRiskLevel>('ALL');
  const [memberSearch, setMemberSearch] = useState('');
  const [expandedUserIds, setExpandedUserIds] = useState<Set<string>>(() =>
    initialMemberParam ? new Set([initialMemberParam]) : new Set(),
  );

  // Sync URL query params if navigated via deep-link (e.g. from Sprint Capacity)
  useEffect(() => {
    const tabParam = searchParams.get('tab');
    const memberParam = searchParams.get('member');
    if (canViewTeamRadar && (tabParam === 'team' || memberParam)) {
      setActiveTab('team');
      if (memberParam) {
        setExpandedUserIds((prev) => {
          const next = new Set(prev);
          next.add(memberParam);
          return next;
        });
      }
    } else if (tabParam === 'personal') {
      setActiveTab('personal');
    }
  }, [searchParams, canViewTeamRadar]);

  // Sync smoothly when the user clicks the Topbar MY_WORK / TEAM switcher while on this page
  const prevViewModeRef = useRef(viewMode);
  useEffect(() => {
    if (prevViewModeRef.current === viewMode) return;
    prevViewModeRef.current = viewMode;
    if (!canViewTeamRadar) return;
    if (viewMode === 'MY_WORK') {
      setActiveTab('personal');
    } else {
      setActiveTab('team');
    }
  }, [viewMode, canViewTeamRadar]);

  // Ensure non-PM users cannot stay on the team tab
  const effectiveTab: 'personal' | 'team' = canViewTeamRadar ? activeTab : 'personal';

  const switchTab = (nextTab: 'personal' | 'team') => {
    setActiveTab(nextTab);
    const nextParams = new URLSearchParams(searchParams);
    if (nextTab === 'team') {
      nextParams.set('tab', 'team');
    } else {
      nextParams.delete('tab');
      nextParams.delete('member');
    }
    setSearchParams(nextParams, { replace: true });
  };

  // Load Personal My Work & Overlap Timeline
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

  // Load PM Team Workload Radar (also preloads badge counts when PM is on personal tab)
  useEffect(() => {
    if (!canViewTeamRadar) {
      setRadar(null);
      return;
    }
    let cancelled = false;
    setRadarLoading(true);
    setRadarError(null);
    const qs = new URLSearchParams({ days: String(rangeDays) });
    if (selectedProjectId) qs.set('projectId', selectedProjectId);

    void apiRequest<TeamWorkloadRadarResponse>(`/api/v1/team-workload/radar?${qs.toString()}`)
      .then((res) => {
        if (cancelled) return;
        setRadar(res);
        if (!initialMemberParam) {
          setExpandedUserIds((prev) => {
            if (prev.size > 0) return prev;
            const firstCritical = res.members.find((m) => m.riskLevel === 'CRITICAL');
            return firstCritical ? new Set([firstCritical.userId]) : prev;
          });
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setRadarError(
          err instanceof Error
            ? err.message
            : isTh
              ? 'ไม่สามารถโหลดเรดาร์ภาระงานทีมได้'
              : 'Unable to load Team Workload Radar.',
        );
      })
      .finally(() => {
        if (!cancelled) setRadarLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [canViewTeamRadar, rangeDays, selectedProjectId, initialMemberParam, isTh]);

  const filteredMembers = useMemo(() => {
    if (!radar) return [];
    const q = memberSearch.trim().toLowerCase();
    return radar.members.filter((m) => {
      if (riskFilter !== 'ALL' && m.riskLevel !== riskFilter) return false;
      if (
        q &&
        !m.displayName.toLowerCase().includes(q) &&
        !m.email.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [radar, riskFilter, memberSearch]);

  const toggleMemberExpand = (userId: string) => {
    setExpandedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const allVisibleExpanded =
    filteredMembers.length > 0 &&
    filteredMembers.every((m) => expandedUserIds.has(m.userId));

  const toggleExpandAllVisible = () => {
    if (allVisibleExpanded) {
      setExpandedUserIds(new Set());
    } else {
      setExpandedUserIds(new Set(filteredMembers.map((m) => m.userId)));
    }
  };

  const dailyCap = myWork?.defaultDailyHours ?? 8;
  const projectCount = myWork?.groups.length ?? 0;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      {/* Header + Mode Tabs + Segmented Range Switch */}
      <BlurFade delay={20} className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-[-0.025em] text-zinc-950 dark:text-white">
            {effectiveTab === 'team'
              ? isTh
                ? 'เรดาร์ภาระงานทีม (PM Workload Radar)'
                : 'PM Team Workload Radar'
              : t('myWork.title')}
          </h1>
          <p className="mt-0.5 text-xs text-zinc-500">
            {effectiveTab === 'team'
              ? isTh
                ? 'ตรวจสอบภาระงานเกิน Cap และงานชนข้ามโปรเจกต์ของสมาชิกทุกคน เรียงลำดับคนที่มีปัญหาขึ้นก่อนอัตโนมัติ'
                : 'Monitor daily overloads and cross-project collisions across your team, automatically ranked by priority.'
              : t('myWork.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Personal vs PM Team Workload Radar Switcher */}
          {canViewTeamRadar && (
            <div className="flex items-center gap-0.5 rounded-xl border border-zinc-200/90 bg-white/90 p-1 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
              <button
                type="button"
                data-testid="my-work-tab-personal"
                onClick={() => switchTab('personal')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${
                  effectiveTab === 'personal'
                    ? 'bg-cerulean-600 text-white shadow-2xs'
                    : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                <User className="h-3.5 w-3.5" />
                {t('nav.myWork')}
              </button>
              <button
                type="button"
                data-testid="my-work-tab-team"
                onClick={() => switchTab('team')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${
                  effectiveTab === 'team'
                    ? 'bg-cerulean-600 text-white shadow-2xs'
                    : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                {isTh ? 'เรดาร์ภาระงานทีม' : 'Team Radar'}
                {(radar?.summary.criticalCount ?? 0) > 0 ? (
                  <span className="rounded-full bg-rose-600 px-1.5 py-0.2 font-mono text-[10px] font-bold text-white">
                    {radar?.summary.criticalCount} {isTh ? 'ล้น' : 'over'}
                  </span>
                ) : (radar?.summary.warningCount ?? 0) > 0 ? (
                  <span className="rounded-full bg-amber-500 px-1.5 py-0.2 font-mono text-[10px] font-bold text-white">
                    {radar?.summary.warningCount} {isTh ? 'เตือน' : 'warn'}
                  </span>
                ) : null}
              </button>
            </div>
          )}

          {/* 7 / 14 / 30 Days Switch */}
          <div className="flex items-center gap-0.5 rounded-xl border border-zinc-200/90 bg-white/90 p-1 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
            {([7, 14, 30] as const).map((d) => (
              <button
                key={d}
                data-testid={`overlap-range-${d}`}
                type="button"
                onClick={() => setRangeDays(d)}
                className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                  rangeDays === d
                    ? 'bg-cerulean-600 text-white shadow-2xs dark:bg-cerulean-600 dark:text-white'
                    : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                {d} {t('myWork.days')}
              </button>
            ))}
          </div>
        </div>
      </BlurFade>

      {effectiveTab === 'team' && canViewTeamRadar ? (
        /* =====================================================================
         * PM TEAM WORKLOAD RADAR TAB
         * ===================================================================== */
        <div data-testid="team-workload-radar-view" className="space-y-4">
          {/* Priority Alert Callout Banner */}
          {radar && (radar.summary.criticalCount > 0 || radar.summary.warningCount > 0) && (
            <BlurFade delay={40}>
              <div
                data-testid="team-radar-priority-alert"
                className={`flex flex-wrap items-start justify-between gap-3 rounded-2xl border px-4 py-3.5 ${
                  radar.summary.criticalCount > 0
                    ? 'border-rose-200 bg-rose-50/90 text-rose-950 dark:border-rose-900/80 dark:bg-rose-950/35 dark:text-rose-100'
                    : 'border-amber-200 bg-amber-50/90 text-amber-950 dark:border-amber-900/80 dark:bg-amber-950/35 dark:text-amber-100'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {radar.summary.criticalCount > 0 ? (
                    <Flame className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  )}
                  <div className="text-xs">
                    <div className="font-bold">
                      {isTh ? (
                        <>
                          {radar.summary.criticalCount > 0
                            ? `แจ้งเตือนลำดับความสำคัญ: พบสมาชิก ${radar.summary.criticalCount} คนที่มีภาระงานเกิน Cap รายวัน`
                            : `เฝ้าระวังภาระงาน: พบสมาชิก ${radar.summary.warningCount} คนที่มีงานชนข้ามโปรเจกต์หรืองานแน่น (≥85%)`}
                          {radar.summary.criticalCount > 0 && radar.summary.warningCount > 0
                            ? ` และอีก ${radar.summary.warningCount} คนที่ต้องเฝ้าระวัง`
                            : ''}
                        </>
                      ) : (
                        <>
                          {radar.summary.criticalCount > 0
                            ? `Priority Alert: ${radar.summary.criticalCount} member(s) exceed their daily capacity cap`
                            : `Workload Watch: ${radar.summary.warningCount} member(s) have cross-project overlaps or high load (≥85%)`}
                          {radar.summary.criticalCount > 0 && radar.summary.warningCount > 0
                            ? ` and ${radar.summary.warningCount} more need attention`
                            : ''}
                        </>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] opacity-85">
                      {isTh
                        ? 'รายชื่อด้านล่างเรียงลำดับตามความเร่งด่วน (เกิน Cap → ชนข้ามโปรเจกต์/งานแน่น → ปกติ) คลิกที่รายชื่อเพื่อดูกราฟรายวันและลิงก์ไปเกลี่ยงานได้ทันที'
                        : 'Members below are ranked by priority (Over Cap → Overlap/High Load → Healthy). Click any row to inspect daily charts and rebalance.'}
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-white/80 px-2.5 py-1 font-mono text-[10px] font-semibold text-zinc-700 shadow-2xs dark:bg-zinc-900/80 dark:text-zinc-200">
                  {radar.rangeStartDate} → {radar.rangeEndDate}
                </span>
              </div>
            </BlurFade>
          )}

          {/* 4 PM Radar KPI Tiles */}
          <BlurFade delay={60} className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <MagicCard
              data-testid="team-radar-kpi-critical"
              className="p-4"
              gradientColor="rgba(225, 29, 72, 0.12)"
            >
              {(radar?.summary.criticalCount ?? 0) > 0 && (
                <BorderBeam
                  size={110}
                  duration={8}
                  colorFrom="#f43f5e"
                  colorTo="#fb7185"
                  radius={16}
                />
              )}
              <div className="text-xs font-medium text-zinc-500">
                {isTh ? 'งานล้นเกิน Cap (วิกฤต)' : 'Overloaded (Critical)'}
              </div>
              <div className="mt-1.5 flex items-center gap-1.5 text-2xl font-bold tracking-tight text-rose-600 dark:text-rose-400">
                <NumberTicker
                  value={radar?.summary.criticalCount ?? 0}
                  suffix={isTh ? ' คน' : ' ppl'}
                />
                {(radar?.summary.criticalCount ?? 0) > 0 && <Flame className="h-5 w-5" />}
              </div>
              <div className="mt-1 text-[11px] text-zinc-400">
                {isTh ? 'ควรเกลี่ยงานหรือเลื่อนแผนก่อน' : 'Rebalance or reschedule first'}
              </div>
            </MagicCard>

            <MagicCard
              data-testid="team-radar-kpi-warning"
              className="p-4"
              gradientColor="rgba(245, 158, 11, 0.12)"
            >
              <div className="text-xs font-medium text-zinc-500">
                {isTh ? 'ชนข้ามโปรเจกต์ / งานแน่น' : 'Overlap / High Load'}
              </div>
              <div className="mt-1.5 text-2xl font-bold tracking-tight text-amber-600 dark:text-amber-400">
                <NumberTicker
                  value={radar?.summary.warningCount ?? 0}
                  suffix={isTh ? ' คน' : ' ppl'}
                />
              </div>
              <div className="mt-1 text-[11px] text-zinc-400">
                {isTh
                  ? 'ทำงานพร้อมกัน ≥2 โปรเจกต์ หรือโหลด ≥85%'
                  : '≥2 projects concurrently or ≥85% load'}
              </div>
            </MagicCard>

            <MagicCard className="p-4" gradientColor="rgba(0, 114, 206, 0.09)">
              <div className="text-xs font-medium text-zinc-500">
                {isTh ? 'ชั่วโมงคงเหลือรวมทั้งทีม' : 'Total Team Remaining'}
              </div>
              <div className="mt-1.5 text-2xl font-bold tracking-tight text-cerulean-700 dark:text-cerulean-300">
                <NumberTicker
                  value={radar?.summary.totalTeamRemainingHours ?? 0}
                  decimalPlaces={1}
                  suffix={isTh ? ' ชม.' : ' h'}
                />
              </div>
              <div className="mt-1 text-[11px] text-zinc-400">
                {isTh ? `ช่วงติดตาม ${rangeDays} วันข้างหน้า` : `Next ${rangeDays} days window`}
              </div>
            </MagicCard>

            <MagicCard className="p-4" gradientColor="rgba(16, 185, 129, 0.09)">
              <div className="text-xs font-medium text-zinc-500">
                {isTh ? 'สมาชิกที่ติดตามทั้งหมด' : 'Tracked Team Members'}
              </div>
              <div className="mt-1.5 text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                <NumberTicker
                  value={radar?.summary.totalMembers ?? 0}
                  suffix={isTh ? ' คน' : ' ppl'}
                />
              </div>
              <div className="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                {isTh
                  ? `ภาระงานปกติ ${radar?.summary.healthyCount ?? 0} คน`
                  : `${radar?.summary.healthyCount ?? 0} healthy`}
              </div>
            </MagicCard>
          </BlurFade>

          {/* Filter, Search & Legend Bar */}
          <BlurFade delay={90}>
            <div className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3.5">
              {/* Risk Filter Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    {
                      key: 'ALL',
                      label: isTh
                        ? `ทั้งหมด (${radar?.summary.totalMembers ?? 0})`
                        : `All (${radar?.summary.totalMembers ?? 0})`,
                      activeCls: 'bg-cerulean-600 text-white',
                    },
                    {
                      key: 'CRITICAL',
                      label: isTh
                        ? `วิกฤต (${radar?.summary.criticalCount ?? 0})`
                        : `Critical (${radar?.summary.criticalCount ?? 0})`,
                      activeCls: 'bg-rose-600 text-white',
                    },
                    {
                      key: 'WARNING',
                      label: isTh
                        ? `เตือน (${radar?.summary.warningCount ?? 0})`
                        : `Warning (${radar?.summary.warningCount ?? 0})`,
                      activeCls: 'bg-amber-500 text-white',
                    },
                    {
                      key: 'HEALTHY',
                      label: isTh
                        ? `ปกติ (${radar?.summary.healthyCount ?? 0})`
                        : `Healthy (${radar?.summary.healthyCount ?? 0})`,
                      activeCls: 'bg-emerald-600 text-white',
                    },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.key}
                    type="button"
                    data-testid={`team-radar-filter-${pill.key.toLowerCase()}`}
                    onClick={() => setRiskFilter(pill.key)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      riskFilter === pill.key
                        ? pill.activeCls
                        : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200/80 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>

              {/* Project Scope + Member Search + Expand All */}
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={isTh ? 'กรองตามโปรเจกต์' : 'Filter by project'}
                  data-testid="team-radar-project-filter"
                  value={selectedProjectId}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                  className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-800 outline-none transition focus:border-cerulean-600 focus:bg-white dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                >
                  <option value="">
                    {isTh
                      ? `ทุกโปรเจกต์ที่ดูแล (${radar?.accessibleProjects.length ?? 0})`
                      : `All Managed Projects (${radar?.accessibleProjects.length ?? 0})`}
                  </option>
                  {(radar?.accessibleProjects ?? []).map((proj) => (
                    <option key={proj.id} value={proj.id}>
                      [{proj.projectKey}] {proj.name}
                    </option>
                  ))}
                </select>

                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder={isTh ? 'ค้นหาชื่อสมาชิก...' : 'Search member...'}
                    className="w-44 rounded-xl border border-zinc-200 bg-zinc-50 py-1.5 pr-3 pl-8 text-xs text-zinc-900 outline-none transition focus:border-cerulean-600 focus:bg-white dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                  />
                </div>

                {filteredMembers.length > 0 && (
                  <button
                    type="button"
                    onClick={toggleExpandAllVisible}
                    className="rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    {allVisibleExpanded
                      ? isTh
                        ? 'ย่อกราฟทั้งหมด'
                        : 'Collapse All'
                      : isTh
                        ? 'ขยายกราฟทุกคน'
                        : 'Expand All'}
                  </button>
                )}
              </div>
            </div>
          </BlurFade>

          {/* Compact Sparkline Legend + Privacy Note */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-zinc-500">
            <div className="flex flex-wrap items-center gap-3.5 font-medium text-zinc-600 dark:text-zinc-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-cerulean-600 dark:bg-cerulean-500" />
                {isTh ? 'ปกติ' : 'Normal'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" />
                {isTh ? 'ชนข้ามโปรเจกต์' : 'Multi-Project Overlap'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-rose-600" />
                {isTh ? 'เกิน Cap รายวัน' : 'Over Daily Cap'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0 w-4 border-t border-dashed border-rose-500" />
                {isTh ? 'เส้น Cap ส่วนตัว' : 'Personal Cap Line'}
              </span>
            </div>
            <div className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
              <ShieldAlert className="h-3.5 w-3.5" />
              {isTh
                ? 'โปรเจกต์ที่ไม่มีสิทธิ์เข้าถึงจะถูกซ่อนชื่อ แต่ยังนับชั่วโมงรวมเพื่อแจ้งเตือนแม่นยำ'
                : 'Restricted projects are masked while hours remain counted for accurate overload alerts'}
            </div>
          </div>

          {/* Priority-Ranked Member Cards List */}
          {radarError ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
              {radarError}
            </div>
          ) : radarLoading && !radar ? (
            <div className="surface-card rounded-2xl p-8 text-center text-xs text-zinc-500">
              {isTh ? 'กำลังวิเคราะห์ภาระงานของสมาชิกทั้งทีม...' : 'Analyzing team workloads...'}
            </div>
          ) : filteredMembers.length === 0 ? (
            <div className="surface-card rounded-2xl p-8 text-center text-xs text-zinc-400">
              {isTh
                ? 'ไม่พบสมาชิกที่ตรงกับเงื่อนไขการกรอง'
                : 'No team members match the current filters.'}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredMembers.map((member, idx) => (
                <TeamMemberRadarCard
                  key={member.userId}
                  member={member}
                  rank={idx + 1}
                  expanded={expandedUserIds.has(member.userId)}
                  onToggleExpand={() => toggleMemberExpand(member.userId)}
                  isCurrentUser={member.userId === user?.id}
                  isTh={isTh}
                />
              ))}
            </div>
          )}
        </div>
      ) : (
        /* =====================================================================
         * PERSONAL MY WORK & OVERLAP TIMELINE TAB
         * ===================================================================== */
        <>
          {/* 4 MagicCard KPI Tiles with NumberTicker */}
          <BlurFade delay={60} className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <MagicCard className="p-4" gradientColor="rgba(0, 114, 206, 0.09)">
              <div className="text-xs font-medium text-zinc-500">{t('myWork.totalRemaining')}</div>
              <div className="mt-1.5 text-2xl font-bold tracking-tight text-cerulean-700 dark:text-cerulean-300">
                <NumberTicker
                  value={myWork?.totalRemainingHours ?? 0}
                  decimalPlaces={1}
                  suffix={isTh ? ' ชม.' : ' h'}
                />
              </div>
              <div className="mt-1 text-[11px] text-zinc-400">
                {isTh
                  ? `กระจายอยู่ใน ${projectCount} โปรเจกต์`
                  : `Across ${projectCount} project(s)`}
              </div>
            </MagicCard>

            <MagicCard className="p-4" gradientColor="rgba(0, 114, 206, 0.08)">
              <div className="text-xs font-medium text-zinc-500">{t('myWork.dailyCap')}</div>
              <div className="mt-1.5 text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                <NumberTicker
                  value={dailyCap}
                  decimalPlaces={1}
                  suffix={isTh ? ' ชม./วัน' : ' h/day'}
                />
              </div>
              <div className="mt-1 text-[11px] text-zinc-400">
                {isTh ? 'วันทำงาน จันทร์–ศุกร์' : 'Working days Mon–Fri'}
              </div>
            </MagicCard>

            <MagicCard className="p-4" gradientColor="rgba(245, 158, 11, 0.12)">
              <div className="text-xs font-medium text-zinc-500">{t('myWork.overlapDays')}</div>
              <div className="mt-1.5 text-2xl font-bold tracking-tight text-amber-600 dark:text-amber-400">
                <NumberTicker
                  value={timeline?.multiProjectOverlapDaysCount ?? 0}
                  suffix={` ${t('myWork.days')}`}
                />
              </div>
              <div className="mt-1 text-[11px] text-zinc-400">
                {isTh ? `ในช่วง ${rangeDays} วันข้างหน้า` : `Next ${rangeDays} days`}
              </div>
            </MagicCard>

            <MagicCard
              data-testid="overlap-summary-overloaded"
              className="p-4"
              gradientColor="rgba(225, 29, 72, 0.12)"
            >
              {(timeline?.overloadedDaysCount ?? 0) > 0 && (
                <BorderBeam
                  size={110}
                  duration={8}
                  colorFrom="#f43f5e"
                  colorTo="#fb7185"
                  radius={16}
                />
              )}
              <div className="text-xs font-medium text-zinc-500">
                {t('myWork.overloadedDays')}
              </div>
              <div className="mt-1.5 flex items-center gap-1.5 text-2xl font-bold tracking-tight text-rose-600 dark:text-rose-400">
                <NumberTicker
                  value={timeline?.overloadedDaysCount ?? 0}
                  suffix={` ${t('myWork.days')}`}
                />
                {(timeline?.overloadedDaysCount ?? 0) > 0 && (
                  <AlertTriangle className="h-5 w-5" />
                )}
              </div>
              <div className="mt-1 text-[11px] text-zinc-400">
                {(timeline?.overloadedDaysCount ?? 0) > 0
                  ? isTh
                    ? 'แนะนำปรับแผนหรือโอนงาน'
                    : 'Consider rescheduling or reassigning'
                  : isTh
                    ? 'ภาระงานอยู่ในเกณฑ์ปกติ'
                    : 'Workload within normal capacity'}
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
                    {isTh ? 'ปกติ' : 'Normal'}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" />
                    {isTh ? 'ชนข้ามโปรเจกต์' : 'Multi-Project Overlap'}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-rose-600" />
                    {isTh ? `เกิน Cap (>${dailyCap}h)` : `Over Cap (>${dailyCap}h)`}
                  </span>
                </div>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={timeline?.days ?? []}
                    margin={{ top: 18, right: 20, left: 0, bottom: 6 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="rgba(148, 163, 184, 0.28)"
                      vertical={false}
                    />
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
                    <Bar
                      dataKey="totalAllocatedHours"
                      name={isTh ? 'ชั่วโมงที่จัดสรร' : 'Allocated Hours'}
                      radius={[6, 6, 0, 0]}
                    >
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
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-[10px] border px-3.5 py-2.5 text-xs ${
                        day.isOverloaded
                          ? 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200'
                          : day.hasMultiProjectOverlap
                            ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200'
                            : 'border-zinc-200 bg-zinc-50/70 text-zinc-700 dark:border-zinc-800 dark:bg-zinc-800/40 dark:text-zinc-300'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                            day.isOverloaded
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
                        {isTh ? 'รวม' : 'Total'} {day.totalAllocatedHours}h /{' '}
                        {day.personalCapacityHours}h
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
                          {group.totalRemainingHours.toFixed(1)} {isTh ? 'ชม.' : 'h'}
                        </span>
                        <Link
                          to={`/projects/${group.projectId}/board`}
                          className="inline-flex items-center gap-1 font-semibold text-cerulean-600 hover:underline dark:text-cerulean-400"
                        >
                          {isTh ? 'เปิดบอร์ด' : 'Open Board'}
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
                              className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                item.type === 'BUG'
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
        </>
      )}
    </div>
  );
}
