'use client';

import { ArrowRight, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';

export default function LoginPage() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const res = await fetch('/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }) });
    if (res.ok) {
      const next = new URLSearchParams(window.location.search).get('next');
      window.location.href = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
      return;
    }
    setBusy(false);
    setError('Wrong password');
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-[400px] gap-5 p-6">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground"><ShieldCheck className="size-5" /></span>
          <div className="flex flex-col">
            <h1 className="text-base font-semibold">Control Tower</h1>
            <p className="text-xs text-muted-foreground">AI agents on TBC · GAIA hackathon demo</p>
          </div>
        </div>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="password">Password</Label>
            <Input id="password" type="password" autoFocus autoComplete="current-password" value={password}
              onChange={e => setPassword(e.target.value)} aria-invalid={!!error} className={error ? 'border-danger' : undefined} />
            {error && <p className="text-xs text-danger">{error}</p>}
          </div>
          <Button type="submit" loading={busy} disabled={!password}>Open demo<ArrowRight /></Button>
        </form>
      </Card>
    </main>
  );
}
