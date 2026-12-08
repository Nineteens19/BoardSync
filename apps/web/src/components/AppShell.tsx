import { PolicyEvaluator } from '@boardsync/shared';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  FolderKanban,
  Globe,
  HelpCircle,
  Kanban,
  Languages,
  ListTree,
  LogOut,
  Moon,
  ScrollText,
  Settings,
  Shield,
  Sliders,
  Sun,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { BUG_LEVEL_GUIDES, WORK_ITEM_GUIDES } from '../lib/work-item-guide.js';
import { useAuthStore } from '../stores/auth.store.js';
import { useProjectStore, type BoardViewMode } from '../stores/project.store.js';
import { useThemeStore } from '../stores/theme.store.js';
import { toast } from '../stores/toast.store.js';

export function AppShell({ children }: { children: ReactNode }) {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();

  const {
    user,
    policy,
    pendingInvitations,
    logout,
    respondInvitation,
    switchOrganization,
    setLocale,
  } = useAuthStore();
  const { projects, activeProjectId, viewMode, fetchProjects, setActiveProject, setViewMode } =
    useProjectStore();
  const { theme, toggleTheme } = useThemeStore();

  const [showInvites, setShowInvites] = useState(false);
  const [showOrgMenu, setShowOrgMenu] = useState(false);
  const [showProjectMenu, setShowProjectMenu] = useState(false);
  const [switchingOrgId, setSwitchingOrgId] = useState<string | null>(null);
  const [showHelpGuide, setShowHelpGuide] = useState(false);
  const [respondingInviteId, setRespondingInviteId] = useState<string | null>(null);
  const [adminExpanded, setAdminExpanded] = useState(
    location.pathname.startsWith('/admin') || location.pathname.startsWith('/platform'),
  );

  async function handleSwitchOrganization(orgId: string, orgName: string) {
    if (orgId === user?.activeOrganizationId) {
      setShowOrgMenu(false);
      return;
    }
    setSwitchingOrgId(orgId);
    try {
      await switchOrganization(orgId);
      setShowOrgMenu(false);
      setShowProjectMenu(false);
      toast.success(
        i18n.language === 'th' ? 'สลับองค์กรเรียบร้อยแล้ว' : 'Switched organization',
        orgName,
      );
      if (location.pathname.startsWith('/projects/')) {
        navigate('/projects');
      }
    } catch (err) {
      toast.error(
        i18n.language === 'th' ? 'ไม่สามารถสลับองค์กรได้' : 'Failed to switch organization',
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setSwitchingOrgId(null);
    }
  }

  async function handleInvitationDecision(
    invId: string,
    projectName: string,
    decision: 'ACCEPTED' | 'DECLINED',
  ) {
    setRespondingInviteId(invId);
    try {
      await respondInvitation(invId, decision);
      if (decision === 'ACCEPTED') {
        await fetchProjects();
        toast.success(
          i18n.language === 'th'
            ? 'ตอบรับคำเชิญเข้าโปรเจกต์เรียบร้อยแล้ว'
            : 'Project invitation accepted',
          projectName,
        );
      } else {
        toast.info(
          i18n.language === 'th' ? 'ปฏิเสธคำเชิญเรียบร้อยแล้ว' : 'Invitation declined',
          projectName,
        );
      }
      if (pendingInvitations.length <= 1) {
        setShowInvites(false);
      }
    } catch (err) {
      toast.error(
        i18n.language === 'th' ? 'ตอบรับคำเชิญไม่สำเร็จ' : 'Unable to respond to invitation',
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setRespondingInviteId(null);
    }
  }

  useEffect(() => {
    void fetchProjects();
  }, [fetchProjects, user?.activeOrganizationId]);

  const activeOrg = useMemo(
    () =>
      user?.organizations?.find((o) => o.id === user.activeOrganizationId) ??
      user?.organizations?.[0] ??
      null,
    [user?.organizations, user?.activeOrganizationId],
  );

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? null,
    [projects, activeProjectId],
  );

  const isPlatformAdmin = Boolean(user?.isPlatformAdmin);
  const canManageOrgSettings =
    PolicyEvaluator.hasPermission(policy, 'org.manage_settings') ||
    PolicyEvaluator.hasPermission(policy, 'org.manage_members');
  const canManageUsers = PolicyEvaluator.hasPermission(policy, 'admin.manage_users');
  const canManageTeams = PolicyEvaluator.hasPermission(policy, 'admin.manage_teams');
  const canManageRoles = PolicyEvaluator.hasPermission(policy, 'admin.manage_roles');
  const canViewAudit = PolicyEvaluator.hasPermission(policy, 'admin.view_audit_logs');
  const hasAnyAdmin =
    canManageOrgSettings || canManageUsers || canManageTeams || canManageRoles || canViewAudit;

  const canViewAllTeams = policy.isGlobalAdmin || policy.globalVisibilityScope === 'ALL_TEAMS';
  const canViewTeamOverview =
    canViewAllTeams ||
    Array.from(policy.projectPolicies.values()).some(
      (p) => p.visibilityScope === 'TEAM_ONLY' || p.visibilityScope === 'ALL_TEAMS',
    );

  const viewOptions: Array<{ value: BoardViewMode; label: string }> = [
    { value: 'MY_WORK', label: t('viewMode.MY_WORK').replace(/^.*?:\s*/, '') },
    ...(canViewTeamOverview
      ? [{ value: 'TEAM' as BoardViewMode, label: t('viewMode.TEAM').replace(/^.*?:\s*/, '') }]
      : []),
    ...(canViewAllTeams
      ? [
        {
          value: 'ALL_TEAMS' as BoardViewMode,
          label: t('viewMode.ALL_TEAMS').replace(/^.*?:\s*/, ''),
        },
      ]
      : []),
  ];

  const pageTitle = useMemo(() => {
    const p = location.pathname;
    if (p.includes('/board')) return t('nav.board');
    if (p.includes('/backlog')) return t('nav.backlog');
    if (p.includes('/sprints')) return t('nav.sprints');
    if (p.includes('/analytics')) return t('nav.analytics');
    if (p.includes('/hygiene')) return t('nav.hygiene');
    if (p.includes('/members')) return t('nav.members');
    if (p.startsWith('/my-work')) return t('nav.myWork');
    if (p.startsWith('/projects')) return t('nav.projects');
    if (p.startsWith('/platform/organizations')) return t('nav.platformOrgs');
    if (p.startsWith('/admin/org-settings')) return t('nav.orgSettings');
    if (p.startsWith('/admin/roles')) return t('nav.adminRoles');
    if (p.startsWith('/admin/users')) return t('nav.adminUsers');
    if (p.startsWith('/admin/teams')) return t('nav.adminTeams');
    if (p.startsWith('/admin/audit-logs')) return t('nav.adminAudit');
    if (p.startsWith('/settings')) return t('nav.security');
    return t('app.title');
  }, [location.pathname, t]);

  const isProjectRoute = location.pathname.startsWith('/projects/') && activeProject;

  const navLinkClass = (path: string) => {
    const isActive =
      location.pathname === path || (path !== '/projects' && location.pathname.startsWith(path));
    return `group relative flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition-all duration-150 ${
      isActive
        ? 'bg-cerulean-50 font-semibold text-cerulean-700 shadow-[0_1px_2px_rgba(0,114,206,0.08)] ring-1 ring-cerulean-600/20 dark:bg-cerulean-500/15 dark:text-cerulean-300 dark:ring-cerulean-400/30'
        : 'font-medium text-zinc-600 hover:bg-zinc-100/90 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100'
    }`;
  };

  const userInitial = (user?.displayName ?? user?.email ?? 'U').trim().charAt(0).toUpperCase();

  return (
    <div className="flex h-screen overflow-hidden bg-zinc-50 text-zinc-950 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Click-away backdrop for open popovers (must sit below z-30 aside/header stacking contexts) */}
      {(showOrgMenu || showProjectMenu || showInvites) && (
        <div
          className="fixed inset-0 z-20"
          onClick={() => {
            setShowOrgMenu(false);
            setShowProjectMenu(false);
            setShowInvites(false);
          }}
        />
      )}

      {/* Architectural Pinned Sidebar (264px) — clean white in Light mode, deep cosmic obsidian-violet in Dark */}
      <aside className="relative z-30 flex h-screen w-66 shrink-0 flex-col border-r border-zinc-200/85 bg-white/95 dark:border-zinc-800/90 dark:bg-zinc-950/95">
        {/* Brand Header */}
        <div className="flex items-center justify-between px-4 pt-4 pb-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src={`${import.meta.env.BASE_URL}boardsync-logo.png`}
              alt="BoardSync"
              className="h-8 w-8 rounded-xl shadow-xs ring-1 ring-zinc-900/10 dark:ring-white/10"
            />
            <div className="min-w-0">
              <div className="truncate text-sm font-bold tracking-[-0.02em] text-zinc-950 dark:text-white">
                {t('app.title')}
              </div>
              <div className="flex items-center gap-1.5 truncate text-[11px] font-medium text-zinc-500">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                <span>{i18n.language === 'th' ? 'พื้นที่ทำงาน Agile' : 'Agile Workspace'}</span>
              </div>
            </div>
          </div>
          <span className="rounded-md border border-zinc-200/80 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
            v2.0
          </span>
        </div>

        {/* Multi-Tenant Organization Switcher */}
        <div className="relative px-3.5 pb-2">
          <button
            data-testid="org-switcher-button"
            type="button"
            onClick={() => {
              setShowProjectMenu(false);
              setShowInvites(false);
              setShowOrgMenu((v) => !v);
            }}
            className="flex w-full items-center justify-between rounded-xl border border-cerulean-200/80 bg-cerulean-50/50 px-2.5 py-2 text-left shadow-[0_1px_2px_rgba(0,114,206,0.05)] transition hover:border-cerulean-400 hover:bg-cerulean-50 dark:border-cerulean-500/25 dark:bg-cerulean-500/10 dark:hover:border-cerulean-400/50 dark:hover:bg-cerulean-500/15"
          >
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-cerulean-600 text-white">
                <Building2 className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-zinc-950 dark:text-white">
                  {activeOrg?.name ?? t('org.defaultOrg')}
                </div>
                <div className="truncate text-[10px] font-medium text-cerulean-700 dark:text-cerulean-300">
                  {isPlatformAdmin
                    ? t('org.rolePlatformAdmin')
                    : user?.activeOrgRole === 'ORG_ADMIN'
                      ? t('org.roleOrgAdmin')
                      : t('org.roleOrgMember')}
                </div>
              </div>
            </div>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-cerulean-600 dark:text-cerulean-400" />
          </button>

          {showOrgMenu && (
            <div
              data-testid="org-switcher-menu"
              className="animate-modal-pop absolute left-3.5 right-3.5 top-full z-40 mt-1.5 rounded-xl border border-zinc-200/90 bg-white/95 p-1.5 shadow-xl backdrop-blur-xl dark:border-zinc-800 dark:bg-zinc-900/95"
            >
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
                {t('org.switchOrgTitle')}
              </div>
              <div className="max-h-56 space-y-0.5 overflow-y-auto">
                {(user?.organizations ?? []).map((org) => {
                  const isCurrent = org.id === user?.activeOrganizationId;
                  const isDisabled = org.status === 'SUSPENDED' || switchingOrgId === org.id;
                  return (
                    <button
                      key={org.id}
                      data-testid={`org-option-${org.slug}`}
                      type="button"
                      disabled={isDisabled}
                      onClick={() => void handleSwitchOrganization(org.id, org.name)}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                        isCurrent
                          ? 'bg-cerulean-600 font-semibold text-white'
                          : 'text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-zinc-800'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate">{org.name}</div>
                        <div
                          className={`truncate font-mono text-[10px] ${
                            isCurrent ? 'text-white/80' : 'text-zinc-400'
                          }`}
                        >
                          {org.slug} • {org.orgRole === 'ORG_ADMIN' ? 'Admin' : 'Member'}
                        </div>
                      </div>
                      {isCurrent && <Check className="h-3.5 w-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
              {isPlatformAdmin && (
                <>
                  <div className="my-1 border-t border-zinc-100 dark:border-zinc-800" />
                  <button
                    type="button"
                    onClick={() => {
                      setShowOrgMenu(false);
                      navigate('/platform/organizations');
                    }}
                    className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-cerulean-700 hover:bg-cerulean-50 dark:text-cerulean-300 dark:hover:bg-cerulean-500/15"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    <span>{t('nav.platformOrgs')}</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Compact Project Switcher Dropdown */}
        <div className="relative px-3.5 pb-3">
          <button
            type="button"
            onClick={() => {
              setShowOrgMenu(false);
              setShowInvites(false);
              setShowProjectMenu((v) => !v);
            }}
            className="flex w-full items-center justify-between rounded-xl border border-zinc-200/90 bg-zinc-50/70 px-2.5 py-2 text-left shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition hover:border-cerulean-300 hover:bg-white dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-cerulean-500/40 dark:hover:bg-zinc-800"
          >
            <div className="flex min-w-0 items-center gap-2">
              {activeProject ? (
                <>
                  <span className="shrink-0 rounded-md bg-cerulean-600 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wide text-white dark:bg-cerulean-600 dark:text-white">
                    {activeProject.projectKey}
                  </span>
                  <span className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    {activeProject.name}
                  </span>
                </>
              ) : (
                <span className="truncate text-xs font-medium text-zinc-500">
                  {t('nav.projects')}...
                </span>
              )}
            </div>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          </button>

          {showProjectMenu && (
            <div className="animate-modal-pop absolute left-3.5 right-3.5 top-full z-40 mt-1.5 rounded-xl border border-zinc-200/90 bg-white/95 p-1.5 shadow-xl backdrop-blur-xl dark:border-zinc-800 dark:bg-zinc-900/95">
              {projects.length === 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowProjectMenu(false);
                    navigate('/projects');
                  }}
                  className="w-full rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-zinc-900 hover:bg-zinc-100 dark:text-zinc-100 dark:hover:bg-zinc-800"
                >
                  + {t('projects.createBtn')}
                </button>
              ) : (
                <div className="max-h-56 space-y-0.5 overflow-y-auto">
                  {projects.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setActiveProject(p.id);
                        setShowProjectMenu(false);
                        navigate(`/projects/${p.id}/board`);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs ${activeProject?.id === p.id
                        ? 'bg-cerulean-600 font-semibold text-white dark:bg-cerulean-600 dark:text-white'
                        : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800'
                        }`}
                    >
                      <span className="truncate">{p.name}</span>
                      <span
                        className={`ml-2 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                          activeProject?.id === p.id
                            ? 'bg-white/20 text-white'
                            : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                        }`}
                      >
                        {p.projectKey}
                      </span>
                    </button>
                  ))}
                  <div className="my-1 border-t border-zinc-100 dark:border-zinc-800" />
                  <button
                    type="button"
                    onClick={() => {
                      setShowProjectMenu(false);
                      navigate('/projects');
                    }}
                    className="w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-zinc-900 hover:bg-zinc-100 dark:text-zinc-100 dark:hover:bg-zinc-800"
                  >
                    + {t('projects.createBtn')}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Navigation Groups */}
        <nav className="flex-1 space-y-4 overflow-y-auto px-3.5 py-1">
          {/* Personal Space */}
          <div className="space-y-0.5">
            <div className="px-2.5 pb-1 text-[11px] font-semibold text-zinc-400">
              {i18n.language === 'th' ? 'พื้นที่ส่วนตัว' : 'Personal'}
            </div>
            <Link to="/my-work" className={navLinkClass('/my-work')}>
              <Briefcase className="h-4 w-4 shrink-0" />
              <span className="truncate">{t('nav.myWork')}</span>
            </Link>
            <Link to="/projects" className={navLinkClass('/projects')}>
              <FolderKanban className="h-4 w-4 shrink-0" />
              <span className="truncate">{t('nav.projects')}</span>
            </Link>
          </div>

          {/* Current Project Workspace */}
          {activeProject && (
            <div className="space-y-0.5">
              <div className="px-2.5 pb-1 text-[11px] font-semibold text-zinc-400">
                {i18n.language === 'th' ? 'โปรเจกต์ปัจจุบัน' : 'Current Project'}
              </div>
              <Link
                to={`/projects/${activeProject.id}/board`}
                className={navLinkClass(`/projects/${activeProject.id}/board`)}
              >
                <Kanban className="h-4 w-4 shrink-0" />
                <span className="truncate">{t('nav.board')}</span>
              </Link>
              <Link
                to={`/projects/${activeProject.id}/backlog`}
                className={navLinkClass(`/projects/${activeProject.id}/backlog`)}
              >
                <ListTree className="h-4 w-4 shrink-0" />
                <span className="truncate">{t('nav.backlog')}</span>
              </Link>
              <Link
                to={`/projects/${activeProject.id}/sprints`}
                className={navLinkClass(`/projects/${activeProject.id}/sprints`)}
              >
                <CalendarClock className="h-4 w-4 shrink-0" />
                <span className="truncate">{t('nav.sprints')}</span>
              </Link>
              <Link
                to={`/projects/${activeProject.id}/analytics`}
                className={navLinkClass(`/projects/${activeProject.id}/analytics`)}
              >
                <BarChart3 className="h-4 w-4 shrink-0" />
                <span className="truncate">{t('nav.analytics')}</span>
              </Link>
              <Link
                to={`/projects/${activeProject.id}/hygiene`}
                className={navLinkClass(`/projects/${activeProject.id}/hygiene`)}
              >
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span className="truncate">{t('nav.hygiene')}</span>
              </Link>
              <Link
                to={`/projects/${activeProject.id}/members`}
                className={navLinkClass(`/projects/${activeProject.id}/members`)}
              >
                <UsersRound className="h-4 w-4 shrink-0" />
                <span className="truncate">{t('nav.members')}</span>
              </Link>
            </div>
          )}

          {/* Collapsible Administration + Platform + Security */}
          <div className="space-y-0.5 pt-1">
            {isPlatformAdmin && (
              <div className="mb-2 space-y-0.5">
                <div className="px-2.5 pb-1 text-[11px] font-semibold text-cerulean-600 dark:text-cerulean-400">
                  {t('nav.platformSection')}
                </div>
                <Link
                  data-testid="nav-platform-orgs"
                  to="/platform/organizations"
                  className={navLinkClass('/platform/organizations')}
                >
                  <Globe className="h-4 w-4 shrink-0" />
                  <span className="truncate">{t('nav.platformOrgs')}</span>
                </Link>
              </div>
            )}

            {hasAnyAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => setAdminExpanded((v) => !v)}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                >
                  <span>{i18n.language === 'th' ? 'จัดการองค์กร (Org Admin)' : 'Org Administration'}</span>
                  {adminExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>
                {adminExpanded && (
                  <div className="space-y-0.5 pl-1">
                    {canManageOrgSettings && (
                      <Link
                        data-testid="nav-org-settings"
                        to="/admin/org-settings"
                        className={navLinkClass('/admin/org-settings')}
                      >
                        <Settings className="h-4 w-4 shrink-0" />
                        <span className="truncate">{t('nav.orgSettings')}</span>
                      </Link>
                    )}
                    {canManageRoles && (
                      <Link to="/admin/roles" className={navLinkClass('/admin/roles')}>
                        <Sliders className="h-4 w-4 shrink-0" />
                        <span className="truncate">{t('nav.adminRoles')}</span>
                      </Link>
                    )}
                    {canManageUsers && (
                      <Link to="/admin/users" className={navLinkClass('/admin/users')}>
                        <Users className="h-4 w-4 shrink-0" />
                        <span className="truncate">{t('nav.adminUsers')}</span>
                      </Link>
                    )}
                    {canManageTeams && (
                      <Link to="/admin/teams" className={navLinkClass('/admin/teams')}>
                        <ClipboardList className="h-4 w-4 shrink-0" />
                        <span className="truncate">{t('nav.adminTeams')}</span>
                      </Link>
                    )}
                    {canViewAudit && (
                      <Link to="/admin/audit-logs" className={navLinkClass('/admin/audit-logs')}>
                        <ScrollText className="h-4 w-4 shrink-0" />
                        <span className="truncate">{t('nav.adminAudit')}</span>
                      </Link>
                    )}
                  </div>
                )}
              </>
            )}

            <Link to="/settings/security" className={navLinkClass('/settings/security')}>
              <Shield className="h-4 w-4 shrink-0" />
              <span className="truncate">{t('nav.security')}</span>
            </Link>
          </div>
        </nav>

        {/* Clean User Profile Footer Card */}
        <div className="border-t border-zinc-200/70 p-3.5 dark:border-zinc-800/70">
          <div className="rounded-xl border border-zinc-200/80 bg-white p-2.5 shadow-[0_1px_2px_rgba(24,24,27,0.03)] dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cerulean-600 text-xs font-bold text-white shadow-2xs dark:bg-cerulean-600 dark:text-white">
                {userInitial}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold text-zinc-950 dark:text-white">
                  {user?.displayName}
                </div>
                <div className="truncate text-[11px] text-zinc-500">{user?.email}</div>
              </div>
              <button
                data-testid="topbar-logout-button"
                type="button"
                title={t('app.logout')}
                onClick={() => void logout().then(() => navigate('/login', { replace: true }))}
                className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="bg-architectural-dots flex h-screen min-w-0 flex-1 flex-col overflow-hidden">
        {/* Frosted Translucent 64px Topbar (z-30 sits cleanly above z-20 click-away backdrop) */}
        <header className="relative z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-zinc-200/80 bg-white/85 px-5 backdrop-blur-md lg:px-6 dark:border-zinc-800/85 dark:bg-zinc-950/80">
          <div className="flex min-w-0 flex-1 items-center gap-2 text-base">
            {isProjectRoute && activeProject && (
              <>
                <span className="hidden max-w-[200px] truncate rounded-md border border-zinc-200/80 bg-zinc-100/70 px-2 py-0.5 text-xs font-medium text-zinc-600 sm:inline dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                  {activeProject.name}
                </span>
                <span className="hidden shrink-0 text-zinc-300 sm:inline dark:text-zinc-700">/</span>
              </>
            )}
            <span className="truncate font-bold tracking-[-0.02em] text-zinc-950 dark:text-white">
              {pageTitle}
            </span>
          </div>

          <div className="relative flex shrink-0 items-center gap-2">
            {/* Segmented Control View Switcher (keeps stable testid) */}
            <div
              data-testid="topbar-view-switcher"
              className="hidden items-center gap-0.5 rounded-xl border border-zinc-200/80 bg-zinc-100/80 p-1 lg:flex dark:border-zinc-800 dark:bg-zinc-900"
            >
              {viewOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setViewMode(opt.value)}
                  className={`whitespace-nowrap rounded-lg px-3 py-1 text-xs font-semibold transition ${viewMode === opt.value
                    ? 'bg-cerulean-600 text-white shadow-2xs dark:bg-cerulean-600 dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                    }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Quick Help Guide Button */}
            <button
              data-testid="topbar-help-guide-button"
              type="button"
              onClick={() => setShowHelpGuide(true)}
              title={i18n.language === 'th' ? 'คู่มือประเภทงานและวิธีใช้งาน' : 'Usage Guide'}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200/90 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 shadow-2xs transition hover:border-cerulean-300 hover:bg-cerulean-50/50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-cerulean-500/40 dark:hover:bg-zinc-800"
            >
              <HelpCircle className="h-3.5 w-3.5 text-cerulean-600 dark:text-cerulean-400" />
              <span className="hidden sm:inline">
                {i18n.language === 'th' ? 'คู่มือ' : 'Guide'}
              </span>
            </button>

            {/* Notification Bell */}
            <button
              data-testid="topbar-invitations-bell"
              type="button"
              onClick={() => {
                setShowOrgMenu(false);
                setShowProjectMenu(false);
                setShowInvites((v) => !v);
              }}
              className="relative rounded-xl border border-zinc-200/90 bg-white p-1.5 text-zinc-600 shadow-2xs transition hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <Bell className="h-4 w-4" />
              {pendingInvitations.length > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white ring-2 ring-white dark:ring-zinc-950">
                  {pendingInvitations.length}
                </span>
              )}
            </button>

            <button
              data-testid="topbar-language-toggle"
              type="button"
              onClick={() => void setLocale(i18n.language === 'th' ? 'en' : 'th')}
              className="inline-flex items-center gap-1 rounded-xl border border-zinc-200/90 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-zinc-700 shadow-2xs transition hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Languages className="h-3.5 w-3.5" />
              {i18n.language.toUpperCase()}
            </button>

            <button
              data-testid="topbar-theme-toggle"
              type="button"
              onClick={toggleTheme}
              className="rounded-xl border border-zinc-200/90 bg-white p-1.5 text-zinc-600 shadow-2xs transition hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>

            {showInvites && (
              <div className="animate-modal-pop absolute right-0 top-full z-40 mt-2 w-80 rounded-2xl border border-zinc-200/90 bg-white/95 p-4 shadow-2xl backdrop-blur-xl dark:border-zinc-800 dark:bg-zinc-900/95">
                <div className="mb-2 text-xs font-bold">{t('projects.myInvitations')}</div>
                {pendingInvitations.length === 0 ? (
                  <p className="text-xs text-zinc-500">{t('projects.noInvitations')}</p>
                ) : (
                  <div className="space-y-2">
                    {pendingInvitations.map((inv) => (
                      <div
                        key={inv.id}
                        className="rounded-xl border border-zinc-200/80 bg-zinc-50 p-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-800/50"
                      >
                        <div className="font-semibold">
                          [{inv.projectKey}] {inv.projectName}
                        </div>
                        <div className="text-zinc-500">
                          {i18n.language === 'th'
                            ? `บทบาท: ${inv.roleName} • เชิญโดย ${inv.inviterName}`
                            : `Role: ${inv.roleName} • By ${inv.inviterName}`}
                        </div>
                        <div className="mt-2 flex gap-2">
                          <button
                            data-testid="invitation-accept-button"
                            type="button"
                            disabled={respondingInviteId === inv.id}
                            onClick={() =>
                              void handleInvitationDecision(inv.id, inv.projectName, 'ACCEPTED')
                            }
                            className="rounded-lg bg-cerulean-600 px-2.5 py-1 font-semibold text-white hover:bg-cerulean-700 disabled:opacity-50 dark:bg-cerulean-600 dark:hover:bg-cerulean-500"
                          >
                            {t('projects.accept')}
                          </button>
                          <button
                            data-testid="invitation-decline-button"
                            type="button"
                            disabled={respondingInviteId === inv.id}
                            onClick={() =>
                              void handleInvitationDecision(inv.id, inv.projectName, 'DECLINED')
                            }
                            className="rounded-lg border border-zinc-300 px-2.5 py-1 font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                          >
                            {t('projects.decline')}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 overflow-y-auto overflow-x-hidden p-5 lg:p-6">{children}</main>
      </div>

      {/* Centered Quick Usage Guide Modal */}
      {showHelpGuide && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowHelpGuide(false);
          }}
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-[2px] sm:p-6"
        >
          <div className="animate-modal-pop flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex shrink-0 items-center justify-between border-b border-zinc-200 px-6 py-4 dark:border-zinc-800">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cerulean-600 text-white dark:bg-cerulean-600 dark:text-white">
                  <HelpCircle className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-zinc-950 dark:text-white">
                    {i18n.language === 'th'
                      ? 'คู่มือประเภทงานและวิธีใช้งาน BoardSync'
                      : 'BoardSync Quick Usage Guide'}
                  </h2>
                  <p className="text-xs text-zinc-500">
                    {i18n.language === 'th'
                      ? 'เข้าใจความต่างของ EPIC, FEATURE, STORY, TASK, BUG และลำดับการทำงานใน 1 นาที'
                      : 'Understand EPIC, FEATURE, STORY, TASK, BUG and recommended workflow.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowHelpGuide(false)}
                className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {/* 4-Step Flow */}
              <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-4 dark:border-zinc-800 dark:bg-zinc-800/40">
                <div className="mb-2.5 text-sm font-bold text-zinc-950 dark:text-white">
                  {i18n.language === 'th' ? 'ลำดับการใช้งานแนะนำ (4 ขั้นตอน)' : 'Recommended 4-Step Flow'}
                </div>
                <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-lg border border-zinc-200/70 bg-white p-3 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
                    <div className="font-bold text-zinc-950 dark:text-white">
                      {i18n.language === 'th' ? '1. ตั้งทีม & โปรเจกต์' : '1. Teams & Projects'}
                    </div>
                    <p className="mt-1 text-zinc-600 dark:text-zinc-300">
                      {i18n.language === 'th'
                        ? 'สร้างทีมและเพิ่มคนเข้าทีม จากนั้นเปิดโปรเจกต์เพื่อดึงคนทั้งทีมเข้าอัตโนมัติ'
                        : 'Create teams and add members, then open a project to sync team members automatically.'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-zinc-200/70 bg-white p-3 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
                    <div className="font-bold text-zinc-950 dark:text-white">
                      {i18n.language === 'th' ? '2. วาง Backlog' : '2. Plan Backlog'}
                    </div>
                    <p className="mt-1 text-zinc-600 dark:text-zinc-300">
                      {i18n.language === 'th'
                        ? 'สร้าง Story (ใส่ Story Points) แล้วกด "แตก Task ย่อย" พร้อมใส่ชั่วโมงทำงาน'
                        : 'Create Stories (with Story Points) and split them into child Tasks with hour estimates.'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-zinc-200/70 bg-white p-3 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
                    <div className="font-bold text-zinc-950 dark:text-white">
                      {i18n.language === 'th' ? '3. วางแผน Sprint' : '3. Sprint & Capacity'}
                    </div>
                    <p className="mt-1 text-zinc-600 dark:text-zinc-300">
                      {i18n.language === 'th'
                        ? 'สร้าง Sprint กำหนดวัน ดึง Story เข้า Sprint และเกลี่ยภาระงานบน Capacity Bar'
                        : 'Create Sprints, pull Stories in, and balance team workload on the Capacity Bar.'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-zinc-200/70 bg-white p-3 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
                    <div className="font-bold text-zinc-950 dark:text-white">
                      {i18n.language === 'th' ? '4. เดินงานบนบอร์ด' : '4. Track on Board'}
                    </div>
                    <p className="mt-1 text-zinc-600 dark:text-zinc-300">
                      {i18n.language === 'th'
                        ? 'ลากการ์ดข้ามคอลัมน์ อัปเดตชั่วโมงคงเหลือ และติดตามกราฟ Burndown / My Work'
                        : 'Drag cards across columns, update remaining hours, and monitor Burndown / My Work.'}
                    </p>
                  </div>
                </div>
              </div>

              {/* 5 Work Item Types */}
              <div className="space-y-3">
                <div className="text-sm font-bold text-zinc-950 dark:text-white">
                  {i18n.language === 'th'
                    ? 'ประเภทงานทั้ง 5 แบบ ใช้อย่างไรและต่างกันอย่างไร?'
                    : '5 Work Item Types Explained'}
                </div>
                <div className="space-y-2.5">
                  {(['EPIC', 'FEATURE', 'STORY', 'TASK', 'BUG'] as const).map((tp) => {
                    const g = WORK_ITEM_GUIDES[tp];
                    const isTh = i18n.language === 'th';
                    return (
                      <div key={tp} className={`rounded-xl border p-4 text-xs ${g.boxClass}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className={`rounded px-2 py-0.5 font-mono text-xs font-bold ${g.badgeClass}`}>
                              {tp}
                            </span>
                            <span className="font-bold">
                              {isTh ? g.levelLabelTh : g.levelLabelEn}
                            </span>
                          </div>
                          <span className="rounded-full bg-white/75 px-2.5 py-0.5 text-[11px] font-semibold dark:bg-zinc-900/70">
                            {isTh ? g.estimateRuleTh : g.estimateRuleEn}
                          </span>
                        </div>
                        <p className="mt-2 leading-relaxed">
                          {isTh ? g.howToUseTh : g.howToUseEn}
                        </p>
                        <div className="mt-1.5 opacity-80">
                          <strong>{isTh ? 'ตัวอย่าง:' : 'Example:'}</strong>{' '}
                          {isTh ? g.exampleTh : g.exampleEn}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bug Mode Comparison */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(['TASK_LEVEL', 'STORY_LEVEL'] as const).map((mode) => (
                  <div
                    key={mode}
                    className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 text-xs dark:border-zinc-800 dark:bg-zinc-800/40"
                  >
                    <div className="font-bold text-zinc-950 dark:text-white">
                      {i18n.language === 'th'
                        ? BUG_LEVEL_GUIDES[mode].labelTh
                        : BUG_LEVEL_GUIDES[mode].labelEn}
                    </div>
                    <p className="mt-1 text-zinc-600 dark:text-zinc-300">
                      {i18n.language === 'th'
                        ? BUG_LEVEL_GUIDES[mode].descTh
                        : BUG_LEVEL_GUIDES[mode].descEn}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex shrink-0 justify-end border-t border-zinc-200 bg-zinc-50/80 px-6 py-3.5 dark:border-zinc-800 dark:bg-zinc-900/80">
              <button
                type="button"
                onClick={() => setShowHelpGuide(false)}
                className="h-10 rounded-xl bg-cerulean-600 px-5 text-xs font-semibold text-white hover:bg-cerulean-700 dark:bg-cerulean-600 dark:hover:bg-cerulean-500"
              >
                {i18n.language === 'th' ? 'เข้าใจแล้ว ปิดหน้าต่าง' : 'Got it'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
