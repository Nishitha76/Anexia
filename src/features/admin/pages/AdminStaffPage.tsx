import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { History, KeyRound, Mail, RefreshCw, ShieldAlert, UserPlus } from 'lucide-react';
import { Button } from '@/components/Button';
import { computeEffectivePermissions, isRestrictedOverridePermission } from '@/lib/staffRules';
import {
  staffInviteSchema,
  staffLinkUuidSchema,
  staffProfileEditSchema,
} from '@/lib/staffValidators';
import {
  assignAdminRole,
  createOrInviteStaffViaEdgeFunction,
  listStaffAndRoles,
  manageStaffMember,
  resendStaffInvitation,
  resetStaffAccess,
  setUserPermissionOverride,
  updateStaffAccountStatus,
} from '@/services/adminService';
import type { AdminProfileWithRoles, AdminRoleSummary } from '@/types/admin';
import { useAdminAuth } from '../adminAuthContextValue';
import { AdminBadge, AdminPageHeader, AdminStateBox } from '../components/AdminUi';

type CreateFormValues = z.input<typeof staffInviteSchema>;
type LinkFormValues = z.input<typeof staffLinkUuidSchema>;
type EditProfileValues = z.input<typeof staffProfileEditSchema>;

function statusTone(status?: string): 'success' | 'warning' | 'error' | 'neutral' {
  if (status === 'active') return 'success';
  if (status === 'invited') return 'warning';
  if (status === 'suspended' || status === 'deactivated') return 'error';
  return 'neutral';
}

export function AdminStaffPage() {
  const { user } = useAdminAuth();
  const queryClient = useQueryClient();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [provisionMode, setProvisionMode] = useState<'create' | 'link'>('create');
  const [extraRoles, setExtraRoles] = useState<string[]>([]);
  const [expandedOverridesFor, setExpandedOverridesFor] = useState<string | null>(null);
  const [editingProfileFor, setEditingProfileFor] = useState<AdminProfileWithRoles | null>(null);
  const [overrideReason, setOverrideReason] = useState('');

  const staffQuery = useQuery({ queryKey: ['admin', 'staff-roles'], queryFn: listStaffAndRoles });

  const createForm = useForm<CreateFormValues>({
    resolver: zodResolver(staffInviteSchema),
    defaultValues: {
      authMode: 'invite',
      email: '',
      password: '',
      displayName: '',
      department: 'Operations',
      jobTitle: 'Staff Operator',
      phone: '',
      employeeCode: '',
      primaryRoleId: '',
      accountStatus: 'invited',
    },
  });

  const authMode = createForm.watch('authMode');

  const linkForm = useForm<LinkFormValues>({
    resolver: zodResolver(staffLinkUuidSchema),
    defaultValues: {
      targetUserId: '',
      email: '',
      displayName: '',
      department: 'Operations',
      jobTitle: 'Staff Operator',
      phone: '',
      employeeCode: '',
      primaryRoleId: '',
      accountStatus: 'active',
      statusReason: '',
    },
  });

  const editProfileForm = useForm<EditProfileValues>({
    resolver: zodResolver(staffProfileEditSchema),
  });

  const invalidateStaff = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'staff-roles'] });
  };

  const roleMutation = useMutation({
    mutationFn: (params: { targetUserId: string; roleId: string; assign: boolean }) =>
      assignAdminRole(params, user?.email ?? 'admin'),
    onSuccess: () => {
      setErrorMsg(null);
      setSuccessMsg('Role assignment updated.');
      invalidateStaff();
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Role update failed'),
  });

  const createMutation = useMutation({
    mutationFn: (values: CreateFormValues) => {
      const parsed = staffInviteSchema.parse(values);
      const combinedRoles = Array.from(new Set([parsed.primaryRoleId, ...extraRoles])).filter(
        Boolean,
      );
      return createOrInviteStaffViaEdgeFunction({
        authMode: parsed.authMode,
        email: parsed.email,
        password: parsed.password,
        displayName: parsed.displayName,
        department: parsed.department,
        jobTitle: parsed.jobTitle,
        phone: parsed.phone,
        employeeCode: parsed.employeeCode,
        accountStatus: parsed.accountStatus,
        roleIds: combinedRoles,
      });
    },
    onSuccess: (res) => {
      setErrorMsg(null);
      setSuccessMsg(`Provisioned staff account ${res.email} (status: ${res.accountStatus}).`);
      createForm.reset();
      setExtraRoles([]);
      invalidateStaff();
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Staff creation failed'),
  });

  const linkMutation = useMutation({
    mutationFn: async (values: LinkFormValues) => {
      const parsed = staffLinkUuidSchema.parse(values);
      await manageStaffMember(parsed);
      if (parsed.primaryRoleId) {
        await assignAdminRole(
          { targetUserId: parsed.targetUserId, roleId: parsed.primaryRoleId, assign: true },
          user?.email ?? 'admin',
        );
      }
    },
    onSuccess: () => {
      setErrorMsg(null);
      setSuccessMsg('Staff profile provisioned / linked cleanly.');
      linkForm.reset();
      invalidateStaff();
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Unable to link user UUID'),
  });

  const saveEditMutation = useMutation({
    mutationFn: (values: EditProfileValues) => {
      if (!editingProfileFor) throw new Error('No staff profile selected');
      const parsed = staffProfileEditSchema.parse(values);
      return manageStaffMember({
        targetUserId: editingProfileFor.userId,
        email: editingProfileFor.email,
        displayName: parsed.displayName,
        department: parsed.department,
        jobTitle: parsed.jobTitle,
        phone: parsed.phone,
        employeeCode: parsed.employeeCode,
        accountStatus: editingProfileFor.accountStatus ?? 'active',
        statusReason: parsed.statusReason,
      });
    },
    onSuccess: () => {
      setErrorMsg(null);
      setSuccessMsg('Staff profile details updated.');
      setEditingProfileFor(null);
      invalidateStaff();
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Profile update failed'),
  });

  const statusMutation = useMutation({
    mutationFn: (params: {
      member: AdminProfileWithRoles;
      accountStatus: 'invited' | 'active' | 'suspended' | 'deactivated';
      statusReason?: string;
    }) => updateStaffAccountStatus(params),
    onSuccess: () => {
      setErrorMsg(null);
      setSuccessMsg('Staff account status updated.');
      invalidateStaff();
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Status update failed'),
  });

  const resendInviteMutation = useMutation({
    mutationFn: (member: AdminProfileWithRoles) =>
      resendStaffInvitation({ targetUserId: member.userId, email: member.email }),
    onSuccess: (_, member) => {
      setErrorMsg(null);
      setSuccessMsg(`Resent invitation email to ${member.email}.`);
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Unable to resend invite'),
  });

  const resetAccessMutation = useMutation({
    mutationFn: (member: AdminProfileWithRoles) =>
      resetStaffAccess(
        { targetUserId: member.userId, email: member.email },
        user?.email ?? 'owner_admin',
      ),
    onSuccess: (_, member) => {
      setErrorMsg(null);
      setSuccessMsg(`Password reset email sent for ${member.email}.`);
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Unable to reset access'),
  });

  const overrideMutation = useMutation({
    mutationFn: (params: {
      targetUserId: string;
      permissionKey: string;
      effect: 'grant' | 'deny' | 'clear';
      reason?: string;
    }) => setUserPermissionOverride(params),
    onSuccess: () => {
      setErrorMsg(null);
      setSuccessMsg('Permission override updated.');
      invalidateStaff();
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Override update failed'),
  });

  const rolesList: AdminRoleSummary[] = staffQuery.data?.roles ?? [];
  const starterNonOwnerRoles = rolesList.filter((r) => r.key !== 'owner_admin');
  const allPermissionKeys = (staffQuery.data?.permissionsCatalog ?? []).map((p) => p.key);

  const renderEffectivePreview = (member: AdminProfileWithRoles) => {
    const rolePerms = rolesList
      .filter((r) => member.roleIds.includes(r.id))
      .flatMap((r) => r.permissions);
    return computeEffectivePermissions({
      roleKeys: member.roleKeys ?? [],
      rolePermissions: rolePerms,
      overrides: member.overrides ?? [],
      allPermissionKeys: allPermissionKeys.length > 0 ? allPermissionKeys : undefined,
    });
  };

  const startEditingProfile = (member: AdminProfileWithRoles) => {
    setEditingProfileFor(member);
    editProfileForm.reset({
      displayName: member.displayName,
      department: member.department ?? '',
      jobTitle: member.jobTitle ?? '',
      phone: member.phone ?? '',
      employeeCode: member.employeeCode ?? '',
      statusReason: member.statusReason ?? '',
    });
  };

  return (
    <div className="space-y-8">
      <AdminPageHeader
        title="Staff & Access Management"
        description="Admin-controlled staff provisioning, role assignment, permission overrides, status lifecycle, and access reset. Self-registration in /staff is disabled."
      />

      {staffQuery.data && !staffQuery.data.phase3SchemaReady && (
        <div className="rounded-card border border-status-warning/40 bg-[#FBF4E6] p-4 text-xs text-ink-primary">
          <p className="font-semibold">Phase 3 Staff Migration Not Yet Executed</p>
          <p className="mt-1 text-ink-secondary">
            Run <code>supabase/migrations/202612040002_phase3_staff_system.sql</code> in Supabase
            SQL Editor to enable staff account statuses, permission overrides, and the `/staff`
            operational workspace.
          </p>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="rounded-btn bg-[#FBEBEC] p-3 text-xs text-status-error">
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="rounded-btn border border-status-success/30 bg-[#E9F4EE] p-3 text-xs text-status-success">
          {successMsg}
        </div>
      )}

      <AdminStateBox
        isLoading={staffQuery.isLoading}
        error={staffQuery.error instanceof Error ? staffQuery.error : null}
        isEmpty={!staffQuery.data}
        emptyTitle="Staff & roles unavailable"
      >
        {staffQuery.data && (
          <div className="space-y-8">
            <section className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl">Create or Provision Staff Account</h2>
                  <p className="text-xs text-ink-secondary">
                    Create staff login credentials or send a secure invitation via Supabase Auth,
                    then assign a predefined role.
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant={provisionMode === 'create' ? 'primary' : 'secondary'}
                    className="min-h-[36px] px-3 text-xs"
                    onClick={() => setProvisionMode('create')}
                  >
                    <UserPlus className="mr-1.5 h-3.5 w-3.5" />
                    Create / Invite Staff
                  </Button>
                  <Button
                    type="button"
                    variant={provisionMode === 'link' ? 'primary' : 'secondary'}
                    className="min-h-[36px] px-3 text-xs"
                    onClick={() => setProvisionMode('link')}
                  >
                    <KeyRound className="mr-1.5 h-3.5 w-3.5" />
                    Link Auth UUID
                  </Button>
                </div>
              </div>

              {provisionMode === 'create' ? (
                <form
                  onSubmit={createForm.handleSubmit((v) => createMutation.mutate(v))}
                  className="mt-5 grid gap-4 md:grid-cols-3"
                >
                  <div>
                    <label className="block text-xs font-semibold">Provisioning Method *</label>
                    <select
                      {...createForm.register('authMode')}
                      onChange={(e) => {
                        const mode = e.target.value as 'invite' | 'password';
                        createForm.setValue('authMode', mode);
                        createForm.setValue(
                          'accountStatus',
                          mode === 'password' ? 'active' : 'invited',
                        );
                      }}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                    >
                      <option value="invite">Send Secure Email Invitation</option>
                      <option value="password">Create Account with Initial Password</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold">Work Email *</label>
                    <input
                      type="email"
                      {...createForm.register('email')}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                      placeholder="packer@anexia.in"
                    />
                    {createForm.formState.errors.email && (
                      <p className="mt-1 text-xs text-status-error">
                        {createForm.formState.errors.email.message}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold">Full / Display Name *</label>
                    <input
                      type="text"
                      {...createForm.register('displayName')}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                      placeholder="Riya Sharma"
                    />
                    {createForm.formState.errors.displayName && (
                      <p className="mt-1 text-xs text-status-error">
                        {createForm.formState.errors.displayName.message}
                      </p>
                    )}
                  </div>

                  {authMode === 'password' && (
                    <div>
                      <label className="block text-xs font-semibold">Initial Password *</label>
                      <input
                        type="password"
                        autoComplete="new-password"
                        {...createForm.register('password')}
                        className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                        placeholder="Min. 8 characters"
                      />
                      {createForm.formState.errors.password && (
                        <p className="mt-1 text-xs text-status-error">
                          {createForm.formState.errors.password.message}
                        </p>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold">Primary Staff Role *</label>
                    <select
                      {...createForm.register('primaryRoleId')}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                    >
                      <option value="">Select predefined role...</option>
                      {starterNonOwnerRoles.map((role) => (
                        <option key={role.id} value={role.id}>
                          {role.name}
                        </option>
                      ))}
                    </select>
                    {createForm.formState.errors.primaryRoleId && (
                      <p className="mt-1 text-xs text-status-error">
                        {createForm.formState.errors.primaryRoleId.message}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold">Department</label>
                    <input
                      type="text"
                      {...createForm.register('department')}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                      placeholder="Fulfilment"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold">Job Title</label>
                    <input
                      type="text"
                      {...createForm.register('jobTitle')}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                      placeholder="Order Processor"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold">Work Phone</label>
                    <input
                      type="text"
                      {...createForm.register('phone')}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                      placeholder="+91 98XXXXXXXX"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold">Employee Code</label>
                    <input
                      type="text"
                      {...createForm.register('employeeCode')}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                      placeholder="ALR-OPS-01"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold">Initial Account Status</label>
                    <select
                      {...createForm.register('accountStatus')}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                    >
                      {authMode === 'invite' && (
                        <option value="invited">Invited (blocked until activated)</option>
                      )}
                      <option value="active">Active immediately</option>
                      <option value="suspended">Suspended</option>
                    </select>
                  </div>

                  <div className="md:col-span-3">
                    <p className="mb-2 text-xs font-semibold">
                      Optional Additional Roles (Non-Owner)
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {starterNonOwnerRoles.map((role) => {
                        const checked = extraRoles.includes(role.id);
                        return (
                          <button
                            key={role.id}
                            type="button"
                            onClick={() =>
                              setExtraRoles((prev) =>
                                checked ? prev.filter((id) => id !== role.id) : [...prev, role.id],
                              )
                            }
                            className={`rounded-btn border px-3 py-1.5 text-xs font-semibold ${
                              checked
                                ? 'border-brand-burgundy bg-brand-burgundy text-ink-on-dark'
                                : 'border-line-strong bg-surface-ivory text-ink-primary'
                            }`}
                          >
                            {checked ? `✓ ${role.name}` : `+ ${role.name}`}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="md:col-span-3">
                    <Button type="submit" disabled={createMutation.isPending}>
                      {createMutation.isPending
                        ? 'Provisioning Staff...'
                        : authMode === 'password'
                          ? 'Create Staff Account'
                          : 'Send Staff Invitation'}
                    </Button>
                  </div>
                </form>
              ) : (
                <form
                  onSubmit={linkForm.handleSubmit((v) => linkMutation.mutate(v))}
                  className="mt-5 grid gap-4 md:grid-cols-3"
                >
                  <div>
                    <label className="block text-xs font-semibold">Auth User UUID *</label>
                    <input
                      type="text"
                      {...linkForm.register('targetUserId')}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 font-mono text-xs"
                      placeholder="00000000-0000-0000-0000-000000000000"
                    />
                    {linkForm.formState.errors.targetUserId && (
                      <p className="mt-1 text-xs text-status-error">
                        {linkForm.formState.errors.targetUserId.message}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold">Work Email *</label>
                    <input
                      type="email"
                      {...linkForm.register('email')}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold">Display Name *</label>
                    <input
                      type="text"
                      {...linkForm.register('displayName')}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold">Starter Role</label>
                    <select
                      {...linkForm.register('primaryRoleId')}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                    >
                      <option value="">Assign later...</option>
                      {starterNonOwnerRoles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold">Department</label>
                    <input
                      type="text"
                      {...linkForm.register('department')}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold">Job Title</label>
                    <input
                      type="text"
                      {...linkForm.register('jobTitle')}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold">Work Phone</label>
                    <input
                      type="text"
                      {...linkForm.register('phone')}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold">Employee Code</label>
                    <input
                      type="text"
                      {...linkForm.register('employeeCode')}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold">Account Status</label>
                    <select
                      {...linkForm.register('accountStatus')}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                    >
                      <option value="active">Active</option>
                      <option value="invited">Invited</option>
                      <option value="suspended">Suspended</option>
                      <option value="deactivated">Deactivated</option>
                    </select>
                  </div>
                  <div className="md:col-span-3">
                    <Button type="submit" disabled={linkMutation.isPending}>
                      {linkMutation.isPending ? 'Saving...' : 'Provision / Link Staff Profile'}
                    </Button>
                  </div>
                </form>
              )}
            </section>

            <section className="space-y-3">
              <h2 className="font-display text-2xl">Staff & Admin Accounts</h2>
              <div className="space-y-4">
                {staffQuery.data.admins.map((member) => {
                  const isOwner = (member.roleKeys ?? []).includes('owner_admin');
                  const effectivePerms = renderEffectivePreview(member);
                  const overridesOpen = expandedOverridesFor === member.userId;
                  const editingThis = editingProfileFor?.userId === member.userId;

                  return (
                    <div
                      key={member.userId}
                      className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="font-semibold text-ink-primary">{member.displayName}</p>
                          <p className="text-xs text-ink-secondary">
                            {member.email}
                            {member.phone ? ` · ${member.phone}` : ''}
                            {member.department ? ` · ${member.department}` : ''}
                            {member.jobTitle ? ` · ${member.jobTitle}` : ''}
                            {member.employeeCode ? ` (${member.employeeCode})` : ''}
                          </p>
                          {member.statusReason && (
                            <p className="mt-1 text-[11px] text-ink-secondary">
                              Status note: {member.statusReason}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <AdminBadge tone={statusTone(member.accountStatus)}>
                            {member.accountStatus ?? (member.isActive ? 'active' : 'deactivated')}
                          </AdminBadge>
                          {staffQuery.data?.phase3SchemaReady && (
                            <select
                              aria-label={`Account status for ${member.email}`}
                              value={member.accountStatus ?? 'active'}
                              disabled={statusMutation.isPending}
                              onChange={(e) =>
                                statusMutation.mutate({
                                  member,
                                  accountStatus: e.target.value as
                                    'invited' | 'active' | 'suspended' | 'deactivated',
                                })
                              }
                              className="h-8 rounded-btn border border-line-strong bg-surface-ivory px-2 text-xs"
                            >
                              <option value="active">Active</option>
                              <option value="invited">Invited</option>
                              <option value="suspended">Suspended</option>
                              <option value="deactivated">Deactivated</option>
                            </select>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        {staffQuery.data?.phase3SchemaReady && (
                          <button
                            type="button"
                            onClick={() =>
                              editingThis ? setEditingProfileFor(null) : startEditingProfile(member)
                            }
                            className="rounded-btn border border-line-strong bg-surface-ivory px-2.5 py-1 text-xs font-medium hover:border-brand-burgundy"
                          >
                            {editingThis ? 'Close Edit' : 'Edit Profile Details'}
                          </button>
                        )}
                        {member.accountStatus === 'invited' && (
                          <button
                            type="button"
                            disabled={resendInviteMutation.isPending}
                            onClick={() => resendInviteMutation.mutate(member)}
                            className="inline-flex items-center gap-1 rounded-btn border border-line-strong bg-surface-ivory px-2.5 py-1 text-xs font-medium hover:border-brand-burgundy"
                          >
                            <Mail className="h-3 w-3" />
                            Resend Invite
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={resetAccessMutation.isPending}
                          onClick={() => resetAccessMutation.mutate(member)}
                          className="inline-flex items-center gap-1 rounded-btn border border-line-strong bg-surface-ivory px-2.5 py-1 text-xs font-medium hover:border-brand-burgundy"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Reset Password / Access
                        </button>
                        <Link
                          to={`/admin/audit-logs?actor=${encodeURIComponent(member.email)}`}
                          className="inline-flex items-center gap-1 rounded-btn border border-line-strong bg-surface-ivory px-2.5 py-1 text-xs font-medium hover:border-brand-burgundy"
                        >
                          <History className="h-3 w-3" />
                          Review Activity Logs
                        </Link>
                      </div>

                      {editingThis && (
                        <form
                          onSubmit={editProfileForm.handleSubmit((v) => saveEditMutation.mutate(v))}
                          className="mt-4 grid gap-3 rounded-btn border border-line-subtle bg-surface-ivory p-4 md:grid-cols-3"
                        >
                          <div>
                            <label className="block text-[11px] font-semibold">
                              Display Name *
                            </label>
                            <input
                              type="text"
                              {...editProfileForm.register('displayName')}
                              className="mt-1 h-9 w-full rounded-btn border border-line-strong bg-surface-pearl px-2.5 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold">Department</label>
                            <input
                              type="text"
                              {...editProfileForm.register('department')}
                              className="mt-1 h-9 w-full rounded-btn border border-line-strong bg-surface-pearl px-2.5 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold">Job Title</label>
                            <input
                              type="text"
                              {...editProfileForm.register('jobTitle')}
                              className="mt-1 h-9 w-full rounded-btn border border-line-strong bg-surface-pearl px-2.5 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold">Work Phone</label>
                            <input
                              type="text"
                              {...editProfileForm.register('phone')}
                              className="mt-1 h-9 w-full rounded-btn border border-line-strong bg-surface-pearl px-2.5 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold">Employee Code</label>
                            <input
                              type="text"
                              {...editProfileForm.register('employeeCode')}
                              className="mt-1 h-9 w-full rounded-btn border border-line-strong bg-surface-pearl px-2.5 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold">Status Note</label>
                            <input
                              type="text"
                              {...editProfileForm.register('statusReason')}
                              className="mt-1 h-9 w-full rounded-btn border border-line-strong bg-surface-pearl px-2.5 text-xs"
                            />
                          </div>
                          <div className="md:col-span-3">
                            <Button
                              type="submit"
                              className="min-h-[36px] px-4 text-xs"
                              disabled={saveEditMutation.isPending}
                            >
                              {saveEditMutation.isPending ? 'Saving...' : 'Save Staff Profile'}
                            </Button>
                          </div>
                        </form>
                      )}

                      <div className="mt-4 flex flex-wrap gap-2">
                        {rolesList.map((role) => {
                          const assigned = member.roleIds.includes(role.id);
                          return (
                            <button
                              key={role.id}
                              type="button"
                              disabled={roleMutation.isPending}
                              onClick={() =>
                                roleMutation.mutate({
                                  targetUserId: member.userId,
                                  roleId: role.id,
                                  assign: !assigned,
                                })
                              }
                              className={`rounded-btn border px-3 py-1.5 text-xs font-semibold ${
                                assigned
                                  ? 'border-brand-burgundy bg-brand-burgundy text-ink-on-dark'
                                  : 'border-line-strong bg-surface-ivory text-ink-primary hover:border-brand-burgundy'
                              }`}
                            >
                              {assigned ? `✓ ${role.name}` : `+ ${role.name}`}
                            </button>
                          );
                        })}
                      </div>

                      <div className="mt-4 rounded-btn border border-line-subtle bg-surface-ivory p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[11px] font-semibold text-brand-burgundy-soft">
                            Effective Permissions ({effectivePerms.length}):{' '}
                            <span className="font-normal text-ink-secondary">
                              {effectivePerms.join(', ') || 'None'}
                            </span>
                          </p>
                          {staffQuery.data?.phase3SchemaReady && !isOwner && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedOverridesFor(overridesOpen ? null : member.userId)
                              }
                              className="text-xs font-semibold text-brand-burgundy underline"
                            >
                              {overridesOpen ? 'Hide Overrides' : 'Configure Overrides'}
                            </button>
                          )}
                        </div>

                        {overridesOpen && !isOwner && (
                          <div className="mt-3 space-y-3 border-t border-line-subtle pt-3">
                            <div className="flex items-center gap-2 text-[11px] text-ink-secondary">
                              <ShieldAlert className="h-3.5 w-3.5 text-status-warning" />
                              <span>
                                Deny always overrides role grants. <code>staff.manage</code>,{' '}
                                <code>tax.manage</code>, and <code>settings.manage</code> cannot be
                                overridden.
                              </span>
                            </div>
                            <input
                              type="text"
                              value={overrideReason}
                              onChange={(e) => setOverrideReason(e.target.value)}
                              placeholder="Optional audit reason for override..."
                              className="h-8 w-full rounded-btn border border-line-strong bg-surface-pearl px-2.5 text-xs"
                            />
                            <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
                              {(staffQuery.data?.permissionsCatalog ?? []).map((perm) => {
                                const restricted = isRestrictedOverridePermission(perm.key);
                                const current = (member.overrides ?? []).find(
                                  (o) => o.permissionKey === perm.key,
                                );
                                return (
                                  <div
                                    key={perm.key}
                                    className="flex items-center justify-between gap-2 rounded-btn border border-line-subtle bg-surface-pearl px-2.5 py-1.5 text-xs"
                                  >
                                    <span className="truncate font-mono text-[11px]">
                                      {perm.key}
                                    </span>
                                    {restricted ? (
                                      <span className="text-[10px] text-ink-secondary">
                                        Protected
                                      </span>
                                    ) : (
                                      <select
                                        aria-label={`Override ${perm.key} for ${member.email}`}
                                        value={current?.effect ?? 'inherit'}
                                        disabled={overrideMutation.isPending}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          overrideMutation.mutate({
                                            targetUserId: member.userId,
                                            permissionKey: perm.key,
                                            effect:
                                              val === 'inherit'
                                                ? 'clear'
                                                : (val as 'grant' | 'deny'),
                                            reason: overrideReason,
                                          });
                                        }}
                                        className="rounded border border-line-strong bg-surface-ivory px-1.5 py-0.5 text-[11px]"
                                      >
                                        <option value="inherit">Inherit role</option>
                                        <option value="grant">Grant (+)</option>
                                        <option value="deny">Deny (-)</option>
                                      </select>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="space-y-3">
              <h2 className="font-display text-2xl">Least-Privilege Role Matrix</h2>
              <div className="grid gap-4 md:grid-cols-2">
                {rolesList.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-card border border-line-subtle bg-surface-pearl p-4"
                  >
                    <p className="font-semibold">{r.name}</p>
                    <p className="text-xs text-ink-secondary">{r.description}</p>
                    <p className="mt-2 text-[11px] text-brand-burgundy-soft">
                      Permissions: {r.permissions.join(', ') || 'None'}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </AdminStateBox>
    </div>
  );
}
