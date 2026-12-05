'use client';
import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { Shell } from './Shell';

// The sign-in page has no navigation (and makes no API calls before the password is in).
export function ShellGate({ children }: { children: ReactNode }) {
  return usePathname() === '/login' ? <>{children}</> : <Shell>{children}</Shell>;
}
