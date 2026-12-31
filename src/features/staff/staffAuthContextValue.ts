import { createContext, useContext } from 'react';
import type { StaffSessionContext } from '@/types/staff';

export interface StaffAuthContextValue {
  session: StaffSessionContext | null;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
  can: (permission: string) => boolean;
  canAny: (permissions: string[]) => boolean;
}

export const StaffAuthContext = createContext<StaffAuthContextValue | null>(null);

export function useStaffAuth(): StaffAuthContextValue {
  const ctx = useContext(StaffAuthContext);
  if (!ctx) {
    throw new Error('useStaffAuth must be used inside StaffAuthProvider');
  }
  return ctx;
}
