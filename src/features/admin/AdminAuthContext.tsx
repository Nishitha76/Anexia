import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { AdminSessionUser } from '@/types/admin';
import {
  getAdminSession,
  hasPermission,
  signInAdmin,
  signOutAdmin,
} from '@/services/adminAuthService';
import { AdminAuthContext } from './adminAuthContextValue';

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AdminSessionUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    getAdminSession()
      .then((session) => {
        if (active) setUser(session);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const verified = await signInAdmin(email, password);
    setUser(verified);
  }, []);

  const signOut = useCallback(async () => {
    await signOutAdmin();
    setUser(null);
  }, []);

  const can = useCallback((permission: string) => hasPermission(user, permission), [user]);

  return (
    <AdminAuthContext.Provider value={{ user, isLoading, signIn, signOut, can }}>
      {children}
    </AdminAuthContext.Provider>
  );
}
