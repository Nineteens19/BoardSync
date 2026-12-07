import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Info,
  RefreshCw,
  ScrollText,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BlurFade,
  MagicCard,
  NumberTicker,
} from '../../components/magicui/index.js';
import { apiRequest } from '../../lib/api-client.js';

interface AuditLogRow {
  id: string;
  actorId: string | null;
  actorName?: string;
  actorEmail?: string | null;
  eventCategory: string;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  correlationId: string;
  ipAddress?: string;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
  severity: 'INFO' | 'WARN' | 'ALERT' | string;
  createdAt: string;
}

const ACTION_LABELS: Record<string, { th: string; en: string }> = {
  AUTH_LOGIN_SUCCESS: { th: 'เข้าสู่ระบบสำเร็จ', en: 'Signed in successfully' },
  AUTH_LOGIN_FAILED: { th: 'เข้าสู่ระบบไม่สำเร็จ (รหัสผ่านหรืออีเมลผิด)', en: 'Failed sign-in attempt' },
  AUTH_ACCOUNT_LOCKED: { th: 'บัญชีถูกล็อกชั่วคราว (ลองผิดหลายครั้ง)', en: 'Account temporarily locked' },
  AUTH_LOGOUT: { th: 'ออกจากระบบ', en: 'Signed out' },
  AUTH_PASSWORD_CHANGED: { th: 'เปลี่ยนรหัสผ่านตนเอง', en: 'Changed own password' },
  AUTH_PASSWORD_RECOVERED_VIA_MFA: {
    th: 'กู้คืนรหัสผ่านด้วย MFA / Recovery Code',
    en: 'Recovered password via MFA',
  },
  MFA_ENROLLED: { th: 'เปิดใช้งาน TOTP MFA ครั้งแรก', en: 'Enrolled TOTP MFA' },
  MFA_VERIFIED: { th: 'ยืนยันตัวตนสองชั้น (MFA) สำเร็จ', en: 'Verified MFA code' },
  USER_CREATED: { th: 'สร้างบัญชีผู้ใช้ใหม่', en: 'Created new user' },
  USER_ACTIVATED: { th: 'เปิดใช้งานบัญชีผู้ใช้', en: 'Activated user account' },
  USER_DEACTIVATED: { th: 'ระงับบัญชีผู้ใช้', en: 'Deactivated user account' },
  ADMIN_PASSWORD_RESET: { th: 'ผู้ดูแลระบบเปลี่ยนรหัสผ่านให้ผู้ใช้', en: 'Admin reset user password' },
  CLI_EMERGENCY_PASSWORD_RESET: {
    th: 'รีเซ็ตรหัสผ่านฉุกเฉินผ่าน Server CLI',
    en: 'Emergency CLI password reset',
  },
  CLI_ACCOUNT_UNLOCKED: { th: 'ปลดล็อกบัญชีผ่าน Server CLI', en: 'Account unlocked via CLI' },
  ROLE_CREATED: { th: 'สร้างบทบาท (Custom Role) ใหม่', en: 'Created custom role' },
  ROLE_PERMISSION_CHANGED: { th: 'แก้ไขสิทธิ์ของบทบาท', en: 'Updated role permissions' },
  ROLE_DELETED: { th: 'ลบบทบาท (Custom Role)', en: 'Deleted custom role' },
  AUTHZ_DENIED: { th: 'ถูกปฏิเสธสิทธิ์การเข้าถึง', en: 'Access denied' },
  WS_AUTHZ_DENIED: { th: 'ถูกปฏิเสธการเชื่อมต่อบอร์ดเรียลไทม์', en: 'WebSocket access denied' },
  PRIVILEGE_ESCALATION_ATTEMPT: {
    th: 'พยายามมอบสิทธิ์เกินระดับของตนเอง (ถูกบล็อก)',
    en: 'Blocked privilege escalation attempt',
  },
  TEAM_CREATED: { th: 'สร้างทีมใหม่', en: 'Created team' },
  TEAM_UPDATED: { th: 'แก้ไขข้อมูลทีม', en: 'Updated team' },
  TEAM_DELETED: { th: 'ลบทีม', en: 'Deleted team' },
  TEAM_MEMBER_ASSIGNED: { th: 'เพิ่ม/เปลี่ยนบทบาทสมาชิกในทีม', en: 'Assigned team member' },
  TEAM_MEMBER_REMOVED: { th: 'นำสมาชิกออกจากทีม', en: 'Removed team member' },
  PROJECT_CREATED: { th: 'เปิดโปรเจกต์ใหม่', en: 'Created project' },
  PROJECT_DELETED: { th: 'ลบโปรเจกต์', en: 'Deleted project' },
  PROJECT_TEAM_ADDED: { th: 'เพิ่มสมาชิกยกทีมเข้าโปรเจกต์', en: 'Added whole team to project' },
  PROJECT_INVITATION_SENT: { th: 'ส่งคำเชิญเข้าโปรเจกต์', en: 'Sent project invitation' },
  PROJECT_INVITATION_REVOKED: { th: 'ยกเลิกคำเชิญเข้าโปรเจกต์', en: 'Revoked project invitation' },
  BOARD_CONFIGURED: { th: 'ตั้งค่าคอลัมน์ / Swimlane บนบอร์ด', en: 'Configured Kanban board' },
  WORK_ITEM_CREATED: { th: 'สร้างการ์ดงานใหม่', en: 'Created work item' },
  WORK_ITEM_UPDATED: { th: 'แก้ไขรายละเอียดการ์ดงาน', en: 'Updated work item' },
  WORK_ITEM_MOVED: { th: 'ลากย้ายการ์ดบนบอร์ด', en: 'Moved Kanban card' },
  WORK_ITEM_MOVE_DENIED: { th: 'ไม่มีสิทธิ์ลากย้ายการ์ดงานนี้', en: 'Denied card move' },
  WORK_ITEM_DELETED: { th: 'ลบการ์ดงาน', en: 'Deleted work item' },
  WORK_ITEM_COMMENT_ADDED: { th: 'เพิ่มความคิดเห็นในการ์ดงาน', en: 'Added comment' },
  WORK_ITEM_REASSIGNED: { th: 'โอนงานให้สมาชิกคนอื่น', en: 'Reassigned work item' },
  WORK_ITEM_REASSIGN_DENIED: { th: 'ไม่มีสิทธิ์โอนงานนี้', en: 'Denied work item reassignment' },
  SPRINT_CREATED: { th: 'สร้าง Sprint ใหม่', en: 'Created sprint' },
  SPRINT_UPDATED: { th: 'แก้ไขวัน / ชื่อ / สถานะ Sprint', en: 'Updated sprint' },
  SPRINT_DELETED: { th: 'ลบ Sprint', en: 'Deleted sprint' },
  CAPACITY_UPDATED: { th: 'ปรับกำลังการผลิต (Capacity) สมาชิก', en: 'Updated member capacity' },
  CAPACITY_COPIED: { th: 'คัดลอก Capacity จาก Sprint ก่อน', en: 'Copied sprint capacity' },
  TEAM_DAY_OFF_ADDED: { th: 'เพิ่มวันหยุดทีมใน Sprint', en: 'Added team day off' },
  STORY_ATOMIC_SPRINT_MOVED: {
    th: 'ย้าย Story พร้อม Task ลูกข้าม Sprint',
    en: 'Moved Story & child tasks across sprint',
  },
};

const CATEGORY_LABELS: Record<string, { th: string; en: string; pill: string }> = {
  SECURITY: {
    th: 'ความปลอดภัย / ล็อกอิน',
    en: 'Security / Auth',
    pill: 'bg-cerulean-700 text-white dark:bg-cerulean-600 dark:text-white',
  },
  RBAC: {
    th: 'สิทธิ์และบทบาท',
    en: 'Roles & RBAC',
    pill: 'bg-zinc-200 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200',
  },
  PROJECT: {
    th: 'โปรเจกต์และทีม',
    en: 'Projects & Teams',
    pill: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  WORK_ITEM: {
    th: 'การ์ดงาน / บอร์ด',
    en: 'Work Items / Board',
    pill: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
  },
  SPRINT: {
    th: 'Sprint & Capacity',
    en: 'Sprint & Capacity',
    pill: 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  },
};

const RESOURCE_LABELS: Record<string, { th: string; en: string }> = {
  user: { th: 'บัญชีผู้ใช้', en: 'User' },
  session: { th: 'เซสชันล็อกอิน', en: 'Session' },
  role: { th: 'บทบาท (Role)', en: 'Role' },
  team: { th: 'ทีม', en: 'Team' },
  project: { th: 'โปรเจกต์', en: 'Project' },
  project_invitation: { th: 'คำเชิญเข้าโปรเจกต์', en: 'Invitation' },
  work_item: { th: 'การ์ดงาน', en: 'Work Item' },
  board: { th: 'บอร์ด Kanban', en: 'Board' },
  sprint_iteration: { th: 'รอบ Sprint', en: 'Sprint' },
  team_capacity: { th: 'กำลังการผลิตทีม', en: 'Capacity' },
  team_day_off: { th: 'วันหยุดทีม', en: 'Team Day Off' },
};

function buildReadableDetail(log: AuditLogRow, isTh: boolean): string {
  const after = log.afterState ?? {};
  const before = log.beforeState ?? {};
  const parts: string[] = [];

  if (typeof after.projectKey === 'string' && typeof after.name === 'string') {
    parts.push(`[${after.projectKey}] ${after.name}`);
  } else if (typeof before.projectKey === 'string' && typeof before.name === 'string') {
    parts.push(`[${before.projectKey}] ${before.name}`);
  } else if (typeof after.name === 'string') {
    parts.push(`"${after.name}"`);
  } else if (typeof before.name === 'string') {
    parts.push(`"${before.name}"`);
  }

  if (typeof after.title === 'string') {
    parts.push(`"${after.title}"`);
  } else if (typeof before.title === 'string') {
    parts.push(`"${before.title}"`);
  }

  if (typeof after.teamName === 'string') {
    parts.push(`${isTh ? 'ทีม' : 'Team'} "${after.teamName}"`);
  }

  if (typeof after.email === 'string') {
    parts.push(after.email);
  } else if (typeof after.targetEmail === 'string') {
    parts.push(after.targetEmail);
  }

  if (typeof after.startDate === 'string' && typeof after.endDate === 'string') {
    parts.push(`${after.startDate} → ${after.endDate}`);
  }

  if (typeof after.status === 'string') {
    parts.push(`${isTh ? 'สถานะ' : 'Status'}: ${after.status}`);
  }

  if (typeof after.addedCount === 'number') {
    parts.push(isTh ? `เพิ่มใหม่ ${after.addedCount} คน` : `Added ${after.addedCount}`);
  }

  if (typeof after.movedCount === 'number') {
    parts.push(isTh ? `ย้าย ${after.movedCount} รายการ` : `Moved ${after.movedCount} item(s)`);
  }

  if (typeof after.movedToBacklogCount === 'number' && after.movedToBacklogCount > 0) {
    parts.push(
      isTh
        ? `ย้ายกลับ Backlog ${after.movedToBacklogCount} รายการ`
        : `Returned ${after.movedToBacklogCount} to Backlog`,
    );
  }

  if (typeof after.failedAttempts === 'number') {
    parts.push(
      isTh ? `ลองผิดครั้งที่ ${after.failedAttempts}` : `Attempt #${after.failedAttempts}`,
    );
  }

  if (typeof after.permission === 'string') {
    parts.push(`${isTh ? 'สิทธิ์ที่ขาด' : 'Missing'}: ${after.permission}`);
  }

  if (typeof after.isActive === 'boolean') {
    parts.push(after.isActive ? (isTh ? 'เปิดใช้งาน' : 'Active') : isTh ? 'ระงับบัญชี' : 'Inactive');
  }

  if (parts.length === 0) {
    const resMeta = RESOURCE_LABELS[log.resourceType];
    const resLabel = resMeta ? (isTh ? resMeta.th : resMeta.en) : log.resourceType;
    return log.ipAddress ? `${resLabel} • IP ${log.ipAddress}` : resLabel;
  }

  return parts.join(' • ');
}

export function AdminAuditLogsPage() {
  const { t, i18n } = useTranslation();
  const isTh = i18n.language === 'th';

  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [selectedLog, setSelectedLog] = useState<AuditLogRow | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ logs: AuditLogRow[] }>('/api/v1/admin/audit-logs?limit=150');
      setLogs(res.logs);
    } catch {
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (severityFilter !== 'ALL' && log.severity !== severityFilter) return false;
      if (categoryFilter !== 'ALL' && log.eventCategory !== categoryFilter) return false;
      if (!q) return true;
      const actionMeta = ACTION_LABELS[log.action];
      const actionLabel = actionMeta ? `${actionMeta.th} ${actionMeta.en}` : '';
      const detail = buildReadableDetail(log, isTh);
      const haystack = `${log.actorName ?? ''} ${log.actorEmail ?? ''} ${log.action} ${actionLabel} ${detail} ${log.ipAddress ?? ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [logs, search, severityFilter, categoryFilter, isTh]);

  const alertCount = useMemo(() => logs.filter((l) => l.severity === 'ALERT').length, [logs]);
  const warnCount = useMemo(() => logs.filter((l) => l.severity === 'WARN').length, [logs]);

  function renderSeverityBadge(severity: string) {
    if (severity === 'ALERT') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-700 dark:bg-rose-950 dark:text-rose-300">
          <ShieldAlert className="h-3 w-3" />
          {isTh ? 'สำคัญ / เฝ้าระวัง' : 'ALERT'}
        </span>
      );
    }
    if (severity === 'WARN') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
          <AlertTriangle className="h-3 w-3" />
          {isTh ? 'เตือน' : 'WARN'}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
        <CheckCircle2 className="h-3 w-3" />
        {isTh ? 'ปกติ' : 'INFO'}
      </span>
    );
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      {/* Header */}
      <BlurFade delay={20} className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-[-0.025em] text-zinc-950 dark:text-white">
            {isTh ? 'ประวัติการใช้งานและความปลอดภัย (Audit Logs)' : t('nav.adminAudit')}
          </h1>
          <p className="mt-0.5 text-xs text-zinc-500">
            {isTh
              ? 'ตรวจสอบว่าใครทำอะไร เมื่อไหร่ และแจ้งเตือนเหตุการณ์สำคัญด้านความปลอดภัย (คลิกแต่ละแถวเพื่อดูรายละเอียดเต็ม)'
              : 'Track who performed what action and inspect security alerts (click any row for full details).'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadLogs()}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-200/90 bg-white px-3.5 text-xs font-semibold text-zinc-700 shadow-2xs transition hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          {isTh ? 'รีเฟรชข้อมูล' : 'Refresh'}
        </button>
      </BlurFade>

      {/* Interactive KPI Summary Bento Strip */}
      <BlurFade delay={55} className="grid gap-3 sm:grid-cols-3">
        <MagicCard
          onClick={() => setSeverityFilter('ALL')}
          className="cursor-pointer p-4"
          gradientColor="rgba(24, 24, 27, 0.06)"
        >
          <div className="text-xs font-medium text-zinc-500">
            {isTh ? 'เหตุการณ์ทั้งหมด' : 'Total Events'}
          </div>
          <div className="mt-1 text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
            <NumberTicker value={logs.length} />
          </div>
        </MagicCard>

        <MagicCard
          onClick={() => setSeverityFilter(severityFilter === 'ALERT' ? 'ALL' : 'ALERT')}
          className="cursor-pointer p-4"
          gradientColor="rgba(225, 29, 72, 0.1)"
        >
          <div className="text-xs font-medium text-zinc-500">
            {isTh ? 'สำคัญ / เฝ้าระวัง (ALERT)' : 'Security Alerts'}
          </div>
          <div className="mt-1 text-2xl font-bold tracking-tight text-rose-600 dark:text-rose-400">
            <NumberTicker value={alertCount} />
          </div>
        </MagicCard>

        <MagicCard
          onClick={() => setSeverityFilter(severityFilter === 'WARN' ? 'ALL' : 'WARN')}
          className="cursor-pointer p-4"
          gradientColor="rgba(245, 158, 11, 0.1)"
        >
          <div className="text-xs font-medium text-zinc-500">
            {isTh ? 'คำเตือน (WARN)' : 'Warnings'}
          </div>
          <div className="mt-1 text-2xl font-bold tracking-tight text-amber-600 dark:text-amber-400">
            <NumberTicker value={warnCount} />
          </div>
        </MagicCard>
      </BlurFade>

      {/* Quick Summary Pills + Filters */}
      <BlurFade delay={90}>
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isTh ? 'ค้นหาชื่อผู้ใช้ หรือเหตุการณ์...' : 'Search actor or event...'}
              className="h-9 w-56 rounded-xl border border-zinc-200 bg-zinc-50 pl-9 pr-3 text-xs text-zinc-950 focus:border-cerulean-600 focus:bg-white focus:outline-none sm:w-64 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-9 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-700 focus:border-cerulean-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:focus:border-cerulean-400"
          >
            <option value="ALL">{isTh ? 'ทุกหมวดหมู่' : 'All Categories'}</option>
            {Object.entries(CATEGORY_LABELS).map(([key, meta]) => (
              <option key={key} value={key}>
                {isTh ? meta.th : meta.en}
              </option>
            ))}
          </select>

          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="h-9 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-700 focus:border-cerulean-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:focus:border-cerulean-400"
          >
            <option value="ALL">{isTh ? 'ทุกระดับความสำคัญ' : 'All Severities'}</option>
            <option value="ALERT">{isTh ? 'สำคัญ / เฝ้าระวัง (ALERT)' : 'ALERT'}</option>
            <option value="WARN">{isTh ? 'เตือน (WARN)' : 'WARN'}</option>
            <option value="INFO">{isTh ? 'ปกติ (INFO)' : 'INFO'}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-zinc-100 px-2.5 py-1 font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
            {isTh ? `แสดง ${filteredLogs.length} รายการ` : `${filteredLogs.length} events`}
          </span>
          {alertCount > 0 && (
            <button
              type="button"
              onClick={() => setSeverityFilter(severityFilter === 'ALERT' ? 'ALL' : 'ALERT')}
              className="rounded-full bg-rose-100 px-2.5 py-1 font-bold text-rose-700 transition hover:bg-rose-200 dark:bg-rose-950 dark:text-rose-300"
            >
              {isTh ? `เฝ้าระวัง ${alertCount}` : `${alertCount} Alerts`}
            </button>
          )}
          {warnCount > 0 && (
            <button
              type="button"
              onClick={() => setSeverityFilter(severityFilter === 'WARN' ? 'ALL' : 'WARN')}
              className="rounded-full bg-amber-100 px-2.5 py-1 font-bold text-amber-800 transition hover:bg-amber-200 dark:bg-amber-950 dark:text-amber-300"
            >
              {isTh ? `เตือน ${warnCount}` : `${warnCount} Warnings`}
            </button>
          )}
        </div>
      </div>
      </BlurFade>

      {/* Human-Readable Audit Table */}
      <BlurFade delay={120}>
      <div className="surface-card overflow-hidden rounded-2xl">
        {filteredLogs.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-10 text-center text-xs text-zinc-400">
            <ScrollText className="h-7 w-7 text-zinc-300" />
            {isTh ? 'ไม่พบบันทึกเหตุการณ์ที่ตรงกับเงื่อนไข' : 'No matching audit logs found.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950">
                <tr>
                  <th className="whitespace-nowrap px-4 py-3">
                    {isTh ? 'วัน-เวลา' : 'Time'}
                  </th>
                  <th className="whitespace-nowrap px-4 py-3">
                    {isTh ? 'ผู้ดำเนินการ' : 'Actor'}
                  </th>
                  <th className="whitespace-nowrap px-4 py-3">
                    {isTh ? 'ระดับ' : 'Severity'}
                  </th>
                  <th className="whitespace-nowrap px-4 py-3">
                    {isTh ? 'เหตุการณ์ที่เกิดขึ้น' : 'Event'}
                  </th>
                  <th className="px-4 py-3">{isTh ? 'รายละเอียด' : 'Summary'}</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right">
                    {isTh ? 'ดูเพิ่ม' : 'Inspect'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {filteredLogs.map((log) => {
                  const actionMeta = ACTION_LABELS[log.action];
                  const catMeta = CATEGORY_LABELS[log.eventCategory];
                  const readableAction = actionMeta
                    ? isTh
                      ? actionMeta.th
                      : actionMeta.en
                    : log.action;
                  const detailSummary = buildReadableDetail(log, isTh);

                  return (
                    <tr
                      key={log.id}
                      onClick={() => setSelectedLog(log)}
                      className="cursor-pointer transition hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <div className="font-semibold text-zinc-950 dark:text-white">
                          {log.actorName ?? (isTh ? 'ระบบ (System)' : 'System')}
                        </div>
                        {log.actorEmail && (
                          <div className="text-[11px] text-zinc-400">{log.actorEmail}</div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {renderSeverityBadge(log.severity)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-zinc-950 dark:text-zinc-100">
                          {readableAction}
                        </div>
                        <span
                          className={`mt-1 inline-flex rounded px-1.5 py-0.5 text-[11px] font-medium ${
                            catMeta?.pill ??
                            'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'
                          }`}
                        >
                          {catMeta ? (isTh ? catMeta.th : catMeta.en) : log.eventCategory}
                        </span>
                      </td>
                      <td className="max-w-[280px] truncate px-4 py-3 text-zinc-600 dark:text-zinc-300">
                        {detailSummary}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <span className="inline-flex items-center gap-1 font-semibold text-zinc-900 dark:text-zinc-100">
                          <Eye className="h-3.5 w-3.5" />
                          {isTh ? 'รายละเอียด' : 'Details'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </BlurFade>

      {/* Centered Animated Audit Detail Popup */}
      {selectedLog && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedLog(null);
          }}
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-[2px]"
        >
          <div className="animate-modal-pop flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4 dark:border-zinc-800">
              <div className="flex items-center gap-2.5">
                <Info className="h-5 w-5 text-zinc-900 dark:text-zinc-100" />
                <div>
                  <h2 className="text-base font-bold text-zinc-950 dark:text-white">
                    {ACTION_LABELS[selectedLog.action]
                      ? isTh
                        ? ACTION_LABELS[selectedLog.action]!.th
                        : ACTION_LABELS[selectedLog.action]!.en
                      : selectedLog.action}
                  </h2>
                  <p className="text-xs text-zinc-500">
                    {new Date(selectedLog.createdAt).toLocaleString()}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-800/40">
                <div>
                  <div className="text-[11px] text-zinc-400">
                    {isTh ? 'ผู้ดำเนินการ' : 'Actor'}
                  </div>
                  <div className="mt-0.5 font-bold text-zinc-950 dark:text-white">
                    {selectedLog.actorName ?? 'ระบบ (System)'}
                  </div>
                  {selectedLog.actorEmail && (
                    <div className="text-[11px] text-zinc-500">{selectedLog.actorEmail}</div>
                  )}
                </div>
                <div>
                  <div className="text-[11px] text-zinc-400">
                    {isTh ? 'ระดับความสำคัญ' : 'Severity'}
                  </div>
                  <div className="mt-1">{renderSeverityBadge(selectedLog.severity)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-zinc-400">
                    {isTh ? 'ประเภทข้อมูลที่เกี่ยวข้อง' : 'Resource'}
                  </div>
                  <div className="mt-0.5 font-semibold text-zinc-800 dark:text-zinc-200">
                    {RESOURCE_LABELS[selectedLog.resourceType]
                      ? isTh
                        ? RESOURCE_LABELS[selectedLog.resourceType]!.th
                        : RESOURCE_LABELS[selectedLog.resourceType]!.en
                      : selectedLog.resourceType}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-zinc-400">IP Address</div>
                  <div className="mt-0.5 font-mono text-zinc-700 dark:text-zinc-200">
                    {selectedLog.ipAddress || '—'}
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-1 text-xs font-bold text-zinc-700 dark:text-zinc-200">
                  {isTh ? 'สรุปรายละเอียด' : 'Summary'}
                </div>
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 font-medium text-zinc-900 dark:border-zinc-800 dark:bg-zinc-800/60 dark:text-zinc-100">
                  {buildReadableDetail(selectedLog, isTh)}
                </div>
              </div>

              {(selectedLog.beforeState || selectedLog.afterState) && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {selectedLog.beforeState && (
                    <div>
                      <div className="mb-1 text-[11px] font-semibold text-zinc-500">
                        {isTh ? 'ข้อมูลก่อนเปลี่ยนแปลง' : 'Before'}
                      </div>
                      <pre className="max-h-40 overflow-auto rounded-lg bg-zinc-950 p-3 font-mono text-[11px] text-zinc-200">
                        {JSON.stringify(selectedLog.beforeState, null, 2)}
                      </pre>
                    </div>
                  )}
                  {selectedLog.afterState && (
                    <div>
                      <div className="mb-1 text-[11px] font-semibold text-zinc-500">
                        {isTh ? 'ข้อมูลหลังเปลี่ยนแปลง' : 'After'}
                      </div>
                      <pre className="max-h-40 overflow-auto rounded-lg bg-zinc-950 p-3 font-mono text-[11px] text-emerald-300">
                        {JSON.stringify(selectedLog.afterState, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-lg border border-zinc-200 px-3 py-2 font-mono text-[11px] text-zinc-400 dark:border-zinc-800">
                Action Code: {selectedLog.action} • Correlation ID: {selectedLog.correlationId}
              </div>
            </div>

            <div className="flex justify-end border-t border-zinc-200 bg-zinc-50/80 px-6 py-3 dark:border-zinc-800 dark:bg-zinc-900/80">
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="h-9 rounded-xl bg-cerulean-600 px-4 text-xs font-semibold text-white hover:bg-cerulean-700 dark:bg-cerulean-600 dark:hover:bg-cerulean-500"
              >
                {isTh ? 'ปิดหน้าต่าง' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
