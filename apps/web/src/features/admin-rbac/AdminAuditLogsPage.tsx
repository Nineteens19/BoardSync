import { ScrollText } from 'lucide-react';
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
  const { t, i18n } = useTranslation();
  const isTh = i18n.language === 'th';
  const [logs, setLogs] = useState<AuditLogRow[]>([]);

  useEffect(() => {
    void apiRequest<{ logs: AuditLogRow[] }>('/api/v1/admin/audit-logs?limit=100')
      .then((res) => setLogs(res.logs))
      .catch(() => undefined);
  }, []);

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t('nav.adminAudit')}
        </h1>
        <p className="mt-0.5 text-xs text-slate-500">
          {isTh
            ? 'บันทึกเหตุการณ์ความปลอดภัย การเข้าสู่ระบบ และการเปลี่ยนแปลงสำคัญในระบบ (100 รายการล่าสุด)'
            : 'Security trail of authentication, RBAC changes, and key operational events (latest 100).'}
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        {logs.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-10 text-center text-xs text-slate-400">
            <ScrollText className="h-7 w-7 text-slate-300" />
            {isTh ? 'ยังไม่มีบันทึก Audit Log' : 'No audit logs recorded yet.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                <tr>
                  <th className="whitespace-nowrap px-4 py-3">
                    {isTh ? 'วัน-เวลา' : 'Timestamp'}
                  </th>
                  <th className="whitespace-nowrap px-4 py-3">
                    {isTh ? 'ระดับ' : 'Severity'}
                  </th>
                  <th className="whitespace-nowrap px-4 py-3">
                    {isTh ? 'หมวดหมู่ / การกระทำ' : 'Category / Action'}
                  </th>
                  <th className="whitespace-nowrap px-4 py-3">
                    {isTh ? 'ทรัพยากร' : 'Resource'}
                  </th>
                  <th className="whitespace-nowrap px-4 py-3">Correlation ID</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                          log.severity === 'ALERT'
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                            : log.severity === 'WARN'
                              ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {log.severity}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-slate-800 dark:text-slate-100">
                      {log.eventCategory} / <span className="font-semibold">{log.action}</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {log.resourceType}
                    </td>
                    <td
                      title={log.correlationId}
                      className="max-w-[160px] truncate px-4 py-2.5 font-mono text-[11px] text-slate-400"
                    >
                      {log.correlationId}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
