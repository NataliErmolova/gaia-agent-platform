'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Manual } from '@/components/demo/Manual';
import { Presentation } from '@/components/demo/Presentation';
import { Segmented } from '@/components/ui/tabs';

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

  const modeSwitch = useMemo(() => (
    <Segmented label="Mode" className="w-[220px]" value={mode} onChange={setMode}
      items={[{ value: 'present', label: 'Presentation' }, { value: 'manual', label: 'Try it' }]} />
  ), [mode, setMode]);

  return mode === 'present'
    ? <Presentation modeSwitch={modeSwitch} onExit={() => setMode('manual')} />
    : <Manual modeSwitch={modeSwitch} />;
}
