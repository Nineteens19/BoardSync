import { PolicyEvaluator } from '@boardsync/shared';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Briefcase,
  CalendarClock,
  ClipboardList,
  FolderKanban,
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
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../stores/auth.store.js';
import { useProjectStore, type BoardViewMode } from '../stores/project.store.js';
import { useThemeStore } from '../stores/theme.store.js';

export function AppShell({ children }: { children: ReactNode }) {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();

  const { user, policy, pendingInvitations, logout, respondInvitation, setLocale } = useAuthStore();
  const { projects, activeProjectId, viewMode, fetchProjects, setActiveProject, setViewMode } =
    useProjectStore();
  const { theme, toggleTheme } = useThemeStore();

  const [showInvites, setShowInvites] = useState(false);

  useEffect(() => {
    void fetchProjects();
  }, [fetchProjects]);

  const canManageUsers = PolicyEvaluator.hasPermission(policy, 'admin.manage_users');
  const canManageTeams = PolicyEvaluator.hasPermission(policy, 'admin.manage_teams');
  const canManageRoles = PolicyEvaluator.hasPermission(policy, 'admin.manage_roles');
  const canViewAudit = PolicyEvaluator.hasPermission(policy, 'admin.view_audit_logs');
  const canViewAllTeams =
    policy.isGlobalAdmin || policy.globalVisibilityScope === 'ALL_TEAMS';
  const canViewTeamOverview =
    canViewAllTeams ||
    Array.from(policy.projectPolicies.values()).some(
      (p) => p.visibilityScope === 'TEAM_ONLY' || p.visibilityScope === 'ALL_TEAMS',
    );

  const navLinkClass = (path: string) =>
    `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
      location.pathname.startsWith(path)
        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
    }`;

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Sidebar */}
      <aside className="flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex h-14 items-center gap-2.5 border-b border-slate-200 px-4 dark:border-slate-800">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 font-bold text-white">
            B
          </div>
          <div>
            <div className="text-sm font-semibold">{t('app.title')}</div>
            <div className="text-[11px] text-slate-500">v0.4.0</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          <Link to="/my-work" className={navLinkClass('/my-work')}>
            <Briefcase className="h-4 w-4" />
            {t('nav.myWork')}
          </Link>

          <Link to="/projects" className={navLinkClass('/projects')}>
            <FolderKanban className="h-4 w-4" />
            {t('nav.projects')}
          </Link>

          {activeProjectId && (
            <>
              <Link
                to={`/projects/${activeProjectId}/board`}
                className={navLinkClass(`/projects/${activeProjectId}/board`)}
              >
                <Kanban className="h-4 w-4" />
                {t('nav.board')}
              </Link>
              <Link
                to={`/projects/${activeProjectId}/backlog`}
                className={navLinkClass(`/projects/${activeProjectId}/backlog`)}
              >
                <ListTree className="h-4 w-4" />
                {t('nav.backlog')}
              </Link>
              <Link
                to={`/projects/${activeProjectId}/sprints`}
                className={navLinkClass(`/projects/${activeProjectId}/sprints`)}
              >
                <CalendarClock className="h-4 w-4" />
                {t('nav.sprints')}
              </Link>
              <Link
                to={`/projects/${activeProjectId}/analytics`}
                className={navLinkClass(`/projects/${activeProjectId}/analytics`)}
              >
                <BarChart3 className="h-4 w-4" />
                {t('nav.analytics')}
              </Link>
              <Link
                to={`/projects/${activeProjectId}/hygiene`}
                className={navLinkClass(`/projects/${activeProjectId}/hygiene`)}
              >
                <AlertTriangle className="h-4 w-4" />
                {t('nav.hygiene')}
              </Link>
              <Link
                to={`/projects/${activeProjectId}/members`}
                className={navLinkClass(`/projects/${activeProjectId}/members`)}
              >
                <UsersRound className="h-4 w-4" />
                {t('nav.members')}
              </Link>
            </>
          )}

          <Link to="/settings/security" className={navLinkClass('/settings/security')}>
            <Shield className="h-4 w-4" />
            {t('nav.security')}
          </Link>

          {(canManageUsers || canManageTeams || canManageRoles || canViewAudit) && (
            <div className="pt-4">
              <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Administration
              </div>
              {canManageRoles && (
                <Link to="/admin/roles" className={navLinkClass('/admin/roles')}>
                  <Sliders className="h-4 w-4" />
                  {t('nav.adminRoles')}
                </Link>
              )}
              {canManageUsers && (
                <Link to="/admin/users" className={navLinkClass('/admin/users')}>
                  <Users className="h-4 w-4" />
                  {t('nav.adminUsers')}
                </Link>
              )}
              {canManageTeams && (
                <Link to="/admin/teams" className={navLinkClass('/admin/teams')}>
                  <ClipboardList className="h-4 w-4" />
                  {t('nav.adminTeams')}
                </Link>
              )}
              {canViewAudit && (
                <Link to="/admin/audit-logs" className={navLinkClass('/admin/audit-logs')}>
                  <ScrollText className="h-4 w-4" />
                  {t('nav.adminAudit')}
                </Link>
              )}
            </div>
          )}

          {projects.length > 0 && (
            <div className="pt-4">
              <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {t('nav.projects')}
              </div>
              <div className="space-y-1">
                {projects.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setActiveProject(p.id);
                      navigate(`/projects/${p.id}/board`);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-xs ${
                      activeProjectId === p.id
                        ? 'bg-slate-100 font-semibold text-indigo-700 dark:bg-slate-800 dark:text-indigo-300'
                        : 'text-slate-600 hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <span className="truncate">{p.name}</span>
                    <span className="ml-2 rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[10px] dark:bg-slate-700">
                      {p.projectKey}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </nav>

        <div className="border-t border-slate-200 p-3 dark:border-slate-800">
          <div className="mb-2 truncate text-xs font-medium">{user?.displayName}</div>
          <div className="mb-3 truncate text-[11px] text-slate-500">{user?.email}</div>
          <button
            data-testid="topbar-logout-button"
            type="button"
            onClick={() => void logout().then(() => navigate('/login', { replace: true }))}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            {t('app.logout')}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-slate-200 bg-white px-6 dark:border-slate-800 dark:bg-slate-900">
          {/* Role-aware View Switcher (US-07) */}
          <div className="flex items-center gap-3">
            <select
              data-testid="topbar-view-switcher"
              value={viewMode}
              onChange={(e) => setViewMode(e.target.value as BoardViewMode)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="MY_WORK">{t('viewMode.MY_WORK')}</option>
              {canViewTeamOverview && <option value="TEAM">{t('viewMode.TEAM')}</option>}
              {canViewAllTeams && <option value="ALL_TEAMS">{t('viewMode.ALL_TEAMS')}</option>}
            </select>
          </div>

          <div className="relative flex items-center gap-2">
            {/* In-App Invitation Notification Bell (US-23) */}
            <button
              data-testid="topbar-invitations-bell"
              type="button"
              onClick={() => setShowInvites((v) => !v)}
              className="relative rounded-lg border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Bell className="h-4 w-4" />
              {pendingInvitations.length > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-bold text-white">
                  {pendingInvitations.length}
                </span>
              )}
            </button>

            <button
              data-testid="topbar-language-toggle"
              type="button"
              onClick={() => void setLocale(i18n.language === 'th' ? 'en' : 'th')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Languages className="h-3.5 w-3.5" />
              {i18n.language.toUpperCase()}
            </button>

            <button
              data-testid="topbar-theme-toggle"
              type="button"
              onClick={toggleTheme}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>

            {showInvites && (
              <div className="absolute right-0 top-11 z-40 w-80 rounded-xl border border-slate-200 bg-white p-4 shadow-lg dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-2 text-xs font-semibold">{t('projects.myInvitations')}</div>
                {pendingInvitations.length === 0 ? (
                  <p className="text-xs text-slate-500">{t('projects.noInvitations')}</p>
                ) : (
                  <div className="space-y-2">
                    {pendingInvitations.map((inv) => (
                      <div
                        key={inv.id}
                        className="rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-800"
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
                              void respondInvitation(inv.id, 'ACCEPTED').then(() => fetchProjects())
                            }
                            className="rounded bg-indigo-600 px-2.5 py-1 text-white hover:bg-indigo-700"
                          >
                            {t('projects.accept')}
                          </button>
                          <button
                            data-testid="invitation-decline-button"
                            type="button"
                            onClick={() => void respondInvitation(inv.id, 'DECLINED')}
                            className="rounded border border-slate-300 px-2.5 py-1 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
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

        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
