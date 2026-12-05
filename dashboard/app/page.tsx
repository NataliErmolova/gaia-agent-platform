'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Manual } from '@/components/demo/Manual';
import { Presentation } from '@/components/demo/Presentation';
import { Segmented } from '@/components/ui/tabs';
import { useLang, useT } from '@/lib/i18n';

const MODE_KEY = 'ct-live-mode';
type Mode = 'present' | 'manual';

export default function LivePage() {
  const [mode, setModeState] = useState<Mode>('present');
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (sessionStorage.getItem(MODE_KEY) === 'manual') setModeState('manual');
  }, []);
  const setMode = useCallback((m: Mode) => {
    sessionStorage.setItem(MODE_KEY, m);
    setModeState(m);
  }, []);

  const { lang } = useLang();
  const { t } = useT();

  const modeSwitch = useMemo(() => (
    <Segmented label={t.mode} className="min-w-0 flex-1 md:w-[240px] md:flex-none" value={mode} onChange={setMode}
      items={[{ value: 'present', label: t.presentation }, { value: 'manual', label: t.tryIt }]} />
  ), [mode, setMode, t]);

  return mode === 'present'
    ? <Presentation modeSwitch={modeSwitch} lang={lang} onExit={() => setMode('manual')} />
    : <Manual modeSwitch={modeSwitch} lang={lang} />;
}
