import { PolicyEvaluator } from '@boardsync/shared';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Briefcase,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  FolderKanban,
  HelpCircle,
  Kanban,
  Languages,
  ListTree,
  LogOut,
  Moon,
  ScrollText,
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

  const { user, policy, pendingInvitations, logout, respondInvitation, setLocale } = useAuthStore();
  const { projects, activeProjectId, viewMode, fetchProjects, setActiveProject, setViewMode } =
    useProjectStore();
  const { theme, toggleTheme } = useThemeStore();

  const [showInvites, setShowInvites] = useState(false);
  const [showProjectMenu, setShowProjectMenu] = useState(false);
  const [showHelpGuide, setShowHelpGuide] = useState(false);
  const [adminExpanded, setAdminExpanded] = useState(location.pathname.startsWith('/admin'));

  useEffect(() => {
    void fetchProjects();
  }, [fetchProjects]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? null,
    [projects, activeProjectId],
  );

  const canManageUsers = PolicyEvaluator.hasPermission(policy, 'admin.manage_users');
  const canManageTeams = PolicyEvaluator.hasPermission(policy, 'admin.manage_teams');
  const canManageRoles = PolicyEvaluator.hasPermission(policy, 'admin.manage_roles');
  const canViewAudit = PolicyEvaluator.hasPermission(policy, 'admin.view_audit_logs');
  const hasAnyAdmin = canManageUsers || canManageTeams || canManageRoles || canViewAudit;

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
    if (p.startsWith('/admin/roles')) return t('nav.adminRoles');
    if (p.startsWith('/admin/users')) return t('nav.adminUsers');
    if (p.startsWith('/admin/teams')) return t('nav.adminTeams');
    if (p.startsWith('/admin/audit-logs')) return t('nav.adminAudit');
    if (p.startsWith('/settings')) return t('nav.security');
    return t('app.title');
  }, [location.pathname, t]);

  const isProjectRoute = location.pathname.startsWith('/projects/') && activeProject;

  const navLinkClass = (path: string) =>
    `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
      location.pathname === path || (path !== '/projects' && location.pathname.startsWith(path))
        ? 'bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
        : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70'
    }`;

  const userInitial = (user?.displayName ?? user?.email ?? 'U').trim().charAt(0).toUpperCase();

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Click-away backdrop for open popovers */}
      {(showProjectMenu || showInvites) && (
        <div
          className="fixed inset-0 z-30"
          onClick={() => {
            setShowProjectMenu(false);
            setShowInvites(false);
          }}
        />
      )}

      {/* Redesigned Clean Pinned Sidebar (264px) */}
      <aside className="flex h-screen w-66 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {/* Brand Header */}
        <div className="flex items-center gap-2.5 px-4 pt-4 pb-3">
          <img
            src="/boardsync-logo.png"
            alt="BoardSync"
            className="h-8 w-8 rounded-lg shadow-xs"
          />
          <div className="min-w-0">
            <div className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-white">
              {t('app.title')}
            </div>
            <div className="truncate text-[11px] text-slate-400">Agile Workspace</div>
          </div>
        </div>

        {/* Compact Project Switcher Dropdown */}
        <div className="relative px-3.5 pb-3">
          <button
            type="button"
            onClick={() => setShowProjectMenu((v) => !v)}
            className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-left transition hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-800/80"
          >
            <div className="flex min-w-0 items-center gap-2">
              {activeProject ? (
                <>
                  <span className="shrink-0 rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300">
                    {activeProject.projectKey}
                  </span>
                  <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {activeProject.name}
                  </span>
                </>
              ) : (
                <span className="truncate text-xs font-medium text-slate-500">
                  {t('nav.projects')}...
                </span>
              )}
            </div>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          </button>

          {showProjectMenu && (
            <div className="absolute left-3.5 right-3.5 top-11 z-40 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-900">
              {projects.length === 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowProjectMenu(false);
                    navigate('/projects');
                  }}
                  className="w-full rounded-lg px-2.5 py-2 text-left text-xs font-medium text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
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
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs ${
                        activeProject?.id === p.id
                          ? 'bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                          : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="truncate">{p.name}</span>
                      <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] dark:bg-slate-800">
                        {p.projectKey}
                      </span>
                    </button>
                  ))}
                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                  <button
                    type="button"
                    onClick={() => {
                      setShowProjectMenu(false);
                      navigate('/projects');
                    }}
                    className="w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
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
            <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400">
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
              <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400">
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

          {/* Collapsible Administration + Security */}
          <div className="space-y-0.5 pt-1">
            {hasAnyAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => setAdminExpanded((v) => !v)}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                >
                  <span>{i18n.language === 'th' ? 'ตั้งค่าระบบ (Admin)' : 'Administration'}</span>
                  {adminExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>
                {adminExpanded && (
                  <div className="space-y-0.5 pl-1">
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
        <div className="p-3.5">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/60">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                {userInitial}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                  {user?.displayName}
                </div>
                <div className="truncate text-[11px] text-slate-500">{user?.email}</div>
              </div>
              <button
                data-testid="topbar-logout-button"
                type="button"
                title={t('app.logout')}
                onClick={() => void logout().then(() => navigate('/login', { replace: true }))}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white hover:text-rose-600 dark:hover:bg-slate-800"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex h-screen min-w-0 flex-1 flex-col overflow-hidden">
        {/* Slim 64px Topbar with Breadcrumb & Segmented View Switcher */}
        <header className="z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 lg:px-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex min-w-0 flex-1 items-center gap-2 text-base">
            {isProjectRoute && activeProject && (
              <>
                <span className="max-w-[200px] truncate text-slate-400">{activeProject.name}</span>
                <span className="shrink-0 text-slate-300 dark:text-slate-600">/</span>
              </>
            )}
            <span className="truncate font-bold text-slate-900 dark:text-white">{pageTitle}</span>
          </div>

          <div className="relative flex shrink-0 items-center gap-2">
            {/* Segmented Control View Switcher (keeps stable testid) */}
            <div
              data-testid="topbar-view-switcher"
              className="hidden items-center gap-0.5 rounded-lg bg-slate-100 p-1 lg:flex dark:bg-slate-800"
            >
              {viewOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setViewMode(opt.value)}
                  className={`whitespace-nowrap rounded-md px-3 py-1 text-xs font-semibold transition ${
                    viewMode === opt.value
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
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
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <HelpCircle className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <span className="hidden sm:inline">
                {i18n.language === 'th' ? 'คู่มือ' : 'Guide'}
              </span>
            </button>

            {/* Notification Bell */}
            <button
              data-testid="topbar-invitations-bell"
              type="button"
              onClick={() => setShowInvites((v) => !v)}
              className="relative rounded-lg border border-slate-200 p-1.5 text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Bell className="h-4 w-4" />
              {pendingInvitations.length > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                  {pendingInvitations.length}
                </span>
              )}
            </button>

            <button
              data-testid="topbar-language-toggle"
              type="button"
              onClick={() => void setLocale(i18n.language === 'th' ? 'en' : 'th')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Languages className="h-3.5 w-3.5" />
              {i18n.language.toUpperCase()}
            </button>

            <button
              data-testid="topbar-theme-toggle"
              type="button"
              onClick={toggleTheme}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>

            {showInvites && (
              <div className="absolute right-0 top-11 z-40 w-80 rounded-xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-2 text-xs font-bold">{t('projects.myInvitations')}</div>
                {pendingInvitations.length === 0 ? (
                  <p className="text-xs text-slate-500">{t('projects.noInvitations')}</p>
                ) : (
                  <div className="space-y-2">
                    {pendingInvitations.map((inv) => (
                      <div
                        key={inv.id}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-800/50"
                      >
                        <div className="font-semibold">
                          [{inv.projectKey}] {inv.projectName}
                        </div>
                        <div className="text-slate-500">
                          Role: {inv.roleName} • By {inv.inviterName}
                        </div>
                        <div className="mt-2 flex gap-2">
                          <button
                            data-testid="invitation-accept-button"
                            type="button"
                            onClick={() =>
                              void respondInvitation(inv.id, 'ACCEPTED')
                                .then(() => fetchProjects())
                                .then(() =>
                                  toast.success(
                                    'ตอบรับคำเชิญเข้าโปรเจกต์เรียบร้อยแล้ว',
                                    inv.projectName,
                                  ),
                                )
                            }
                            className="rounded-md bg-indigo-600 px-2.5 py-1 font-semibold text-white hover:bg-indigo-700"
                          >
                            {t('projects.accept')}
                          </button>
                          <button
                            data-testid="invitation-decline-button"
                            type="button"
                            onClick={() =>
                              void respondInvitation(inv.id, 'DECLINED').then(() =>
                                toast.info('ปฏิเสธคำเชิญเรียบร้อยแล้ว', inv.projectName),
                              )
                            }
                            className="rounded-md border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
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
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px] sm:p-6"
        >
          <div className="animate-modal-pop flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400">
                  <HelpCircle className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    {i18n.language === 'th'
                      ? 'คู่มือประเภทงานและวิธีใช้งาน BoardSync'
                      : 'BoardSync Quick Usage Guide'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {i18n.language === 'th'
                      ? 'เข้าใจความต่างของ EPIC, FEATURE, STORY, TASK, BUG และลำดับการทำงานใน 1 นาที'
                      : 'Understand EPIC, FEATURE, STORY, TASK, BUG and recommended workflow.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowHelpGuide(false)}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {/* 4-Step Flow */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="mb-2.5 text-sm font-bold text-slate-900 dark:text-white">
                  {i18n.language === 'th' ? 'ลำดับการใช้งานแนะนำ (4 ขั้นตอน)' : 'Recommended 4-Step Flow'}
                </div>
                <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-lg bg-white p-3 shadow-2xs dark:bg-slate-900">
                    <div className="font-bold text-indigo-600">1. ตั้งทีม & โปรเจกต์</div>
                    <p className="mt-1 text-slate-600 dark:text-slate-300">
                      สร้างทีมและเพิ่มคนเข้าทีม จากนั้นเปิดโปรเจกต์เพื่อดึงคนทั้งทีมเข้าอัตโนมัติ
                    </p>
                  </div>
                  <div className="rounded-lg bg-white p-3 shadow-2xs dark:bg-slate-900">
                    <div className="font-bold text-indigo-600">2. วาง Backlog</div>
                    <p className="mt-1 text-slate-600 dark:text-slate-300">
                      สร้าง Story (ใส่ Story Points) แล้วกด "แตก Task ย่อย" พร้อมใส่ชั่วโมงทำงาน
                    </p>
                  </div>
                  <div className="rounded-lg bg-white p-3 shadow-2xs dark:bg-slate-900">
                    <div className="font-bold text-indigo-600">3. วางแผน Sprint</div>
                    <p className="mt-1 text-slate-600 dark:text-slate-300">
                      สร้าง Sprint กำหนดวัน ดึง Story เข้า Sprint และเกลี่ยภาระงานบน Capacity Bar
                    </p>
                  </div>
                  <div className="rounded-lg bg-white p-3 shadow-2xs dark:bg-slate-900">
                    <div className="font-bold text-indigo-600">4. เดินงานบนบอร์ด</div>
                    <p className="mt-1 text-slate-600 dark:text-slate-300">
                      ลากการ์ดข้ามคอลัมน์ อัปเดตชั่วโมงคงเหลือ และติดตามกราฟ Burndown / My Work
                    </p>
                  </div>
                </div>
              </div>

              {/* 5 Work Item Types */}
              <div className="space-y-3">
                <div className="text-sm font-bold text-slate-900 dark:text-white">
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
                          <span className="rounded-full bg-white/70 px-2.5 py-0.5 text-[11px] font-semibold dark:bg-slate-900/60">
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
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <div className="font-bold text-slate-900 dark:text-white">
                      {i18n.language === 'th'
                        ? BUG_LEVEL_GUIDES[mode].labelTh
                        : BUG_LEVEL_GUIDES[mode].labelEn}
                    </div>
                    <p className="mt-1 text-slate-600 dark:text-slate-300">
                      {i18n.language === 'th'
                        ? BUG_LEVEL_GUIDES[mode].descTh
                        : BUG_LEVEL_GUIDES[mode].descEn}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex shrink-0 justify-end border-t border-slate-200 bg-slate-50/80 px-6 py-3.5 dark:border-slate-800 dark:bg-slate-900/80">
              <button
                type="button"
                onClick={() => setShowHelpGuide(false)}
                className="h-10 rounded-lg bg-indigo-600 px-5 text-xs font-semibold text-white hover:bg-indigo-700"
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
