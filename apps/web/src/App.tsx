import { useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell.js';
import { ToastViewport } from './components/ToastViewport.js';
import { AdminAuditLogsPage } from './features/admin-rbac/AdminAuditLogsPage.js';
import { AdminTeamsPage } from './features/admin-rbac/AdminTeamsPage.js';
import { AdminUsersPage } from './features/admin-rbac/AdminUsersPage.js';
import { CustomRolesMatrixPage } from './features/admin-rbac/CustomRolesMatrixPage.js';
import { OrgSettingsPage } from './features/admin-rbac/OrgSettingsPage.js';
import { AnalyticsDashboardPage } from './features/analytics/AnalyticsDashboardPage.js';
import { LoginPage } from './features/auth/LoginPage.js';
import { MfaChallengePage } from './features/auth/MfaChallengePage.js';
import { BacklogTreePage } from './features/backlog/BacklogTreePage.js';
import { OrphanCheckPage } from './features/backlog/OrphanCheckPage.js';
import { KanbanBoard2DPage } from './features/board/KanbanBoard2DPage.js';
import { MyWorkOverlapPage } from './features/my-work/MyWorkOverlapPage.js';
import { PlatformOrganizationsPage } from './features/platform/PlatformOrganizationsPage.js';
import { ProjectMembersInvitePage } from './features/projects/ProjectMembersInvitePage.js';
import { ProjectsListPage } from './features/projects/ProjectsListPage.js';
import { SecuritySettingsPage } from './features/settings/SecuritySettingsPage.js';
import { SprintCapacityPage } from './features/sprint-capacity/SprintCapacityPage.js';
import { APP_BASE } from './lib/api-client.js';
import { useAuthStore } from './stores/auth.store.js';
import { useThemeStore } from './stores/theme.store.js';

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, mfaVerified, isInitialized } = useAuthStore();
  if (!isInitialized) {
    return <div className="flex min-h-screen items-center justify-center text-sm">Loading...</div>;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (!mfaVerified) {
    return <Navigate to="/mfa" replace />;
  }
  return <AppShell>{children}</AppShell>;
}

export function App() {
  const fetchMe = useAuthStore((s) => s.fetchMe);
  const applyTheme = useThemeStore((s) => s.applyTheme);

  useEffect(() => {
    applyTheme();
    void fetchMe();
  }, [applyTheme, fetchMe]);

  return (
    <BrowserRouter basename={APP_BASE || '/'}>
      <ToastViewport />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/mfa" element={<MfaChallengePage />} />
        <Route
          path="/my-work"
          element={
            <ProtectedRoute>
              <MyWorkOverlapPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/projects"
          element={
            <ProtectedRoute>
              <ProjectsListPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/projects/:projectId/board"
          element={
            <ProtectedRoute>
              <KanbanBoard2DPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/projects/:projectId/backlog"
          element={
            <ProtectedRoute>
              <BacklogTreePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/projects/:projectId/hygiene"
          element={
            <ProtectedRoute>
              <OrphanCheckPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/projects/:projectId/sprints"
          element={
            <ProtectedRoute>
              <SprintCapacityPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/projects/:projectId/analytics"
          element={
            <ProtectedRoute>
              <AnalyticsDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/projects/:projectId/members"
          element={
            <ProtectedRoute>
              <ProjectMembersInvitePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/platform/organizations"
          element={
            <ProtectedRoute>
              <PlatformOrganizationsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/org-settings"
          element={
            <ProtectedRoute>
              <OrgSettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/roles"
          element={
            <ProtectedRoute>
              <CustomRolesMatrixPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/users"
          element={
            <ProtectedRoute>
              <AdminUsersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/teams"
          element={
            <ProtectedRoute>
              <AdminTeamsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/audit-logs"
          element={
            <ProtectedRoute>
              <AdminAuditLogsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings/security"
          element={
            <ProtectedRoute>
              <SecuritySettingsPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/projects" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
