/**
 * Access token storage.
 *
 * The token lives in localStorage so a page reload keeps you signed in. The
 * trade-off: any script running on the page (an XSS bug) could read it. An
 * HttpOnly cookie would avoid that, at the cost of CSRF protection; see the
 * security model in docs/security.md.
 */
const STORAGE_KEY = 'farlogin.token';

export function loadToken(): string | null {
  const token = localStorage.getItem(STORAGE_KEY);
  if (token && isExpired(token)) {
    localStorage.removeItem(STORAGE_KEY);
    return null;
  }
  return token;
}

export function saveToken(token: string): void {
  localStorage.setItem(STORAGE_KEY, token);
}

export function clearToken(): void {
  localStorage.removeItem(STORAGE_KEY);
}

/** Reads the token's `exp` claim. The signature is checked by the server, not here. */
export function isExpired(token: string, now = Date.now()): boolean {
  const claims = decodeClaims(token);
  return typeof claims?.exp !== 'number' || claims.exp * 1000 <= now;
}

export function usernameFromToken(token: string): string | undefined {
  const username = decodeClaims(token)?.username;
  return typeof username === 'string' ? username : undefined;
}

function decodeClaims(token: string): Record<string, unknown> | undefined {
  try {
    const payload = token.split('.')[1];
    // JWTs use base64url; atob expects standard base64.
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}
