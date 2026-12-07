import { createContext } from 'react';

export interface AuthState {
  token: string | null;
  username: string | undefined;
  login(username: string, password: string): Promise<void>;
  logout(): void;
}

export const AuthContext = createContext<AuthState | null>(null);
