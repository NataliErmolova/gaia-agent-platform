'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Manual } from '@/components/demo/Manual';
import { Presentation } from '@/components/demo/Presentation';
import { Segmented } from '@/components/ui/tabs';
import { useLang, type Lang } from '@/lib/lang';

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

  const [lang, setLang] = useLang();

  // The shopper's language: the chat, the mandate and every message to the shopper. The operator side stays English.
  const modeSwitch = useMemo(() => (
    <>
      <Segmented<Lang> label="Shopper's language" className="min-w-0 flex-1 md:w-[190px] md:flex-none" value={lang} onChange={setLang}
        items={[{ value: 'en', label: 'English' }, { value: 'ka', label: <span lang="ka">ქართული</span> }]} />
      <Segmented label="Mode" className="min-w-0 flex-1 md:w-[220px] md:flex-none" value={mode} onChange={setMode}
        items={[{ value: 'present', label: 'Presentation' }, { value: 'manual', label: 'Try it' }]} />
    </>
  ), [mode, setMode, lang, setLang]);

  return mode === 'present'
    ? <Presentation modeSwitch={modeSwitch} lang={lang} onExit={() => setMode('manual')} />
    : <Manual modeSwitch={modeSwitch} lang={lang} />;
}
