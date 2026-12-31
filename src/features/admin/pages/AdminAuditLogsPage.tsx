import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { listAuditLogs } from '@/services/adminService';
import { AdminBadge, AdminPageHeader, AdminStateBox } from '../components/AdminUi';

export function AdminAuditLogsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialActor = searchParams.get('actor') ?? '';
  const [actorFilter, setActorFilter] = useState(initialActor);
  const [prefixFilter, setPrefixFilter] = useState('all');

  const logsQuery = useQuery({ queryKey: ['admin', 'audit-logs'], queryFn: listAuditLogs });

  const filteredLogs = useMemo(() => {
    const actorNeedle = actorFilter.trim().toLowerCase();
    return (logsQuery.data ?? []).filter((log) => {
      const matchesActor = !actorNeedle || log.actorEmail.toLowerCase().includes(actorNeedle);
      const matchesPrefix =
        prefixFilter === 'all' || log.action.toLowerCase().startsWith(prefixFilter);
      return matchesActor && matchesPrefix;
    });
  }, [logsQuery.data, actorFilter, prefixFilter]);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Activity & Audit Log"
        description="Immutable append-only audit trail of admin and staff actions."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              aria-label="Filter audit logs by actor email"
              placeholder="Filter by staff/admin email..."
              value={actorFilter}
              onChange={(e) => {
                const next = e.target.value;
                setActorFilter(next);
                if (next) setSearchParams({ actor: next });
                else setSearchParams({});
              }}
              className="h-9 w-56 rounded-btn border border-line-strong bg-surface-pearl px-3 text-xs"
            />
            <select
              aria-label="Filter audit logs by category"
              value={prefixFilter}
              onChange={(e) => setPrefixFilter(e.target.value)}
              className="h-9 rounded-btn border border-line-strong bg-surface-pearl px-3 text-xs"
            >
              <option value="all">All Actions</option>
              <option value="staff.">Staff Provisioning & Fulfilment</option>
              <option value="order.">Order Actions</option>
              <option value="shipment.">Shipment Actions</option>
              <option value="inventory.">Inventory Actions</option>
              <option value="support.">Support Actions</option>
              <option value="task.">Task Actions</option>
            </select>
          </div>
        }
      />

      <AdminStateBox
        isLoading={logsQuery.isLoading}
        error={logsQuery.error instanceof Error ? logsQuery.error : null}
        isEmpty={filteredLogs.length === 0}
        emptyTitle="No matching activity logged yet"
      >
        <div className="overflow-x-auto rounded-card border border-line-subtle bg-surface-pearl shadow-soft">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line-subtle bg-surface-sand/60 text-xs uppercase text-ink-secondary">
              <tr>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Summary</th>
                <th className="px-4 py-3">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-subtle">
              {filteredLogs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-3">
                    <AdminBadge tone="neutral">{log.action}</AdminBadge>
                  </td>
                  <td className="px-4 py-3 text-xs text-ink-secondary">{log.actorEmail}</td>
                  <td className="px-4 py-3">{log.summary}</td>
                  <td className="px-4 py-3 text-xs text-ink-secondary">
                    {new Date(log.createdAt).toLocaleString('en-IN')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AdminStateBox>
    </div>
  );
}
