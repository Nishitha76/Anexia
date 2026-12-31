import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/Button';
import { maskEmail, maskPhone } from '@/lib/adminRules';
import { listCustomers } from '@/services/adminService';
import { AdminBadge, AdminPageHeader, AdminStateBox, PaginationBar } from '../components/AdminUi';

const PAGE_SIZE = 10;

export function AdminCustomersPage() {
  const [search, setSearch] = useState('');
  const [revealPii, setRevealPii] = useState(false);
  const [page, setPage] = useState(1);

  const customersQuery = useQuery({ queryKey: ['admin', 'customers'], queryFn: listCustomers });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (customersQuery.data ?? []).filter(
      (c) => !q || c.fullName.toLowerCase().includes(q) || c.email.toLowerCase().includes(q),
    );
  }, [customersQuery.data, search]);

  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div>
      <AdminPageHeader
        title="Customers"
        description="Restricted customer records (supports guest-order profiles). Contact PII is masked by default."
        actions={
          <Button variant="secondary" onClick={() => setRevealPii((v) => !v)}>
            {revealPii ? 'Mask PII' : 'Reveal PII'}
          </Button>
        }
      />

      <div className="mb-4">
        <input
          type="search"
          aria-label="Search customers"
          placeholder="Search customer name or email..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="h-10 w-full max-w-md rounded-btn border border-line-strong bg-surface-pearl px-3 text-sm"
        />
      </div>

      <AdminStateBox
        isLoading={customersQuery.isLoading}
        error={customersQuery.error instanceof Error ? customersQuery.error : null}
        isEmpty={paged.length === 0}
        emptyTitle="No customer records found"
      >
        <div className="overflow-x-auto rounded-card border border-line-subtle bg-surface-pearl shadow-soft">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line-subtle bg-surface-sand/60 text-xs uppercase text-ink-secondary">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-subtle">
              {paged.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-semibold">{c.fullName || 'Guest'}</td>
                  <td className="px-4 py-3 text-xs">{revealPii ? c.email : maskEmail(c.email)}</td>
                  <td className="px-4 py-3 text-xs">
                    {c.phone ? (revealPii ? c.phone : maskPhone(c.phone)) : '—'}
                  </td>
                  <td className="px-4 py-3 text-xs">{c.isGuestOnly ? 'Guest' : 'Registered'}</td>
                  <td className="px-4 py-3">
                    <AdminBadge tone={c.isArchived ? 'neutral' : 'success'}>
                      {c.isArchived ? 'Archived' : 'Active'}
                    </AdminBadge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <PaginationBar
          page={page}
          totalItems={filtered.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </AdminStateBox>
    </div>
  );
}
