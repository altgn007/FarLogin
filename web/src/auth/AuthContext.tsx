import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { api, UNAUTHORIZED_EVENT } from '../api/client';
import { AuthContext } from './context';
import { clearToken, loadToken, saveToken, usernameFromToken } from './token';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState(loadToken);

  const login = useCallback(async (username: string, password: string) => {
    const { accessToken } = await api.login(username, password);
    saveToken(accessToken);
    setToken(accessToken);
  }, []);

  const logout = useCallback(() => {
    clearToken();
    setToken(null);
  }, []);

  // The API client fires this when the server answers 401 (e.g. token expired).
  useEffect(() => {
    window.addEventListener(UNAUTHORIZED_EVENT, logout);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, logout);
  }, [logout]);

  const value = useMemo(
    () => ({ token, username: token ? usernameFromToken(token) : undefined, login, logout }),
    [token, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
