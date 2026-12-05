import { NextResponse, type NextRequest } from 'next/server';
import { AUTH_COOKIE, authToken } from '@/lib/auth';

// Password gate for the whole site, including the forwarded API calls (/ct, /runner).
// The password comes from DEMO_PASSWORD at run time; without it the site stays open (local development).
export async function proxy(req: NextRequest) {
  const password = process.env.DEMO_PASSWORD;
  if (!password) return NextResponse.next();
  const { pathname } = req.nextUrl;
  if (pathname === '/login' || pathname === '/auth/login') return NextResponse.next();
  if (req.cookies.get(AUTH_COOKIE)?.value === (await authToken(password))) return NextResponse.next();
  if (pathname.startsWith('/ct/') || pathname.startsWith('/runner/')) {
    return NextResponse.json({ error: 'sign in first' }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = '/login';
  url.search = pathname === '/' ? '' : `?next=${encodeURIComponent(pathname)}`;
  return NextResponse.redirect(url);
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg|fonts/).*)'] };
