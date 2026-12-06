import { PERMISSION_KEYS, type PermissionKey, type VisibilityScope } from '@boardsync/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, apiRequest } from '../../lib/api-client.js';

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

const PERMISSION_GROUPS: Record<string, PermissionKey[]> = {
  Project: [
    'project.read',
    'project.create',
    'project.manage',
    'project.delete',
    'project.invite_member',
    'project.manage_members',
  ],
  WorkItems: [
    'work_item.read',
    'work_item.create_task',
    'work_item.create_story',
    'work_item.create_feature_epic',
    'work_item.edit_own',
    'work_item.edit_team',
    'work_item.move_own',
    'work_item.move_team',
    'work_item.delete_own',
    'work_item.delete_team',
    'work_item.reassign',
    'work_item.comment',
  ],
  BoardAndSprint: [
    'board.configure',
    'sprint.manage',
    'capacity.manage_own_days_off',
    'capacity.manage_team',
  ],
  AnalyticsAndAdmin: [
    'analytics.view_team',
    'analytics.view_portfolio',
    'admin.manage_users',
    'admin.manage_teams',
    'admin.manage_roles',
    'admin.view_audit_logs',
  ],
};

export function CustomRolesMatrixPage() {
  const { t } = useTranslation();
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [selectedRole, setSelectedRole] = useState<RoleRow | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [scopeType, setScopeType] = useState<'GLOBAL' | 'PROJECT'>('PROJECT');
  const [visibilityScope, setVisibilityScope] =
    useState<Exclude<VisibilityScope, 'NONE'>>('TEAM_ONLY');
  const [selectedPerms, setSelectedPerms] = useState<Set<PermissionKey>>(
    new Set(['project.read', 'work_item.read', 'work_item.create_task', 'work_item.edit_own']),
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadRoles = useCallback(async () => {
    const res = await apiRequest<{ roles: RoleRow[] }>('/api/v1/roles');
    setRoles(res.roles);
  }, []);

  useEffect(() => {
    void loadRoles();
  }, [loadRoles]);

  const startEdit = (role: RoleRow) => {
    setIsCreating(false);
    setSelectedRole(role);
    setName(role.name);
    setDescription(role.description);
    setScopeType(role.scopeType);
    setVisibilityScope(role.visibilityScope);
    setSelectedPerms(new Set(role.permissions));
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
      new Set(['project.read', 'work_item.read', 'work_item.create_task', 'work_item.edit_own']),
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

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const permissions = PERMISSION_KEYS.filter((p) => selectedPerms.has(p));
    try {
      if (isCreating) {
        await apiRequest('/api/v1/roles', {
          method: 'POST',
          body: JSON.stringify({ name, description, scopeType, visibilityScope, permissions }),
        });
        setNotice('Custom role created.');
      } else if (selectedRole) {
        await apiRequest(`/api/v1/roles/${selectedRole.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ name, description, visibilityScope, permissions }),
        });
        setNotice('Role permissions updated.');
      }
      await loadRoles();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save role.');
    }
  };

  const handleDelete = async (roleId: string) => {
    setError(null);
    try {
      await apiRequest(`/api/v1/roles/${roleId}`, { method: 'DELETE' });
      setSelectedRole(null);
      await loadRoles();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete role.');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t('rbac.title')}</h1>
        <button
          data-testid="role-create-button"
          type="button"
          onClick={startCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          {t('rbac.createRole')}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Role List */}
        <div className="space-y-2">
          {roles.map((r) => (
            <div
              key={r.id}
              onClick={() => startEdit(r)}
              className={`cursor-pointer rounded-xl border p-4 transition ${
                selectedRole?.id === r.id
                  ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30'
                  : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm">{r.name}</span>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium dark:bg-slate-800">
                  {r.isSystem ? t('rbac.systemBadge') : t('rbac.customBadge')}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                <span className="font-mono">{r.visibilityScope}</span>
                <span>{r.permissions.length} perms</span>
              </div>
            </div>
          ))}
        </div>

        {/* Permission Matrix Editor */}
        <div className="lg:col-span-2">
          {isCreating || selectedRole ? (
            <form
              onSubmit={handleSave}
              className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              {error && (
                <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
                  {error}
                </div>
              )}
              {notice && (
                <div className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                  {notice}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">{t('rbac.roleName')}</label>
                  <input
                    data-testid="role-name-input"
                    type="text"
                    required
                    disabled={selectedRole?.isSystem ?? false}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">
                    {t('rbac.visibilityScope')}
                  </label>
                  <select
                    data-testid="role-visibility-select"
                    value={visibilityScope}
                    onChange={(e) =>
                      setVisibilityScope(e.target.value as Exclude<VisibilityScope, 'NONE'>)
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="OWN_ONLY">{t('rbac.vis_OWN_ONLY')}</option>
                    <option value="TEAM_ONLY">{t('rbac.vis_TEAM_ONLY')}</option>
                    <option value="ALL_TEAMS">{t('rbac.vis_ALL_TEAMS')}</option>
                  </select>
                </div>
              </div>

              {isCreating && (
                <div>
                  <label className="mb-1 block text-xs font-medium">{t('rbac.scopeType')}</label>
                  <select
                    value={scopeType}
                    onChange={(e) => setScopeType(e.target.value as 'GLOBAL' | 'PROJECT')}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="PROJECT">PROJECT</option>
                    <option value="GLOBAL">GLOBAL</option>
                  </select>
                </div>
              )}

              <div className="space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
                {Object.entries(PERMISSION_GROUPS).map(([group, keys]) => (
                  <div key={group}>
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      {group}
                    </h3>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {keys.map((perm) => (
                        <label
                          key={perm}
                          className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
                        >
                          <input
                            data-testid="role-permission-checkbox"
                            type="checkbox"
                            checked={selectedPerms.has(perm)}
                            onChange={() => togglePerm(perm)}
                            className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                          />
                          <span className="font-mono">{perm}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between border-t border-slate-200 pt-4 dark:border-slate-800">
                {selectedRole && !selectedRole.isSystem ? (
                  <button
                    type="button"
                    onClick={() => void handleDelete(selectedRole.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t('app.delete')}
                  </button>
                ) : (
                  <div />
                )}
                <button
                  data-testid="role-save-button"
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-700"
                >
                  {t('app.save')}
                </button>
              </div>
            </form>
          ) : (
            <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-slate-300 text-sm text-slate-500 dark:border-slate-700">
              Select a role on the left or create a new Custom Role.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
