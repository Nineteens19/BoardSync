import {
  ArrowRightLeft,
  Building2,
  CheckCircle2,
  FolderKanban,
  Globe,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Settings2,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '../../lib/api-client.js';
import { useAuthStore } from '../../stores/auth.store.js';
import { toast } from '../../stores/toast.store.js';

interface PlatformOrganization {
  id: string;
  name: string;
  slug: string;
  status: 'ACTIVE' | 'SUSPENDED';
  maxUsers: number;
  maxProjects: number;
  activeUsersCount: number;
  activeProjectsCount: number;
  googleAutoJoinEnabled: boolean;
  googleAllowedDomains: string[];
  createdAt: string;
}

function slugifyName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function PlatformOrganizationsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user, switchOrganization } = useAuthStore();
  const isTh = i18n.language === 'th';

  const [organizations, setOrganizations] = useState<PlatformOrganization[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [maxUsers, setMaxUsers] = useState(50);
  const [maxProjects, setMaxProjects] = useState(25);
  const [initialAdminEmail, setInitialAdminEmail] = useState('');
  const [creating, setCreating] = useState(false);

  // Edit quota modal state
  const [editingOrg, setEditingOrg] = useState<PlatformOrganization | null>(null);
  const [editName, setEditName] = useState('');
  const [editMaxUsers, setEditMaxUsers] = useState(50);
  const [editMaxProjects, setEditMaxProjects] = useState(25);
  const [savingEdit, setSavingEdit] = useState(false);
  const [busyOrgId, setBusyOrgId] = useState<string | null>(null);

  const loadOrganizations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ organizations: PlatformOrganization[] }>(
        '/api/v1/platform/organizations',
      );
      setOrganizations(res.organizations);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load organizations');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.isPlatformAdmin) {
      void loadOrganizations();
    } else {
      setLoading(false);
    }
  }, [user?.isPlatformAdmin, loadOrganizations]);

  if (!user?.isPlatformAdmin) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center dark:border-rose-900/60 dark:bg-rose-950/30">
        <ShieldAlert className="mx-auto h-10 w-10 text-rose-600 dark:text-rose-400" />
        <h2 className="mt-3 text-base font-bold text-rose-900 dark:text-rose-200">
          {isTh ? 'จำกัดสิทธิ์เฉพาะ Platform Super Admin' : 'Platform Super Admin Access Required'}
        </h2>
        <p className="mt-1 text-xs text-rose-700 dark:text-rose-300">
          {isTh
            ? 'คุณไม่มีสิทธิ์จัดการองค์กรระดับแพลตฟอร์ม'
            : 'You do not have permission to manage platform organizations.'}
        </p>
      </div>
    );
  }

  async function handleCreateOrg(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const payload: Record<string, unknown> = {
        name: name.trim(),
        slug: slug.trim().toLowerCase(),
        maxUsers: Number(maxUsers),
        maxProjects: Number(maxProjects),
      };
      if (initialAdminEmail.trim()) {
        payload.initialAdminEmail = initialAdminEmail.trim().toLowerCase();
      }
      const res = await apiRequest<{
        organization: PlatformOrganization;
        initialAdminStatus: 'ASSIGNED' | 'INVITED' | 'NONE';
      }>('/api/v1/platform/organizations', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      toast.success(
        isTh ? 'สร้างองค์กรใหม่สำเร็จ' : 'Organization created',
        res.initialAdminStatus === 'INVITED'
          ? isTh
            ? `${res.organization.name} (ส่งคำเชิญ Org Admin แล้ว)`
            : `${res.organization.name} (Org Admin invitation sent)`
          : res.organization.name,
      );
      setShowCreateModal(false);
      setName('');
      setSlug('');
      setSlugTouched(false);
      setMaxUsers(50);
      setMaxProjects(25);
      setInitialAdminEmail('');
      await loadOrganizations();
    } catch (err) {
      toast.error(
        isTh ? 'ไม่สามารถสร้างองค์กรได้' : 'Failed to create organization',
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleStatus(org: PlatformOrganization) {
    const nextStatus = org.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    setBusyOrgId(org.id);
    try {
      await apiRequest(`/api/v1/platform/organizations/${org.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      toast.success(
        nextStatus === 'SUSPENDED'
          ? isTh
            ? 'ระงับองค์กรเรียบร้อยแล้ว'
            : 'Organization suspended'
          : isTh
            ? 'เปิดใช้งานองค์กรอีกครั้งแล้ว'
            : 'Organization reactivated',
        org.name,
      );
      await loadOrganizations();
    } catch (err) {
      toast.error(
        isTh ? 'เปลี่ยนสถานะไม่สำเร็จ' : 'Failed to update status',
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setBusyOrgId(null);
    }
  }

  async function handleSaveQuota(e: FormEvent) {
    e.preventDefault();
    if (!editingOrg) return;
    setSavingEdit(true);
    try {
      await apiRequest(`/api/v1/platform/organizations/${editingOrg.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim(),
          maxUsers: Number(editMaxUsers),
          maxProjects: Number(editMaxProjects),
        }),
      });
      toast.success(isTh ? 'อัปเดตโควตาและข้อมูลองค์กรแล้ว' : 'Organization updated', editName);
      setEditingOrg(null);
      await loadOrganizations();
    } catch (err) {
      toast.error(
        isTh ? 'บันทึกการแก้ไขไม่สำเร็จ' : 'Failed to update organization',
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleSwitchInto(org: PlatformOrganization) {
    setBusyOrgId(org.id);
    try {
      await switchOrganization(org.id);
      toast.success(isTh ? 'สลับเข้าสู่องค์กรแล้ว' : 'Switched into organization', org.name);
      navigate('/projects');
    } catch (err) {
      toast.error(
        isTh ? 'ไม่สามารถสลับเข้าสู่องค์กรได้' : 'Failed to switch organization',
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setBusyOrgId(null);
    }
  }

  const activeCount = organizations.filter((o) => o.status === 'ACTIVE').length;
  const suspendedCount = organizations.filter((o) => o.status === 'SUSPENDED').length;
  const totalUsersCount = organizations.reduce((acc, o) => acc + o.activeUsersCount, 0);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-cerulean-200 bg-cerulean-50 px-3 py-1 text-xs font-semibold text-cerulean-700 dark:border-cerulean-500/30 dark:bg-cerulean-500/10 dark:text-cerulean-300">
            <Globe className="h-3.5 w-3.5" />
            <span>Platform Super Admin</span>
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
            {t('platform.title')}
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{t('platform.subtitle')}</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadOrganizations()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 shadow-2xs transition hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{isTh ? 'รีเฟรช' : 'Refresh'}</span>
          </button>
          <button
            data-testid="platform-create-org-btn"
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-cerulean-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-cerulean-700 dark:bg-cerulean-600 dark:hover:bg-cerulean-500"
          >
            <Plus className="h-4 w-4" />
            <span>{t('platform.createOrgBtn')}</span>
          </button>
        </div>
      </div>

      {/* KPI Tiles */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between text-xs font-semibold text-zinc-500">
            <span>{t('platform.totalOrgs')}</span>
            <Building2 className="h-4 w-4 text-cerulean-600 dark:text-cerulean-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-zinc-950 dark:text-white">
            {organizations.length}
          </div>
        </div>
        <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between text-xs font-semibold text-zinc-500">
            <span>{t('platform.activeOrgs')}</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {activeCount}
          </div>
        </div>
        <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between text-xs font-semibold text-zinc-500">
            <span>{t('platform.suspendedOrgs')}</span>
            <PauseCircle className="h-4 w-4 text-rose-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-600 dark:text-rose-400">
            {suspendedCount}
          </div>
        </div>
        <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between text-xs font-semibold text-zinc-500">
            <span>{t('platform.totalUsers')}</span>
            <Users className="h-4 w-4 text-cerulean-600 dark:text-cerulean-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-zinc-950 dark:text-white">
            {totalUsersCount}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Organizations List */}
      <div className="overflow-hidden rounded-2xl border border-zinc-200/80 bg-white shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
        {loading ? (
          <div className="p-8 text-center text-sm text-zinc-500">{t('app.loading')}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/70 text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:border-zinc-800 dark:bg-zinc-800/40 dark:text-zinc-400">
                  <th className="px-5 py-3">{t('platform.orgName')}</th>
                  <th className="px-4 py-3">{isTh ? 'สถานะ' : 'Status'}</th>
                  <th className="px-4 py-3">{t('org.usersQuota')}</th>
                  <th className="px-4 py-3">{t('org.projectsQuota')}</th>
                  <th className="px-4 py-3">{isTh ? 'Google Auto-Join' : 'Google Policy'}</th>
                  <th className="px-5 py-3 text-right">{isTh ? 'การจัดการ' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                {organizations.map((org) => {
                  const userPct = Math.min(
                    100,
                    Math.round((org.activeUsersCount / Math.max(1, org.maxUsers)) * 100),
                  );
                  const projPct = Math.min(
                    100,
                    Math.round((org.activeProjectsCount / Math.max(1, org.maxProjects)) * 100),
                  );
                  const isCurrent = org.id === user.activeOrganizationId;
                  return (
                    <tr
                      key={org.id}
                      data-testid={`platform-org-row-${org.slug}`}
                      className="transition hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-cerulean-50 text-cerulean-600 dark:bg-cerulean-500/15 dark:text-cerulean-300">
                            <Building2 className="h-4 w-4" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2 font-bold text-zinc-950 dark:text-white">
                              <span>{org.name}</span>
                              {isCurrent && (
                                <span className="rounded-full bg-cerulean-100 px-2 py-0.5 text-[10px] font-semibold text-cerulean-700 dark:bg-cerulean-500/20 dark:text-cerulean-300">
                                  {isTh ? 'กำลังใช้งาน' : 'Current'}
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-[11px] text-zinc-500">{org.slug}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            org.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                              : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              org.status === 'ACTIVE' ? 'bg-emerald-500' : 'bg-rose-500'
                            }`}
                          />
                          {org.status === 'ACTIVE'
                            ? t('org.statusActive')
                            : t('org.statusSuspended')}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1.5 font-medium text-zinc-700 dark:text-zinc-200">
                          <Users className="h-3.5 w-3.5 text-zinc-400" />
                          <span>
                            {org.activeUsersCount} / {org.maxUsers}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                          <div
                            className={`h-full rounded-full ${
                              userPct >= 100
                                ? 'bg-rose-500'
                                : userPct >= 85
                                  ? 'bg-amber-500'
                                  : 'bg-cerulean-600'
                            }`}
                            style={{ width: `${userPct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1.5 font-medium text-zinc-700 dark:text-zinc-200">
                          <FolderKanban className="h-3.5 w-3.5 text-zinc-400" />
                          <span>
                            {org.activeProjectsCount} / {org.maxProjects}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                          <div
                            className={`h-full rounded-full ${
                              projPct >= 100
                                ? 'bg-rose-500'
                                : projPct >= 85
                                  ? 'bg-amber-500'
                                  : 'bg-cerulean-600'
                            }`}
                            style={{ width: `${projPct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        {org.googleAutoJoinEnabled ? (
                          <span className="rounded-md bg-cerulean-50 px-2 py-0.5 text-[11px] font-medium text-cerulean-700 dark:bg-cerulean-500/15 dark:text-cerulean-300">
                            {org.googleAllowedDomains.length > 0
                              ? org.googleAllowedDomains.join(', ')
                              : 'Auto-Join ON'}
                          </span>
                        ) : (
                          <span className="text-zinc-400">Invite-Only</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={org.status !== 'ACTIVE' || busyOrgId === org.id}
                            onClick={() => void handleSwitchInto(org)}
                            className="inline-flex items-center gap-1 rounded-lg bg-cerulean-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-cerulean-700 disabled:opacity-50"
                          >
                            <ArrowRightLeft className="h-3 w-3" />
                            <span>{t('platform.switchInto')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingOrg(org);
                              setEditName(org.name);
                              setEditMaxUsers(org.maxUsers);
                              setEditMaxProjects(org.maxProjects);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                          >
                            <Settings2 className="h-3 w-3" />
                            <span>{t('platform.editQuota')}</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyOrgId === org.id}
                            onClick={() => void handleToggleStatus(org)}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition disabled:opacity-50 ${
                              org.status === 'ACTIVE'
                                ? 'border-rose-200 text-rose-600 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/40'
                                : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-900/60 dark:text-emerald-400 dark:hover:bg-emerald-950/40'
                            }`}
                          >
                            {org.status === 'ACTIVE' ? (
                              <>
                                <PauseCircle className="h-3 w-3" />
                                <span>{t('platform.suspend')}</span>
                              </>
                            ) : (
                              <>
                                <PlayCircle className="h-3 w-3" />
                                <span>{t('platform.activate')}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Organization Modal */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCreateModal(false);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-zinc-950 dark:text-white">
                {t('platform.createOrgBtn')}
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreateOrg(e)} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  {t('platform.orgName')}
                </label>
                <input
                  data-testid="platform-org-name-input"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!slugTouched) setSlug(slugifyName(e.target.value));
                  }}
                  placeholder={isTh ? 'เช่น บริษัท เอซีเอ็ม จำกัด' : 'e.g. Acme Corporation'}
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 outline-none transition focus:border-cerulean-500 focus:bg-white dark:border-zinc-700 dark:bg-zinc-800 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  {t('platform.orgSlug')}
                </label>
                <input
                  data-testid="platform-org-slug-input"
                  type="text"
                  required
                  minLength={2}
                  maxLength={64}
                  pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                  value={slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setSlug(e.target.value.toLowerCase());
                  }}
                  placeholder="acme-corp"
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-sm text-zinc-900 outline-none transition focus:border-cerulean-500 focus:bg-white dark:border-zinc-700 dark:bg-zinc-800 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    {t('platform.maxUsers')}
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={100000}
                    value={maxUsers}
                    onChange={(e) => setMaxUsers(Number(e.target.value))}
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 outline-none transition focus:border-cerulean-500 focus:bg-white dark:border-zinc-700 dark:bg-zinc-800 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    {t('platform.maxProjects')}
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={10000}
                    value={maxProjects}
                    onChange={(e) => setMaxProjects(Number(e.target.value))}
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 outline-none transition focus:border-cerulean-500 focus:bg-white dark:border-zinc-700 dark:bg-zinc-800 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  {t('platform.initialAdminEmail')}
                </label>
                <input
                  type="email"
                  value={initialAdminEmail}
                  onChange={(e) => setInitialAdminEmail(e.target.value)}
                  placeholder="admin@acme.com"
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 outline-none transition focus:border-cerulean-500 focus:bg-white dark:border-zinc-700 dark:bg-zinc-800 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-xl border border-zinc-200 px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  {t('app.cancel')}
                </button>
                <button
                  data-testid="platform-org-submit-btn"
                  type="submit"
                  disabled={creating}
                  className="rounded-xl bg-cerulean-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cerulean-700 disabled:opacity-50"
                >
                  {creating ? t('app.loading') : t('app.create')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Quota Modal */}
      {editingOrg && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingOrg(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-zinc-950 dark:text-white">
                {t('platform.editQuota')} — {editingOrg.slug}
              </h2>
              <button
                type="button"
                onClick={() => setEditingOrg(null)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveQuota(e)} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  {t('platform.orgName')}
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 outline-none transition focus:border-cerulean-500 focus:bg-white dark:border-zinc-700 dark:bg-zinc-800 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    {t('platform.maxUsers')}
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={100000}
                    value={editMaxUsers}
                    onChange={(e) => setEditMaxUsers(Number(e.target.value))}
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 outline-none transition focus:border-cerulean-500 focus:bg-white dark:border-zinc-700 dark:bg-zinc-800 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    {t('platform.maxProjects')}
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={10000}
                    value={editMaxProjects}
                    onChange={(e) => setEditMaxProjects(Number(e.target.value))}
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 outline-none transition focus:border-cerulean-500 focus:bg-white dark:border-zinc-700 dark:bg-zinc-800 dark:text-white dark:focus:border-cerulean-400 dark:focus:bg-zinc-900"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingOrg(null)}
                  className="rounded-xl border border-zinc-200 px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  {t('app.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="rounded-xl bg-cerulean-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cerulean-700 disabled:opacity-50"
                >
                  {savingEdit ? t('app.loading') : t('app.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
