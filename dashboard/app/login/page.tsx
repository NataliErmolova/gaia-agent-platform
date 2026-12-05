'use client';
import { useState, type FormEvent } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faShieldHalved, faArrowRight } from '@/components/system/icons';
import { Button, Input, PanelCard } from '@/components/system';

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
      <div className="w-full max-w-[420px]">
        <PanelCard title="Control Tower" icon={<FontAwesomeIcon icon={faShieldHalved} />}>
          <form onSubmit={submit} className="flex flex-col gap-3">
            <Input layout="labelInside" type="password" label="Password" autoFocus autoComplete="current-password"
              value={password} onChange={e => setPassword(e.target.value)} error={error || undefined} ai={false} />
            <Button type="submit" intent="filledPrimary" shape="pill" fullWidth loading={busy} disabled={!password}
              iconRight={<FontAwesomeIcon icon={faArrowRight} />} ai={false}>Open demo</Button>
          </form>
        </PanelCard>
      </div>
    </main>
  );
}
