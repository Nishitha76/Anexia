import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { buildCorsHeaders, jsonCorsResponse } from '../_shared/cors.ts';

interface StaffAdminActionBody {
  action: 'create' | 'invite' | 'resend_invite' | 'reset_access' | 'set_status';
  email?: string;
  password?: string;
  displayName?: string;
  department?: string;
  jobTitle?: string;
  phone?: string;
  employeeCode?: string;
  roleIds?: string[];
  accountStatus?: 'invited' | 'active' | 'suspended' | 'deactivated';
  targetUserId?: string;
  statusReason?: string;
  redirectTo?: string;
}

// Request-scoped JSON responder bound inside Deno.serve avoids shared CORS state.

async function assignNonOwnerRoles(
  serviceClient: ReturnType<typeof createClient>,
  targetUserId: string,
  roleIds: string[] | undefined,
  actorUserId: string,
) {
  if (!Array.isArray(roleIds) || roleIds.length === 0) return;
  const { data: safeRoles } = await serviceClient
    .from('admin_roles')
    .select('id, key')
    .in('id', roleIds)
    .neq('key', 'owner_admin');

  if (safeRoles && safeRoles.length > 0) {
    await serviceClient.from('admin_user_roles').upsert(
      safeRoles.map((r) => ({
        user_id: targetUserId,
        role_id: r.id,
        assigned_by: actorUserId,
      })),
      { onConflict: 'user_id,role_id' },
    );
  }
}

Deno.serve(async (req) => {
  const jsonResponse = (body: unknown, status = 200) => jsonCorsResponse(req, body, status);
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: buildCorsHeaders(req) });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return jsonResponse({ error: 'Server environment is missing Supabase credentials.' }, 500);
    }

    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) {
      return jsonResponse({ error: 'Missing Authorization bearer token.' }, 401);
    }

    // Verify caller identity & server-side staff.manage permission using caller JWT
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userRes, error: userErr } = await callerClient.auth.getUser();
    if (userErr || !userRes.user) {
      return jsonResponse({ error: 'Unauthorized caller session.' }, 401);
    }

    const { data: hasPerm, error: permErr } = await callerClient.rpc('has_admin_permission', {
      p_permission: 'staff.manage',
    });

    if (permErr || hasPerm !== true) {
      return jsonResponse({ error: 'Forbidden: staff.manage permission required.' }, 403);
    }

    const serviceClient = createClient(supabaseUrl, serviceRoleKey);
    const body = (await req.json()) as StaffAdminActionBody;

    if (body.action === 'create') {
      const email = (body.email ?? '').trim().toLowerCase();
      const password = body.password ?? '';
      const displayName = (body.displayName ?? '').trim();

      if (!email || !email.includes('@') || displayName.length < 2) {
        return jsonResponse({ error: 'Valid staff email and display name are required.' }, 400);
      }
      if (password.length < 8) {
        return jsonResponse({ error: 'Initial staff password must be at least 8 characters.' }, 400);
      }

      const { data: created, error: createErr } = await serviceClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: displayName },
      });

      if (createErr || !created.user) {
        return jsonResponse(
          { error: createErr?.message || 'Unable to create Supabase Auth staff account.' },
          400,
        );
      }

      const targetUserId = created.user.id;
      const initialStatus = body.accountStatus === 'suspended' ? 'suspended' : 'active';

      const { error: profileErr } = await serviceClient.from('admin_profiles').upsert(
        {
          user_id: targetUserId,
          email,
          display_name: displayName,
          is_active: initialStatus === 'active',
        },
        { onConflict: 'user_id' },
      );
      if (profileErr) {
        return jsonResponse({ error: profileErr.message }, 400);
      }

      const { error: staffErr } = await serviceClient.from('staff_profiles').upsert(
        {
          user_id: targetUserId,
          account_status: initialStatus,
          department: (body.department ?? '').trim(),
          job_title: (body.jobTitle ?? '').trim(),
          phone: (body.phone ?? '').trim(),
          employee_code: (body.employeeCode ?? '').trim(),
          invited_by: userRes.user.id,
          activated_at: initialStatus === 'active' ? new Date().toISOString() : null,
          suspended_at: initialStatus === 'suspended' ? new Date().toISOString() : null,
        },
        { onConflict: 'user_id' },
      );
      if (staffErr) {
        return jsonResponse({ error: staffErr.message }, 400);
      }

      await assignNonOwnerRoles(serviceClient, targetUserId, body.roleIds, userRes.user.id);

      await serviceClient.from('audit_logs').insert({
        actor_user_id: userRes.user.id,
        actor_email: userRes.user.email ?? 'owner_admin',
        action: 'staff.edge_create',
        entity_type: 'staff_profile',
        entity_id: targetUserId,
        summary: `Created staff login account for ${email} (${initialStatus}) via Edge Function`,
      });

      return jsonResponse({ userId: targetUserId, email, accountStatus: initialStatus });
    }

    if (body.action === 'invite') {
      const email = (body.email ?? '').trim().toLowerCase();
      const displayName = (body.displayName ?? '').trim();
      if (!email || !email.includes('@') || displayName.length < 2) {
        return jsonResponse({ error: 'Valid staff email and display name are required.' }, 400);
      }

      const { data: inviteData, error: inviteErr } = await serviceClient.auth.admin.inviteUserByEmail(
        email,
        {
          data: { full_name: displayName },
          redirectTo: body.redirectTo || undefined,
        },
      );

      if (inviteErr || !inviteData.user) {
        return jsonResponse(
          { error: inviteErr?.message || 'Unable to send Supabase Auth invitation.' },
          400,
        );
      }

      const targetUserId = inviteData.user.id;
      const initialStatus = body.accountStatus === 'active' ? 'active' : 'invited';

      const { error: profileErr } = await serviceClient.from('admin_profiles').upsert(
        {
          user_id: targetUserId,
          email,
          display_name: displayName,
          is_active: initialStatus === 'active',
        },
        { onConflict: 'user_id' },
      );
      if (profileErr) {
        return jsonResponse({ error: profileErr.message }, 400);
      }

      const { error: staffErr } = await serviceClient.from('staff_profiles').upsert(
        {
          user_id: targetUserId,
          account_status: initialStatus,
          department: (body.department ?? '').trim(),
          job_title: (body.jobTitle ?? '').trim(),
          phone: (body.phone ?? '').trim(),
          employee_code: (body.employeeCode ?? '').trim(),
          invited_by: userRes.user.id,
          invited_at: new Date().toISOString(),
          activated_at: initialStatus === 'active' ? new Date().toISOString() : null,
        },
        { onConflict: 'user_id' },
      );
      if (staffErr) {
        return jsonResponse({ error: staffErr.message }, 400);
      }

      await assignNonOwnerRoles(serviceClient, targetUserId, body.roleIds, userRes.user.id);

      await serviceClient.from('audit_logs').insert({
        actor_user_id: userRes.user.id,
        actor_email: userRes.user.email ?? 'owner_admin',
        action: 'staff.edge_invite',
        entity_type: 'staff_profile',
        entity_id: targetUserId,
        summary: `Invited staff user ${email} (${initialStatus}) via Edge Function`,
      });

      return jsonResponse({ userId: targetUserId, email, accountStatus: initialStatus });
    }

    if (body.action === 'resend_invite') {
      const targetUserId = body.targetUserId ?? '';
      const email = (body.email ?? '').trim().toLowerCase();
      if (!targetUserId || !email) {
        return jsonResponse({ error: 'targetUserId and email are required.' }, 400);
      }

      const { error: resendErr } = await serviceClient.auth.admin.inviteUserByEmail(email, {
        redirectTo: body.redirectTo || undefined,
      });
      if (resendErr) {
        return jsonResponse({ error: resendErr.message }, 400);
      }

      await serviceClient
        .from('staff_profiles')
        .update({ invited_at: new Date().toISOString(), invited_by: userRes.user.id })
        .eq('user_id', targetUserId);

      await serviceClient.from('audit_logs').insert({
        actor_user_id: userRes.user.id,
        actor_email: userRes.user.email ?? 'owner_admin',
        action: 'staff.resend_invite',
        entity_type: 'staff_profile',
        entity_id: targetUserId,
        summary: `Resent Auth staff invitation to ${email}`,
      });

      return jsonResponse({ userId: targetUserId, email, resent: true });
    }

    if (body.action === 'reset_access') {
      const targetUserId = body.targetUserId ?? '';
      const email = (body.email ?? '').trim().toLowerCase();
      if (!targetUserId || !email) {
        return jsonResponse({ error: 'targetUserId and email are required.' }, 400);
      }

      await serviceClient.auth.admin.signOut(targetUserId);

      const { error: resetErr } = await callerClient.auth.resetPasswordForEmail(email, {
        redirectTo: body.redirectTo || undefined,
      });
      if (resetErr) {
        return jsonResponse({ error: resetErr.message }, 400);
      }

      await serviceClient.from('audit_logs').insert({
        actor_user_id: userRes.user.id,
        actor_email: userRes.user.email ?? 'owner_admin',
        action: 'staff.reset_access',
        entity_type: 'staff_profile',
        entity_id: targetUserId,
        summary: `Revoked active sessions and sent password reset email to ${email}`,
      });

      return jsonResponse({ userId: targetUserId, email, resetSent: true });
    }

    if (body.action === 'set_status') {
      const targetUserId = body.targetUserId ?? '';
      const nextStatus = body.accountStatus;
      if (!targetUserId || !nextStatus) {
        return jsonResponse({ error: 'targetUserId and accountStatus are required.' }, 400);
      }

      const { data: profile } = await serviceClient
        .from('admin_profiles')
        .select('email, display_name')
        .eq('user_id', targetUserId)
        .single();

      if (!profile) {
        return jsonResponse({ error: 'Target staff profile not found.' }, 404);
      }

      const { error: rpcErr } = await callerClient.rpc('admin_manage_staff_member', {
        p_target_user_id: targetUserId,
        p_email: profile.email,
        p_display_name: profile.display_name,
        p_account_status: nextStatus,
        p_status_reason: body.statusReason ?? '',
      });
      if (rpcErr) {
        return jsonResponse({ error: rpcErr.message }, 400);
      }

      if (nextStatus === 'suspended' || nextStatus === 'deactivated') {
        await serviceClient.auth.admin.signOut(targetUserId);
      }

      return jsonResponse({ userId: targetUserId, accountStatus: nextStatus });
    }

    return jsonResponse({ error: 'Unsupported action.' }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected Edge Function error' },
      500,
    );
  }
});
