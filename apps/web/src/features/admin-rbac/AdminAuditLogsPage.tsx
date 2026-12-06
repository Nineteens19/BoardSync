import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiRequest } from '../../lib/api-client.js';

interface AuditLogRow {
  id: string;
  eventCategory: string;
  action: string;
  resourceType: string;
  severity: string;
  correlationId: string;
  createdAt: string;
}

export function AdminAuditLogsPage() {
  const { t } = useTranslation();
  const [logs, setLogs] = useState<AuditLogRow[]>([]);

  useEffect(() => {
    void apiRequest<{ logs: AuditLogRow[] }>('/api/v1/admin/audit-logs?limit=100')
      .then((res) => setLogs(res.logs))
      .catch(() => undefined);
  }, []);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <h1 className="text-xl font-semibold">{t('nav.adminAudit')}</h1>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
            <tr>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">Severity</th>
              <th className="px-4 py-3">Category / Action</th>
              <th className="px-4 py-3">Resource</th>
              <th className="px-4 py-3">Correlation ID</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 font-mono dark:divide-slate-800">
            {logs.map((log) => (
              <tr key={log.id}>
                <td className="px-4 py-2.5">{new Date(log.createdAt).toLocaleString()}</td>
                <td className="px-4 py-2.5">
                  <span
                    className={`rounded px-1.5 py-0.5 font-semibold ${
                      log.severity === 'ALERT'
                        ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                        : log.severity === 'WARN'
                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {log.severity}
                  </span>
                </td>
                <td className="px-4 py-2.5">
                  {log.eventCategory} / {log.action}
                </td>
                <td className="px-4 py-2.5">{log.resourceType}</td>
                <td className="px-4 py-2.5 text-slate-500">{log.correlationId}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
