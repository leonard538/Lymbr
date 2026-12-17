import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@powersync/react-native';
import { connector, db } from '@/db/database';
import type { ProfileRow } from '@/db/schema';
import { supabase } from '@/lib/supabase';
import { unregisterPush } from '@/features/notifications/push';

interface AuthState {
  session: Session | null;
  /** True until the stored session has been read. */
  loading: boolean;
}

const AuthContext = createContext<AuthState>({ session: null, loading: true });

/**
 * Keeps the Supabase session and connects PowerSync while signed in. Local
 * data is kept when the token expires offline (api.md section 2); it is
 * cleared only on an explicit sign-out.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ session: null, loading: true });

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (mounted) setState({ session: data.session, loading: false });
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setState({ session, loading: false });
    });
    return () => {
      mounted = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const userId = state.session?.user.id ?? null;
  useEffect(() => {
    if (!userId) return;
    db.connect(connector).catch((e: unknown) => console.warn('PowerSync connect failed', e));
  }, [userId]);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

export function useUserId(): string {
  const { session } = useAuth();
  if (!session) throw new Error('useUserId used while signed out');
  return session.user.id;
}

export interface Profile extends Omit<ProfileRow, 'default_unit' | 'display_unit'> {
  id: string;
  default_unit: 'kg' | 'lb';
  display_unit: 'kg' | 'lb';
}

export function useProfile(): { profile: Profile | null; isLoading: boolean } {
  const { session } = useAuth();
  const { data, isLoading } = useQuery<Profile>('SELECT * FROM profiles WHERE id = ?', [
    session?.user.id ?? '',
  ]);
  return { profile: data[0] ?? null, isLoading };
}

/** Signs out and clears this phone's copy of the data. */
export async function signOut() {
  await unregisterPush();
  await db.disconnectAndClear();
  await supabase.auth.signOut();
}
