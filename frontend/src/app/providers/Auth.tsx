import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { User } from '../../types/models';
import { api, send, resetSessionTo } from '../../services/client';
import { AuthContext } from './AuthContext';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState('');
  useEffect(() => {
    api<{ user: User | null }>('/auth/me')
      .then((r) => setUser(r.user))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);
  async function logout() {
    try {
      await api('/auth/logout', send('POST'));
    } finally {
      setUser(null);
      // Hard reset so the next login starts from a clean SPA.
      localStorage.removeItem('booking-return');
      resetSessionTo('/login');
    }
  }
  return (
    <AuthContext.Provider value={{ user, setUser, loading, error, logout }}>{children}</AuthContext.Provider>
  );
}
