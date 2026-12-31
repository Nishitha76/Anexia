import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '@/components/Button';
import { staffOwnProfileSchema } from '@/lib/staffValidators';
import { updateOwnStaffProfile } from '@/services/staffService';
import { useStaffAuth } from '../staffAuthContextValue';
import { StaffBadge, StaffPageHeader } from '../components/StaffUi';

type ProfileFormValues = z.input<typeof staffOwnProfileSchema>;

export function StaffProfilePage() {
  const { session, refreshSession } = useStaffAuth();
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const form = useForm<ProfileFormValues>({
    resolver: zodResolver(staffOwnProfileSchema),
    defaultValues: {
      displayName: session?.displayName ?? '',
      phone: session?.phone ?? '',
    },
  });

  const saveMutation = useMutation({
    mutationFn: (values: ProfileFormValues) => {
      const parsed = staffOwnProfileSchema.parse(values);
      return updateOwnStaffProfile(parsed);
    },
    onSuccess: async () => {
      setErrorMsg(null);
      setStatusMsg('Profile updated.');
      await refreshSession();
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Unable to save profile'),
  });

  if (!session) return null;

  return (
    <div className="space-y-8">
      <StaffPageHeader
        title="My Staff Profile & Access"
        description="View your verified database roles, overrides, and effective permissions. Roles and account status can be changed only by an Owner Administrator."
      />

      {errorMsg && (
        <div role="alert" className="rounded-btn bg-[#FBEBEC] p-3 text-xs text-status-error">
          {errorMsg}
        </div>
      )}

      {statusMsg && (
        <div className="rounded-btn border border-status-success/30 bg-[#E9F4EE] p-3 text-xs text-status-success">
          {statusMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))}
          className="rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft"
        >
          <h2 className="font-display text-2xl">Personal Details</h2>
          <div className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary">Work Email</label>
              <input
                type="text"
                disabled
                value={session.email}
                className="mt-1 h-10 w-full rounded-btn border border-line-subtle bg-surface-sand/40 px-3 text-sm text-ink-secondary"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-ink-secondary">Department</label>
                <input
                  type="text"
                  disabled
                  value={session.department || 'Unassigned'}
                  className="mt-1 h-10 w-full rounded-btn border border-line-subtle bg-surface-sand/40 px-3 text-sm text-ink-secondary"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-secondary">Job Title</label>
                <input
                  type="text"
                  disabled
                  value={session.jobTitle || 'Staff Operator'}
                  className="mt-1 h-10 w-full rounded-btn border border-line-subtle bg-surface-sand/40 px-3 text-sm text-ink-secondary"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold">Display Name *</label>
              <input
                type="text"
                {...form.register('displayName')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
              {form.formState.errors.displayName && (
                <p className="mt-1 text-xs text-status-error">
                  {form.formState.errors.displayName.message}
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold">Work Phone</label>
              <input
                type="text"
                {...form.register('phone')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
            </div>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Update Display Name & Phone'}
            </Button>
          </div>
        </form>

        <div className="space-y-4 rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft">
          <h2 className="font-display text-2xl">Verified Access Scope</h2>
          <div>
            <p className="text-xs font-semibold text-ink-secondary">Account Status</p>
            <div className="mt-1">
              <StaffBadge tone={session.accountStatus === 'active' ? 'success' : 'error'}>
                {session.accountStatus}
              </StaffBadge>
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold text-ink-secondary">Assigned Roles</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {session.roles.map((r) => (
                <StaffBadge key={r.key} tone="brand">
                  {r.name}
                </StaffBadge>
              ))}
            </div>
          </div>
          {session.overrides.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-ink-secondary">Per-User Overrides</p>
              <ul className="mt-1 space-y-1 text-xs">
                {session.overrides.map((o) => (
                  <li key={o.permissionKey}>
                    <span className="font-mono">{o.permissionKey}</span> →{' '}
                    <strong>{o.effect.toUpperCase()}</strong>
                    {o.reason ? ` (${o.reason})` : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <p className="text-xs font-semibold text-ink-secondary">
              Effective Permissions ({session.permissions.length})
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {session.permissions.map((perm) => (
                <span
                  key={perm}
                  className="rounded border border-line-subtle bg-surface-ivory px-2 py-0.5 font-mono text-[11px]"
                >
                  {perm}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
