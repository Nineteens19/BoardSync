import { PERMISSION_KEYS, type PermissionKey, type VisibilityScope } from '@boardsync/shared';
import {
  BarChart3,
  CheckCircle2,
  Eye,
  FolderKanban,
  Info,
  Kanban,
  ListChecks,
  Lock,
  Plus,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, apiRequest } from '../../lib/api-client.js';
import { toast } from '../../stores/toast.store.js';

interface RoleRow {
  id: string;
  name: string;
  description: string;
  scopeType: 'GLOBAL' | 'PROJECT';
  visibilityScope: Exclude<VisibilityScope, 'NONE'>;
  isSystem: boolean;
  permissions: PermissionKey[];
  assignedMemberCount: number;
}

interface PermissionMeta {
  key: PermissionKey;
  titleTh: string;
  descTh: string;
  titleEn: string;
  descEn: string;
  highRisk?: boolean;
}

interface PermissionGroupDef {
  id: string;
  titleTh: string;
  subtitleTh: string;
  titleEn: string;
  subtitleEn: string;
  icon: ReactNode;
  accentClass: string;
  items: PermissionMeta[];
}

const VISIBILITY_INFO: Record<
  Exclude<VisibilityScope, 'NONE'>,
  {
    badgeTh: string;
    badgeEn: string;
    titleTh: string;
    titleEn: string;
    descTh: string;
    descEn: string;
    pillClass: string;
  }
> = {
  OWN_ONLY: {
    badgeTh: 'เฉพาะงานของตนเอง',
    badgeEn: 'Own Work Only',
    titleTh: 'เห็นเฉพาะงานที่ได้รับมอบหมายให้ตนเอง',
    titleEn: 'See only work items assigned to self',
    descTh:
      'เหมาะสำหรับสมาชิกทั่วไปหรือ Outsource ที่ต้องการโฟกัสเฉพาะการ์ดงานของตัวเองโดยไม่เห็นงานของคนอื่นในทีม',
    descEn:
      'Best for individual contributors or external contractors who should only view their own assigned items.',
    pillClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
  TEAM_ONLY: {
    badgeTh: 'ทั้งทีม / โปรเจกต์ที่สังกัด',
    badgeEn: 'Team / Project Scope',
    titleTh: 'เห็นงานทั้งหมดของทีมในโปรเจกต์ที่สังกัด',
    titleEn: 'See all items within assigned projects',
    descTh:
      'เหมาะสำหรับ Developer, QA, Scrum Master หรือ Project Manager ที่ต้องเห็นบอร์ด Kanban และภาระงานร่วมกันทั้งทีม',
    descEn:
      'Best for developers, QA, Scrum Masters, and project leads collaborating across a project board.',
    pillClass: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
  },
  ALL_TEAMS: {
    badgeTh: 'ภาพรวมข้ามทุกทีมในองค์กร',
    badgeEn: 'Cross-Team Organization',
    titleTh: 'เห็นภาพรวมความคืบหน้าข้ามทุกทีมและทุกโปรเจกต์',
    titleEn: 'See organization-wide progress across all teams',
    descTh:
      'เหมาะสำหรับผู้บริหาร (Executive) หรือผู้ดูแลระบบ (Admin) ที่ต้องติดตาม Portfolio Rollup และสถานะทุกโปรเจกต์',
    descEn:
      'Best for executives and system administrators monitoring portfolio progress across every team.',
    pillClass: 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  },
};

const PERMISSION_GROUPS: PermissionGroupDef[] = [
  {
    id: 'projects',
    titleTh: '1. โปรเจกต์และสมาชิก',
    subtitleTh: 'ควบคุมการเข้าถึง การเปิดโปรเจกต์ใหม่ และการเชิญคนเข้าทีม',
    titleEn: '1. Projects & Members',
    subtitleEn: 'Control project access, creation, settings, and team membership',
    icon: <FolderKanban className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />,
    accentClass: 'bg-indigo-50 dark:bg-indigo-950/50',
    items: [
      {
        key: 'project.read',
        titleTh: 'เข้าดูข้อมูลโปรเจกต์',
        descTh: 'เปิดดูหน้าโปรเจกต์ บอร์ด Backlog และข้อมูลพื้นฐานของโปรเจกต์ที่สังกัดได้',
        titleEn: 'View Project',
        descEn: 'Open project pages, boards, backlog, and project overview.',
      },
      {
        key: 'project.create',
        titleTh: 'สร้างโปรเจกต์ใหม่',
        descTh: 'เปิดโปรเจกต์ใหม่ภายใต้ทีมพร้อมสร้างคอลัมน์บอร์ดเริ่มต้น',
        titleEn: 'Create Project',
        descEn: 'Create new projects within a team with default board setup.',
      },
      {
        key: 'project.manage',
        titleTh: 'แก้ไขตั้งค่าโปรเจกต์',
        descTh: 'แก้ชื่อ รายละเอียด รหัสโปรเจกต์ และตั้งค่า Bug Mode',
        titleEn: 'Manage Project Settings',
        descEn: 'Edit project metadata, description, and default bug level.',
      },
      {
        key: 'project.delete',
        titleTh: 'ลบโปรเจกต์',
        descTh: 'ลบหรือปิดโปรเจกต์ออกจากระบบ (ควรจำกัดเฉพาะผู้ดูแล)',
        titleEn: 'Delete Project',
        descEn: 'Archive or delete a project (recommended for admins only).',
        highRisk: true,
      },
      {
        key: 'project.invite_member',
        titleTh: 'เชิญสมาชิกเข้าโปรเจกต์',
        descTh: 'ส่งคำเชิญพนักงานเข้ามาร่วมโปรเจกต์และกำหนดบทบาท (ไม่เกินสิทธิ์ตนเอง)',
        titleEn: 'Invite Project Members',
        descEn: 'Invite users to a project with roles equal or lower than own privileges.',
      },
      {
        key: 'project.manage_members',
        titleTh: 'จัดการสมาชิกในโปรเจกต์',
        descTh: 'เปลี่ยนบทบาท ยกเลิกคำเชิญ หรือนำสมาชิกออกจากโปรเจกต์',
        titleEn: 'Manage Project Members',
        descEn: 'Update member roles, revoke invitations, or remove project members.',
      },
    ],
  },
  {
    id: 'work_items',
    titleTh: '2. การจัดการงานและการ์ดบนบอร์ด (Work Items)',
    subtitleTh: 'กำหนดว่าใครสร้าง แก้ไข ลากการ์ด โอนงาน หรือลบงานระดับไหนได้บ้าง',
    titleEn: '2. Work Items & Kanban Cards',
    subtitleEn: 'Control creating, editing, dragging, reassigning, and deleting work items',
    icon: <ListChecks className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />,
    accentClass: 'bg-emerald-50 dark:bg-emerald-950/50',
    items: [
      {
        key: 'work_item.read',
        titleTh: 'ดูรายการงานและรายละเอียด',
        descTh: 'อ่านข้อมูลการ์ดงาน โครงสร้าง Backlog และประวัติการแก้ไขทั้งหมดตามขอบเขตการมองเห็น',
        titleEn: 'View Work Items',
        descEn: 'Read card details, backlog hierarchy, and field change history.',
      },
      {
        key: 'work_item.create_task',
        titleTh: 'สร้าง Task และ Bug ย่อย',
        descTh: 'แตกงานย่อย (Task) ใต้ Story และแจ้ง Bug ระดับ Task ได้',
        titleEn: 'Create Tasks & Task-level Bugs',
        descEn: 'Split tasks under stories and log task-level bugs.',
      },
      {
        key: 'work_item.create_story',
        titleTh: 'สร้าง User Story',
        descTh: 'เพิ่ม Story ใหม่ใน Backlog และกำหนด Story Points รวมถึง Bug ระดับ Story',
        titleEn: 'Create User Stories',
        descEn: 'Add user stories, set story points, and log story-level bugs.',
      },
      {
        key: 'work_item.create_feature_epic',
        titleTh: 'สร้าง Epic และ Feature',
        descTh: 'วางโครงสร้างงานระดับบนสุด (Epic / Feature) สำหรับแผนงานหลักของโปรเจกต์',
        titleEn: 'Create Epics & Features',
        descEn: 'Create top-level Epic and Feature roadmap containers.',
      },
      {
        key: 'work_item.edit_own',
        titleTh: 'แก้ไขงานของตนเอง',
        descTh: 'แก้ไขรายละเอียด อัปเดตชั่วโมงทำไปแล้ว/คงเหลือ และวันกำหนดส่งเฉพาะงานที่รับผิดชอบ',
        titleEn: 'Edit Own Work Items',
        descEn: 'Update fields, effort hours, and due dates on assigned items.',
      },
      {
        key: 'work_item.edit_team',
        titleTh: 'แก้ไขงานของทุกคนในทีม',
        descTh: 'แก้ไขข้อมูล ประมาณการเวลา และสถานะของงานสมาชิกคนอื่นในโปรเจกต์ได้',
        titleEn: 'Edit Team Work Items',
        descEn: 'Edit details, estimates, and states for any work item in the project.',
      },
      {
        key: 'work_item.move_own',
        titleTh: 'ลากย้ายการ์ดงานของตนเอง',
        descTh: 'ลากเปลี่ยนคอลัมน์หรือจัดลำดับเฉพาะการ์ดงานที่ตนเองรับผิดชอบบนบอร์ด 2 มิติ',
        titleEn: 'Move Own Cards',
        descEn: 'Drag and reorder own assigned cards across Kanban columns.',
      },
      {
        key: 'work_item.move_team',
        titleTh: 'ลากย้ายการ์ดงานทั้งทีม',
        descTh: 'ลากเปลี่ยนคอลัมน์ เปลี่ยน Swimlane และจัดลำดับการ์ดของสมาชิกทุกคนบนบอร์ดได้',
        titleEn: 'Move Team Cards',
        descEn: 'Drag, reprioritize, and change swimlanes for any card on the board.',
      },
      {
        key: 'work_item.reassign',
        titleTh: 'โอนงานให้สมาชิกคนอื่น',
        descTh: 'เปลี่ยนผู้รับผิดชอบงาน หรือลาก Task ไปวางบนแถบ Capacity Bar ของเพื่อนร่วมทีม',
        titleEn: 'Reassign Work Items',
        descEn: 'Assign or transfer work items between project members.',
      },
      {
        key: 'work_item.comment',
        titleTh: 'แสดงความคิดเห็นในงาน',
        descTh: 'พิมพ์ข้อความสื่อสารและอัปเดตความคืบหน้าในแท็บสนทนา (Discussion)',
        titleEn: 'Comment on Work Items',
        descEn: 'Post updates and discussions inside work item drawers.',
      },
      {
        key: 'work_item.delete_own',
        titleTh: 'ลบงานของตนเอง',
        descTh: 'ลบการ์ดงานที่ตนเองสร้างหรือรับผิดชอบอยู่ (Soft Delete)',
        titleEn: 'Delete Own Work Items',
        descEn: 'Soft-delete work items owned or created by self.',
      },
      {
        key: 'work_item.delete_team',
        titleTh: 'ลบงานของคนอื่นในทีม',
        descTh: 'ลบ Work Item ใดก็ได้ในโปรเจกต์ (เหมาะสำหรับหัวหน้าทีมหรือ PM)',
        titleEn: 'Delete Team Work Items',
        descEn: 'Soft-delete any work item in the project.',
        highRisk: true,
      },
    ],
  },
  {
    id: 'board_sprint',
    titleTh: '3. บอร์ด Kanban, Sprint และกำลังการผลิต (Capacity)',
    subtitleTh: 'ตั้งค่าโครงสร้างบอร์ด วางแผนรอบ Sprint และคำนวณชั่วโมงทำงานของทีม',
    titleEn: '3. Board, Sprint & Capacity',
    subtitleEn: 'Configure Kanban structure, plan sprints, and balance team capacity',
    icon: <Kanban className="h-4 w-4 text-sky-600 dark:text-sky-400" />,
    accentClass: 'bg-sky-50 dark:bg-sky-950/50',
    items: [
      {
        key: 'board.configure',
        titleTh: 'ตั้งค่าคอลัมน์และ Swimlane',
        descTh: 'เพิ่ม/เปลี่ยนชื่อคอลัมน์ กำหนด Soft WIP Limit และเพิ่มแถว Swimlane บนบอร์ด',
        titleEn: 'Configure Board Columns & Swimlanes',
        descEn: 'Customize board columns, WIP limits, and custom swimlanes.',
      },
      {
        key: 'sprint.manage',
        titleTh: 'สร้างและจัดการ Sprint',
        descTh: 'สร้าง Sprint ใหม่ กำหนดช่วงวันที่ และดึง/ย้าย Story พร้อม Task ลูกข้าม Sprint',
        titleEn: 'Manage Sprints',
        descEn: 'Create sprints, set sprint dates, and move stories atomically across sprints.',
      },
      {
        key: 'capacity.manage_own_days_off',
        titleTh: 'แจ้งวันลา / วันหยุดส่วนตัว',
        descTh: 'ระบุวันหยุดของตนเองใน Sprint เพื่อให้ระบบหักชั่วโมงทำงานอัตโนมัติ',
        titleEn: 'Manage Own Days Off',
        descEn: 'Record personal leave dates within a sprint to adjust net capacity.',
      },
      {
        key: 'capacity.manage_team',
        titleTh: 'จัดการ Capacity และวันหยุดทั้งทีม',
        descTh: 'กำหนดชั่วโมงทำงาน/วัน ของสมาชิกทุกคน คัดลอก Capacity จาก Sprint ก่อน และตั้งวันหยุดทีม',
        titleEn: 'Manage Team Capacity',
        descEn: 'Set daily hours for all members, copy previous capacity, and set team holidays.',
      },
    ],
  },
  {
    id: 'analytics',
    titleTh: '4. รายงานและกราฟติดตามผล (Analytics)',
    subtitleTh: 'ดูกราฟวัดความเร็วทีมและภาพรวมระดับผู้บริหาร',
    titleEn: '4. Analytics & Executive Reporting',
    subtitleEn: 'View sprint progress charts and cross-project rollups',
    icon: <BarChart3 className="h-4 w-4 text-violet-600 dark:text-violet-400" />,
    accentClass: 'bg-violet-50 dark:bg-violet-950/50',
    items: [
      {
        key: 'analytics.view_team',
        titleTh: 'ดูกราฟทีม (Burndown & Velocity)',
        descTh: 'เปิดดูกราฟ Sprint Burndown/Burnup และความเร็วการปิดงาน (Velocity) ของโปรเจกต์',
        titleEn: 'View Team Analytics',
        descEn: 'View Sprint Burndown, Burnup, and Team Velocity charts.',
      },
      {
        key: 'analytics.view_portfolio',
        titleTh: 'ดูภาพรวม Portfolio ข้ามทุกโปรเจกต์',
        descTh: 'เห็นตารางความคืบหน้า Epic → Feature → Story รวมทุกโปรเจกต์ในองค์กร',
        titleEn: 'View Cross-Project Portfolio Rollup',
        descEn: 'Access executive portfolio rollup across all organization projects.',
      },
    ],
  },
  {
    id: 'admin',
    titleTh: '5. ผู้ดูแลระบบระดับองค์กร (System Admin)',
    subtitleTh: 'สิทธิ์ขั้นสูงสำหรับจัดการบัญชีผู้ใช้ ทีม สิทธิ์ และตรวจสอบความปลอดภัย',
    titleEn: '5. System Administration',
    subtitleEn: 'High-privilege organization controls for users, teams, roles, and audit logs',
    icon: <Shield className="h-4 w-4 text-rose-600 dark:text-rose-400" />,
    accentClass: 'bg-rose-50 dark:bg-rose-950/50',
    items: [
      {
        key: 'admin.manage_users',
        titleTh: 'จัดการบัญชีผู้ใช้ทั้งหมด',
        descTh: 'สร้างบัญชีพนักงานใหม่ และเปิด/ปิดสิทธิ์การเข้าสู่ระบบของผู้ใช้',
        titleEn: 'Manage Users',
        descEn: 'Provision new user accounts and activate or deactivate users.',
        highRisk: true,
      },
      {
        key: 'admin.manage_teams',
        titleTh: 'จัดการโครงสร้างทีม',
        descTh: 'สร้าง แก้ไข และดูแลรายชื่อทีมทั้งหมดในองค์กร',
        titleEn: 'Manage Teams',
        descEn: 'Create and organize teams across the organization.',
        highRisk: true,
      },
      {
        key: 'admin.manage_roles',
        titleTh: 'จัดการ Role และสิทธิ์ (หน้านี้)',
        descTh: 'สร้าง แก้ไข และลบ Custom Role รวมถึงกำหนดสิทธิ์ของแต่ละบทบาท',
        titleEn: 'Manage Roles & Permissions',
        descEn: 'Create, edit, and delete custom roles and permission matrices.',
        highRisk: true,
      },
      {
        key: 'admin.view_audit_logs',
        titleTh: 'ดูประวัติความปลอดภัย (Audit Logs)',
        descTh: 'ตรวจสอบบันทึกการเข้าสู่ระบบ การเปลี่ยนสิทธิ์ และเหตุการณ์สำคัญในระบบ',
        titleEn: 'View Audit Logs',
        descEn: 'Inspect security events, login activity, and administrative audit trails.',
        highRisk: true,
      },
    ],
  },
];

export function CustomRolesMatrixPage() {
  const { t, i18n } = useTranslation();
  const isTh = i18n.language === 'th';

  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [selectedRole, setSelectedRole] = useState<RoleRow | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [showTechKeys, setShowTechKeys] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [scopeType, setScopeType] = useState<'GLOBAL' | 'PROJECT'>('PROJECT');
  const [visibilityScope, setVisibilityScope] =
    useState<Exclude<VisibilityScope, 'NONE'>>('TEAM_ONLY');
  const [selectedPerms, setSelectedPerms] = useState<Set<PermissionKey>>(
    new Set([
      'project.read',
      'work_item.read',
      'work_item.create_task',
      'work_item.edit_own',
      'work_item.move_own',
      'work_item.comment',
    ]),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const applyRoleToForm = useCallback((role: RoleRow) => {
    setIsCreating(false);
    setSelectedRole(role);
    setName(role.name);
    setDescription(role.description ?? '');
    setScopeType(role.scopeType);
    setVisibilityScope(role.visibilityScope);
    setSelectedPerms(new Set(role.permissions));
  }, []);

  const loadRoles = useCallback(
    async (keepRoleId?: string) => {
      const res = await apiRequest<{ roles: RoleRow[] }>('/api/v1/roles');
      setRoles(res.roles);
      if (keepRoleId) {
        const refreshed = res.roles.find((r) => r.id === keepRoleId);
        if (refreshed) {
          applyRoleToForm(refreshed);
          return;
        }
      }
      if (!isCreating && !selectedRole && res.roles[0]) {
        applyRoleToForm(res.roles[0]);
      }
    },
    [applyRoleToForm, isCreating, selectedRole],
  );

  useEffect(() => {
    void loadRoles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startEdit = (role: RoleRow) => {
    applyRoleToForm(role);
    setError(null);
    setNotice(null);
  };

  const startCreate = () => {
    setIsCreating(true);
    setSelectedRole(null);
    setName('');
    setDescription('');
    setScopeType('PROJECT');
    setVisibilityScope('OWN_ONLY');
    setSelectedPerms(
      new Set([
        'project.read',
        'work_item.read',
        'work_item.create_task',
        'work_item.edit_own',
        'work_item.move_own',
        'work_item.comment',
      ]),
    );
    setError(null);
    setNotice(null);
  };

  const togglePerm = (perm: PermissionKey) => {
    setSelectedPerms((prev) => {
      const next = new Set(prev);
      if (next.has(perm)) next.delete(perm);
      else next.add(perm);
      return next;
    });
  };

  const toggleGroupAll = (groupKeys: PermissionKey[]) => {
    setSelectedPerms((prev) => {
      const next = new Set(prev);
      const allSelected = groupKeys.every((k) => next.has(k));
      for (const k of groupKeys) {
        if (allSelected) next.delete(k);
        else next.add(k);
      }
      return next;
    });
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    const permissions = PERMISSION_KEYS.filter((p) => selectedPerms.has(p));
    try {
      if (isCreating) {
        const created = await apiRequest<{ role?: RoleRow }>('/api/v1/roles', {
          method: 'POST',
          body: JSON.stringify({ name, description, scopeType, visibilityScope, permissions }),
        });
        const okMsg = isTh
          ? `สร้างบทบาท "${name}" เรียบร้อยแล้ว`
          : `Custom role "${name}" created.`;
        setNotice(okMsg);
        toast.success(okMsg);
        await loadRoles(created.role?.id);
      } else if (selectedRole) {
        await apiRequest(`/api/v1/roles/${selectedRole.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ name, description, visibilityScope, permissions }),
        });
        const okMsg = isTh
          ? `บันทึกการตั้งค่าสิทธิ์ของ "${name}" เรียบร้อยแล้ว`
          : `Updated permissions for "${name}".`;
        setNotice(okMsg);
        toast.success(okMsg);
        await loadRoles(selectedRole.id);
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to save role.';
      setError(msg);
      toast.error(isTh ? 'บันทึกบทบาทไม่สำเร็จ' : 'Failed to save role', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (roleId: string) => {
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/api/v1/roles/${roleId}`, { method: 'DELETE' });
      setSelectedRole(null);
      setIsCreating(false);
      const okMsg = isTh ? 'ลบบทบาทเรียบร้อยแล้ว' : 'Role deleted.';
      setNotice(okMsg);
      toast.success(okMsg);
      await loadRoles();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to delete role.';
      setError(msg);
      toast.error(isTh ? 'ลบบทบาทไม่สำเร็จ' : 'Unable to delete role', msg);
    }
  };

  const activeVis = VISIBILITY_INFO[visibilityScope];
  const selectedCount = useMemo(
    () => PERMISSION_KEYS.filter((k) => selectedPerms.has(k)).length,
    [selectedPerms],
  );

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t('rbac.title')}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            {isTh
              ? 'กำหนดบทบาท ขอบเขตการมองเห็น และสิทธิ์การทำงานของแต่ละตำแหน่งด้วยคำอธิบายที่เข้าใจง่าย'
              : 'Configure role visibility scopes and granular capabilities with plain-language descriptions.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 shadow-2xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
            <input
              type="checkbox"
              checked={showTechKeys}
              onChange={(e) => setShowTechKeys(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            {isTh ? 'แสดงรหัสสิทธิ์ (Code)' : 'Show technical keys'}
          </label>

          <button
            data-testid="role-create-button"
            type="button"
            onClick={startCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            {t('rbac.createRole')}
          </button>
        </div>
      </div>

      {/* Main 2-Column Responsive Workspace */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left Column: Role Directory (4 cols) */}
        <div className="space-y-2.5 lg:col-span-4">
          <div className="flex items-center justify-between px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <span>{isTh ? `บทบาททั้งหมด (${roles.length})` : `All Roles (${roles.length})`}</span>
            <span>{isTh ? 'คลิกเพื่อแก้ไข' : 'Click to edit'}</span>
          </div>

          <div className="space-y-2">
            {roles.map((r) => {
              const vis = VISIBILITY_INFO[r.visibilityScope];
              const isSelected = !isCreating && selectedRole?.id === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => startEdit(r)}
                  className={`w-full rounded-xl border p-4 text-left transition ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/60 shadow-2xs ring-1 ring-indigo-500/20 dark:border-indigo-500 dark:bg-indigo-950/40'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                          {r.name}
                        </span>
                      </div>
                      {r.description && (
                        <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                          {r.description}
                        </p>
                      )}
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        r.isSystem
                          ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                      }`}
                    >
                      {r.isSystem ? t('rbac.systemBadge') : t('rbac.customBadge')}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] dark:border-slate-800">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium ${vis.pillClass}`}
                    >
                      <Eye className="h-3 w-3 shrink-0" />
                      {isTh ? vis.badgeTh : vis.badgeEn}
                    </span>
                    <div className="flex items-center gap-2.5 text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3 w-3" />
                        {r.assignedMemberCount}
                      </span>
                      <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                        {r.permissions.length}/{PERMISSION_KEYS.length}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Column: Visual Permission Matrix Editor (8 cols) */}
        <div className="lg:col-span-8">
          {isCreating || selectedRole ? (
            <form
              onSubmit={(e) => void handleSave(e)}
              className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
            >
              {/* Editor Top Summary Banner */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/90 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/50">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      {isCreating
                        ? isTh
                          ? 'สร้าง Custom Role ใหม่'
                          : 'New Custom Role'
                        : selectedRole?.name}
                    </span>
                    <span className="rounded-md bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 shadow-2xs dark:bg-slate-900 dark:text-slate-300">
                      {scopeType === 'GLOBAL'
                        ? isTh
                          ? 'ระดับองค์กร (Global)'
                          : 'Global Scope'
                        : isTh
                          ? 'ระดับโปรเจกต์ (Project)'
                          : 'Project Scope'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {isTh
                      ? `เปิดใช้งานแล้ว ${selectedCount} จากทั้งหมด ${PERMISSION_KEYS.length} สิทธิ์`
                      : `${selectedCount} of ${PERMISSION_KEYS.length} permissions enabled`}
                  </p>
                </div>

                {selectedRole?.isSystem && (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300">
                    <Lock className="h-3 w-3" />
                    {isTh
                      ? 'System Role: แก้สิทธิ์ได้ แต่เปลี่ยนชื่อหรือลบไม่ได้'
                      : 'System Role: name locked, permissions editable'}
                  </span>
                )}
              </div>

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                  {error}
                </div>
              )}
              {notice && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  {notice}
                </div>
              )}

              {/* Role Identity & Scope Fields */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {t('rbac.roleName')}
                  </label>
                  <input
                    data-testid="role-name-input"
                    type="text"
                    required
                    disabled={selectedRole?.isSystem ?? false}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={isTh ? 'เช่น QA Lead, Frontend Dev, Product Owner' : 'e.g. QA Lead'}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {t('rbac.visibilityScope')}
                  </label>
                  <select
                    data-testid="role-visibility-select"
                    value={visibilityScope}
                    onChange={(e) =>
                      setVisibilityScope(e.target.value as Exclude<VisibilityScope, 'NONE'>)
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="OWN_ONLY">{t('rbac.vis_OWN_ONLY')}</option>
                    <option value="TEAM_ONLY">{t('rbac.vis_TEAM_ONLY')}</option>
                    <option value="ALL_TEAMS">{t('rbac.vis_ALL_TEAMS')}</option>
                  </select>
                </div>

                <div className={isCreating ? '' : 'md:col-span-2'}>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {isTh ? 'คำอธิบายหน้าที่ของบทบาทนี้' : 'Role Description'}
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={
                      isTh
                        ? 'เช่น ดูแลการทดสอบ แจ้ง Bug และติดตามงานร่วมกับทีมพัฒนา'
                        : 'e.g. Manages QA testing, bug triage, and team collaboration'
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                {isCreating && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {t('rbac.scopeType')}
                    </label>
                    <select
                      value={scopeType}
                      onChange={(e) => setScopeType(e.target.value as 'GLOBAL' | 'PROJECT')}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      <option value="PROJECT">
                        {isTh
                          ? 'PROJECT — ใช้กำหนดบทบาทภายในแต่ละโปรเจกต์'
                          : 'PROJECT — Assigned per project'}
                      </option>
                      <option value="GLOBAL">
                        {isTh
                          ? 'GLOBAL — ใช้ได้ทั่วทั้งระบบ (ระดับองค์กร)'
                          : 'GLOBAL — Organization-wide role'}
                      </option>
                    </select>
                  </div>
                )}
              </div>

              {/* Live Visibility Explanation Box */}
              <div className="flex items-start gap-3 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3.5 text-xs dark:border-indigo-900/60 dark:bg-indigo-950/30">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                <div>
                  <div className="font-bold text-indigo-950 dark:text-indigo-200">
                    {isTh ? `ขอบเขตการมองเห็น: ${activeVis.titleTh}` : activeVis.titleEn}
                  </div>
                  <p className="mt-0.5 leading-relaxed text-indigo-800/80 dark:text-indigo-300/80">
                    {isTh ? activeVis.descTh : activeVis.descEn}
                  </p>
                </div>
              </div>

              {/* Grouped Visual Permission Cards */}
              <div className="space-y-5 border-t border-slate-200 pt-5 dark:border-slate-800">
                {PERMISSION_GROUPS.map((group) => {
                  const groupKeys = group.items.map((i) => i.key);
                  const checkedInGroup = groupKeys.filter((k) => selectedPerms.has(k)).length;
                  const allChecked = checkedInGroup === groupKeys.length;

                  return (
                    <div
                      key={group.id}
                      className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800"
                    >
                      {/* Group Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/40">
                        <div className="flex items-center gap-2.5">
                          <div className={`rounded-lg p-1.5 ${group.accentClass}`}>
                            {group.icon}
                          </div>
                          <div>
                            <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                              {isTh ? group.titleTh : group.titleEn}
                            </h3>
                            <p className="text-[11px] text-slate-500">
                              {isTh ? group.subtitleTh : group.subtitleEn}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5">
                          <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-600 shadow-2xs dark:bg-slate-900 dark:text-slate-300">
                            {checkedInGroup}/{groupKeys.length}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleGroupAll(groupKeys)}
                            className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-600 transition hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-900 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
                          >
                            {allChecked
                              ? isTh
                                ? 'ยกเลิกทั้งหมวด'
                                : 'Clear all'
                              : isTh
                                ? 'เลือกทั้งหมวด'
                                : 'Select all'}
                          </button>
                        </div>
                      </div>

                      {/* Permission Item Cards */}
                      <div className="grid grid-cols-1 gap-2.5 p-3.5 md:grid-cols-2">
                        {group.items.map((perm) => {
                          const isChecked = selectedPerms.has(perm.key);
                          return (
                            <label
                              key={perm.key}
                              className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${
                                isChecked
                                  ? perm.highRisk
                                    ? 'border-rose-300 bg-rose-50/50 dark:border-rose-800 dark:bg-rose-950/30'
                                    : 'border-indigo-300 bg-indigo-50/40 dark:border-indigo-800 dark:bg-indigo-950/30'
                                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                              }`}
                            >
                              <input
                                data-testid="role-permission-checkbox"
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => togglePerm(perm.key)}
                                className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                                    {isTh ? perm.titleTh : perm.titleEn}
                                  </span>
                                  {perm.highRisk && (
                                    <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-bold uppercase text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                                      {isTh ? 'สิทธิ์สูง' : 'High'}
                                    </span>
                                  )}
                                </div>
                                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                                  {isTh ? perm.descTh : perm.descEn}
                                </p>
                                {showTechKeys && (
                                  <div className="mt-1 font-mono text-[11px] text-slate-400">
                                    {perm.key}
                                  </div>
                                )}
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Sticky-feel Footer Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                {selectedRole && !selectedRole.isSystem ? (
                  <button
                    type="button"
                    onClick={() => void handleDelete(selectedRole.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3.5 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t('app.delete')}
                  </button>
                ) : (
                  <div className="text-[11px] text-slate-400">
                    {isTh
                      ? 'การเปลี่ยนสิทธิ์จะมีผลทันทีกับผู้ใช้งานบทบาทนี้'
                      : 'Permission updates apply immediately to assigned members.'}
                  </div>
                )}

                <button
                  data-testid="role-save-button"
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-indigo-600 px-5 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-700 disabled:opacity-50"
                >
                  {saving ? '...' : t('app.save')}
                </button>
              </div>
            </form>
          ) : (
            <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900">
              <Shield className="h-8 w-8 text-slate-300" />
              <div>
                {isTh
                  ? 'เลือกบทบาททางด้านซ้ายเพื่อดูหรือปรับสิทธิ์ หรือกดสร้าง Custom Role ใหม่'
                  : 'Select a role on the left to inspect permissions or create a new Custom Role.'}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
