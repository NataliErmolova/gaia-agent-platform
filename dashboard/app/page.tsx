'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Island, Tabs } from '@/components/system';
import { Manual } from '@/components/demo/Manual';
import { Presentation } from '@/components/demo/Presentation';

const MODE_KEY = 'ct-live-mode';
type Mode = 'present' | 'manual';

export default function LivePage() {
  const [mode, setModeState] = useState<Mode>('present');
  useEffect(() => {
    const saved = sessionStorage.getItem(MODE_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved === 'manual') setModeState('manual');
  }, []);
  const setMode = useCallback((m: Mode) => {
    sessionStorage.setItem(MODE_KEY, m);
    setModeState(m);
  }, []);

  const modeSwitch = useMemo(() => (
    <Island size="auto" pad="xs">
      <Tabs size="xs" shape="pill" aria-label="Mode" value={mode} onValueChange={v => setMode(v as Mode)}
        items={[{ value: 'present', label: 'Presentation' }, { value: 'manual', label: 'Try it' }]} />
    </Island>
  ), [mode, setMode]);

  return mode === 'present'
    ? <Presentation modeSwitch={modeSwitch} onExit={() => setMode('manual')} />
    : <Manual modeSwitch={modeSwitch} />;
}
