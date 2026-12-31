import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  getStaffSession,
  hasAnyStaffPermission,
  hasStaffPermission,
  signInStaff,
  signOutStaff,
} from '@/services/staffAuthService';
import type { StaffSessionContext } from '@/types/staff';
import { StaffAuthContext } from './staffAuthContextValue';

export function StaffAuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<StaffSessionContext | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    const resolved = await getStaffSession();
    setSession(resolved);
  }, []);

  useEffect(() => {
    let active = true;
    getStaffSession()
      .then((resolved) => {
        if (active) setSession(resolved);
      })
      .catch(() => {
        if (active) setSession(null);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const verified = await signInStaff(email, password);
    setSession(verified);
  }, []);

  const signOut = useCallback(async () => {
    await signOutStaff();
    setSession(null);
  }, []);

  const can = useCallback(
    (permission: string) => hasStaffPermission(session, permission),
    [session],
  );

  const canAny = useCallback(
    (permissions: string[]) => hasAnyStaffPermission(session, permissions),
    [session],
  );

  return (
    <StaffAuthContext.Provider
      value={{ session, isLoading, signIn, signOut, refreshSession, can, canAny }}
    >
      {children}
    </StaffAuthContext.Provider>
  );
}
