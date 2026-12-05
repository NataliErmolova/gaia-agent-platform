// Shared by proxy.ts and the login route: the session cookie holds a hash of the password, never the password.
export const AUTH_COOKIE = 'ct_demo_auth';

export async function authToken(password: string): Promise<string> {
  const data = new TextEncoder().encode(`ct-demo:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}
