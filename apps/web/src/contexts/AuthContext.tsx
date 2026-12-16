import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AuthUserDto, LoginInput, SetupAdminInput } from '@hktvmall-oms/shared';
import { fetchAuthStatus, fetchMe, login as apiLogin, setupAdmin as apiSetupAdmin } from '@/lib/api';
import { clearAuthToken, getAuthToken, setAuthToken } from '@/lib/auth-storage';

interface AuthContextValue {
  user: AuthUserDto | null;
  initialized: boolean;
  loading: boolean;
  login: (input: LoginInput) => Promise<void>;
  setupFirstAdmin: (input: SetupAdminInput) => Promise<void>;
  logout: () => void;
  refreshAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<AuthUserDto | null>(null);
  const [initialized, setInitialized] = useState(true);
  const [loading, setLoading] = useState(true);

  const refreshAuth = useCallback(async () => {
    setLoading(true);
    try {
      const status = await fetchAuthStatus();
      setInitialized(status.initialized);

      const token = getAuthToken();
      if (status.initialized && token) {
        try {
          const me = await fetchMe();
          setUser(me);
        } catch {
          clearAuthToken();
          setUser(null);
        }
      } else {
        setUser(null);
      }
    } catch {
      // Backend unreachable; keep unauthenticated until reachable
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  useEffect(() => {
    const onUnauthorized = () => {
      clearAuthToken();
      setUser(null);
    };
    window.addEventListener('oms:unauthorized', onUnauthorized);
    return () => window.removeEventListener('oms:unauthorized', onUnauthorized);
  }, []);

  const login = useCallback(async (input: LoginInput) => {
    const res = await apiLogin(input);
    setAuthToken(res.token);
    setUser(res.user);
    setInitialized(true);
  }, []);

  const setupFirstAdmin = useCallback(async (input: SetupAdminInput) => {
    const res = await apiSetupAdmin(input);
    setAuthToken(res.token);
    setUser(res.user);
    setInitialized(true);
  }, []);

  const logout = useCallback(() => {
    clearAuthToken();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        initialized,
        loading,
        login,
        setupFirstAdmin,
        logout,
        refreshAuth,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextValue => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
};
