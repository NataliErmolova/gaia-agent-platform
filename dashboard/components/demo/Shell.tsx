'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { AppFullscreen, StatusPill, ToolbarIconButton, ToolbarIsland, ViewIsland } from '@/components/system';
import {
  faBolt, faCartShopping, faFingerprint, faGaugeHigh, faListCheck, faMoon, faScaleBalanced, faShieldHalved, faSun,
} from '@/components/system/icons';
import { AiRegion } from '@/lib/ai';
import { api, runner } from '@/lib/api';
import { usePoll } from '@/lib/usePoll';

const icon = (i: Parameters<typeof FontAwesomeIcon>[0]['icon']) => <FontAwesomeIcon icon={i} className="h-4 w-4" />;

const VIEWS = [
  { value: '/', label: 'Live', icon: icon(faBolt) },
  { value: '/overview', label: 'Overview', icon: icon(faGaugeHigh) },
  { value: '/approvals', label: 'Approvals', icon: icon(faListCheck) },
  { value: '/purchases', label: 'Purchases', icon: icon(faCartShopping) },
  { value: '/rules', label: 'Rules', icon: icon(faScaleBalanced) },
  { value: '/audit', label: 'Audit', icon: icon(faFingerprint) },
];

/** A page can put its own tools in the header, before the status island. */
const ToolsContext = createContext<(node: ReactNode) => void>(() => {});
export function useHeaderTools(node: ReactNode) {
  const set = useContext(ToolsContext);
  useEffect(() => {
    set(node);
    return () => set(null);
  }, [set, node]);
}

/** A page one level deep sets where Back goes (the toolbar shows Back after the app name). */
const BackContext = createContext<(fn: (() => void) | null) => void>(() => {});
export function useHeaderBack(fn: (() => void) | null) {
  const set = useContext(BackContext);
  useEffect(() => {
    set(fn ? () => fn : null);
    return () => set(null);
  }, [set, fn]);
}

/** Whether the run starter (Python runner) answers; the Live screen needs it. */
const RunnerContext = createContext<boolean | null>(null);
export const useRunnerOnline = () => useContext(RunnerContext);

function useTheme(): ['light' | 'dark', () => void] {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTheme(document.documentElement.classList.contains('dark') ? 'dark' : 'light');
  }, []);
  const toggle = useCallback(() => {
    setTheme(t => {
      const next = t === 'dark' ? 'light' : 'dark';
      document.documentElement.classList.remove(t);
      document.documentElement.classList.add(next);
      localStorage.setItem('ct-theme', next);
      return next;
    });
  }, []);
  return [theme, toggle];
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [tools, setTools] = useState<ReactNode>(null);
  const [back, setBack] = useState<(() => void) | null>(null);
  const [theme, toggleTheme] = useTheme();
  const tower = usePoll(() => api.health(), 5000);
  const run = usePoll(() => runner.health(), 5000);
  const pending = usePoll(() => api.fixes('pending'), 4000);
  const current = VIEWS.slice().reverse().find(v => (v.value === '/' ? path === '/' : path.startsWith(v.value)))?.value ?? '/';
  const towerUp = tower.loading ? null : !tower.error;
  const runnerUp = run.loading ? null : !run.error;
  const approvals = pending.data?.length ?? 0;
  const items = VIEWS.map(v => (v.value === '/approvals' && approvals > 0 ? { ...v, count: approvals } : v));

  return (
    <AiRegion id="control-tower" label="Control Tower">
      <ToolsContext.Provider value={setTools}>
      <BackContext.Provider value={setBack}>
        <RunnerContext.Provider value={runnerUp}>
          <AppFullscreen
            title="Control Tower"
            icon={<FontAwesomeIcon icon={faShieldHalved} />}
            onBack={back ?? undefined}
            depth={back ? 1 : 0}
            leading={<ViewIsland key="views" aria-label="Screens" items={items} value={current} onValueChange={v => router.push(v)} ai={{ label: 'Screens' }} />}
            trailing={[
              tools ? <div key="tools">{tools}</div> : null,
              <ToolbarIsland key="status" aria-label="Status">
                <span className="flex items-center gap-1 px-1">
                  {towerUp === false ? (
                    <StatusPill tone="danger" title="The Control Tower doesn’t answer">Tower offline</StatusPill>
                  ) : runnerUp === false ? (
                    <StatusPill tone="warning" title="The run starter on :5090 doesn’t answer, so Live can’t start runs">Runner offline</StatusPill>
                  ) : (
                    <StatusPill tone={towerUp ? 'success' : 'neutral'}>{towerUp ? 'Online' : 'Connecting'}</StatusPill>
                  )}
                </span>
                <ToolbarIconButton icon={<FontAwesomeIcon icon={theme === 'dark' ? faSun : faMoon} />} label={theme === 'dark' ? 'Light mode' : 'Dark mode'} onClick={toggleTheme} />
              </ToolbarIsland>,
            ]}
          >
            {children}
          </AppFullscreen>
        </RunnerContext.Provider>
      </BackContext.Provider>
      </ToolsContext.Provider>
    </AiRegion>
  );
}
