'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { AppLayoutContext, Island, NavigationIsland, SideNav, SideNavAction, ToolbarIconButton, ToolbarIsland, ViewIsland, useScreenLayout } from '@/components/system';
import {
  faAnglesLeft, faAnglesRight, faBolt, faCartShopping, faFingerprint, faGaugeHigh, faListCheck, faMoon, faScaleBalanced, faShieldHalved, faSun,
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

const NAV_KEY = 'ct-nav-collapsed';

function useCollapsed(): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCollapsed(localStorage.getItem(NAV_KEY) === '1');
  }, []);
  const toggle = useCallback(() => {
    setCollapsed(c => {
      localStorage.setItem(NAV_KEY, c ? '0' : '1');
      return !c;
    });
  }, []);
  return [collapsed, toggle];
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const layout = useScreenLayout();
  const phone = layout === 'phone';
  const [tools, setTools] = useState<ReactNode>(null);
  const [back, setBack] = useState<(() => void) | null>(null);
  const [theme, toggleTheme] = useTheme();
  const [collapsed, toggleCollapsed] = useCollapsed();
  const tower = usePoll(() => api.health(), 5000);
  const run = usePoll(() => runner.health(), 5000);
  const pending = usePoll(() => api.fixes('pending'), 4000);
  const current = VIEWS.slice().reverse().find(v => (v.value === '/' ? path === '/' : path.startsWith(v.value)))?.value ?? '/';
  const towerUp = tower.loading ? null : !tower.error;
  const runnerUp = run.loading ? null : !run.error;
  const approvals = pending.data?.length ?? 0;
  const items = VIEWS.map(v => (v.value === '/approvals' && approvals > 0 ? { ...v, count: approvals } : v));

  const status = towerUp === false
    ? { tone: 'danger' as const, label: 'Tower offline', why: 'The Control Tower doesn’t answer' }
    : runnerUp === false
      ? { tone: 'warning' as const, label: 'Runner offline', why: 'The run starter on :5090 doesn’t answer, so Live can’t start runs' }
      : { tone: towerUp ? ('success' as const) : ('neutral' as const), label: towerUp ? 'Online' : 'Connecting', why: undefined };
  const dot = (
    <span className="relative flex size-4 items-center justify-center">
      <span className={status.tone === 'success' ? 'size-2.5 rounded-full bg-[var(--ds-bg-states-success-solid-default)]' : status.tone === 'neutral' ? 'size-2.5 rounded-full bg-[var(--ds-bg-states-gray-solid-default)]' : status.tone === 'warning' ? 'size-2.5 rounded-full bg-[var(--ds-bg-states-warning-solid-default)]' : 'size-2.5 rounded-full bg-[var(--ds-bg-states-error-solid-default)]'} />
    </span>
  );

  const head = (back || tools) ? (
    <header className="flex h-12 shrink-0 items-center justify-between gap-2">
      <div className="flex items-center gap-2">{back && <NavigationIsland onBack={back} />}</div>
      <div className="flex items-center gap-2">{tools}</div>
    </header>
  ) : null;

  return (
    <AiRegion id="control-tower" label="Control Tower">
      <ToolsContext.Provider value={setTools}>
      <BackContext.Provider value={setBack}>
        <RunnerContext.Provider value={runnerUp}>
          <AppLayoutContext.Provider value={layout}>
          {phone ? (
            <div className="flex h-[100dvh] w-full min-w-0 flex-col gap-2 overflow-hidden bg-bg-solid-base p-2"
              style={{ paddingTop: 'max(8px, env(safe-area-inset-top))', paddingBottom: 'max(8px, env(safe-area-inset-bottom))' }}>
              <header className="flex h-12 shrink-0 items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {back ? <NavigationIsland onBack={back} /> : (
                    <Island size="auto" pad="xs" gap="sm" aria-label="Control Tower">
                      <span className="flex size-8 items-center justify-center rounded-full bg-[var(--brand-app-mark,var(--ds-bg-states-indigo-solid-default))] text-[var(--ds-text-oncolor-primary)] [&_svg]:size-3.5">{icon(faShieldHalved)}</span>
                      {/* The name only when the header has room (no page tools). */}
                      {!tools && <span className="ds-text-p-sm pr-3 font-semibold">Control Tower</span>}
                    </Island>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {tools}
                  <ToolbarIsland aria-label="Theme">
                    <ToolbarIconButton icon={<FontAwesomeIcon icon={theme === 'dark' ? faSun : faMoon} />} label={theme === 'dark' ? 'Light mode' : 'Dark mode'} onClick={toggleTheme} />
                  </ToolbarIsland>
                </div>
              </header>
              <main className="relative min-h-0 flex-1">{children}</main>
              <nav className="flex shrink-0 justify-center">
                <ViewIsland aria-label="Screens" items={items} value={current} onValueChange={v => router.push(v)} minimize="always" ai={{ label: 'Screens' }} />
              </nav>
            </div>
          ) : (
            <div className="flex h-[100dvh] w-full min-w-0 gap-4 overflow-hidden bg-bg-solid-base p-4">
              <SideNav title="Control Tower" icon={icon(faShieldHalved)} items={items} value={current} onValueChange={v => router.push(v)} collapsed={collapsed}
                foot={
                  <>
                    <SideNavAction collapsed={collapsed} icon={dot} label={status.label} />
                    <SideNavAction collapsed={collapsed} icon={<FontAwesomeIcon icon={theme === 'dark' ? faSun : faMoon} />} label={theme === 'dark' ? 'Light mode' : 'Dark mode'} onClick={toggleTheme} />
                    <SideNavAction collapsed={collapsed} icon={<FontAwesomeIcon icon={collapsed ? faAnglesRight : faAnglesLeft} />} label={collapsed ? 'Expand' : 'Collapse'} onClick={toggleCollapsed} />
                  </>
                } />
              <div className="flex min-w-0 flex-1 flex-col gap-4">
                {head}
                <main className="relative min-h-0 flex-1">{children}</main>
              </div>
            </div>
          )}
          </AppLayoutContext.Provider>
        </RunnerContext.Provider>
      </BackContext.Provider>
      </ToolsContext.Provider>
    </AiRegion>
  );
}
