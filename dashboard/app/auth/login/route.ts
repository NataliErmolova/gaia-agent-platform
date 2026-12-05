import { NextResponse } from 'next/server';
import { AUTH_COOKIE, authToken } from '@/lib/auth';

export async function POST(req: Request) {
  const password = process.env.DEMO_PASSWORD ?? '';
  const body = (await req.json().catch(() => ({}))) as { password?: string };
  // Constant-time-ish compare through the hashes; a short delay slows guessing.
  const ok = !!password && (await authToken(body.password ?? '')) === (await authToken(password));
  if (!ok) {
    await new Promise(r => setTimeout(r, 600));
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(AUTH_COOKIE, await authToken(password), {
    httpOnly: true, sameSite: 'lax', secure: req.headers.get('x-forwarded-proto') === 'https', path: '/', maxAge: 60 * 60 * 24 * 14,
  });
  return res;
}
