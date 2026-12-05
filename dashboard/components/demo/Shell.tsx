'use client';

import { motion } from 'framer-motion';
import {
  ChevronsLeft, ChevronsRight, Fingerprint, Gauge, Languages, ListChecks, Moon, Scale, ShieldCheck, ShoppingCart, Sun, Zap, ArrowLeft,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Toaster } from 'sonner';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipProvider } from '@/components/ui/tooltip';
import { api, runner } from '@/lib/api';
import { useLang, useT, type Dict } from '@/lib/i18n';
import { cn } from '@/lib/cn';
import { SPRING } from '@/lib/motion';
import { usePoll } from '@/lib/usePoll';

const VIEWS: { href: string; key: keyof Dict['nav']; icon: typeof Zap }[] = [
  { href: '/', key: 'live', icon: Zap },
  { href: '/overview', key: 'overview', icon: Gauge },
  { href: '/approvals', key: 'approvals', icon: ListChecks },
  { href: '/purchases', key: 'purchases', icon: ShoppingCart },
  { href: '/rules', key: 'rules', icon: Scale },
  { href: '/audit', key: 'audit', icon: Fingerprint },
];

/** A page can put its own tools in the header. */
const ToolsContext = createContext<(node: ReactNode) => void>(() => {});
export function useHeaderTools(node: ReactNode) {
  const set = useContext(ToolsContext);
  useEffect(() => {
    set(node);
    return () => set(null);
  }, [set, node]);
}

/** A page one level deep sets where Back goes. */
const BackContext = createContext<(fn: (() => void) | null) => void>(() => {});
export function useHeaderBack(fn: (() => void) | null) {
  const set = useContext(BackContext);
  useEffect(() => {
    set(fn ? () => fn : null);
    return () => set(null);
  }, [set, fn]);
}

/** Whether the run starter answers; the Live screen needs it. */
const RunnerContext = createContext<boolean | null>(null);
export const useRunnerOnline = () => useContext(RunnerContext);

/** Phone layout below 768px wide. */
export function useIsPhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return phone;
}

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

function useCollapsed(): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCollapsed(localStorage.getItem('ct-nav-collapsed') === '1');
  }, []);
  const toggle = useCallback(() => {
    setCollapsed(c => {
      localStorage.setItem('ct-nav-collapsed', c ? '0' : '1');
      return !c;
    });
  }, []);
  return [collapsed, toggle];
}

function Brand({ showName }: { showName: boolean }) {
  const { t, lang } = useT();
  return (
    <div className="flex h-10 items-center gap-2.5 px-1.5">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground"><ShieldCheck className="size-4" /></span>
      {showName && (
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-sm font-semibold">Control Tower</span>
          <span className="truncate text-[11px] text-muted-foreground">{lang === 'ka'
            ? <><span className="font-semibold text-primary">TBC</span>-ის აგენტები · <span className="text-accent">GAIA</span></>
            : <>{t.brandSub} <span className="font-semibold text-primary">TBC</span> · <span className="text-accent">GAIA</span></>}</span>
        </span>
      )}
    </div>
  );
}

function NavItem({ href, label, icon: Icon, active, collapsed, count }: { href: string; label: string; icon: typeof Zap; active: boolean; collapsed: boolean; count?: number }) {
  const link = (
    <Link href={href} aria-current={active ? 'page' : undefined}
      className={cn('relative flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        active ? 'text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
      {active && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-xl bg-primary-soft" transition={SPRING.snappy} />}
      <Icon className="relative size-4 shrink-0" />
      {!collapsed && <span className="relative truncate">{label}</span>}
      {!!count && (
        <span className={cn('relative flex h-5 min-w-5 items-center justify-center rounded-full bg-warning px-1.5 text-[11px] font-semibold text-white tabular-nums', collapsed ? 'absolute -right-0.5 -top-0.5' : 'ml-auto')}>{count}</span>
      )}
    </Link>
  );
  return collapsed ? <Tooltip content={label} side="right">{link}</Tooltip> : link;
}

function FootItem({ icon, label, onClick, collapsed }: { icon: ReactNode; label: string; onClick?: () => void; collapsed: boolean }) {
  const cls = 'flex h-9 w-full items-center gap-3 rounded-xl px-3 text-sm text-muted-foreground [&_svg]:size-4';
  const el = onClick
    ? <button type="button" onClick={onClick} aria-label={label} className={cn(cls, 'hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}>{icon}{!collapsed && <span className="truncate">{label}</span>}</button>
    : <div className={cls} aria-label={label}>{icon}{!collapsed && <span className="truncate">{label}</span>}</div>;
  return collapsed ? <Tooltip content={label} side="right">{el}</Tooltip> : el;
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const phone = useIsPhone();
  const { t } = useT();
  const { lang, setLang } = useLang();
  const [tools, setTools] = useState<ReactNode>(null);
  const [back, setBack] = useState<(() => void) | null>(null);
  const [theme, toggleTheme] = useTheme();
  const [collapsed, toggleCollapsed] = useCollapsed();
  const tower = usePoll(() => api.health(), 5000);
  const run = usePoll(() => runner.health(), 5000);
  const pending = usePoll(() => api.fixes('pending'), 4000);
  const towerUp = tower.loading ? null : !tower.error;
  const runnerUp = run.loading ? null : !run.error;
  const approvals = pending.data?.length ?? 0;
  const isActive = (href: string) => (href === '/' ? path === '/' : path.startsWith(href));

  const status = towerUp === false
    ? { dot: 'bg-danger', label: t.towerOffline }
    : runnerUp === false
      ? { dot: 'bg-warning', label: t.runnerOffline }
      : { dot: towerUp ? 'bg-success' : 'bg-muted-foreground', label: towerUp ? t.online : t.connecting };
  const switchLang = () => setLang(lang === 'ka' ? 'en' : 'ka');
  const langIcon = <Languages />;
  const dot = <span className="flex size-4 items-center justify-center"><span className={cn('size-2.5 rounded-full', status.dot)} /></span>;
  const themeIcon = theme === 'dark' ? <Sun /> : <Moon />;
  const themeLabel = theme === 'dark' ? t.lightMode : t.darkMode;

  const head = (back || tools) ? (
    <header className="flex min-h-10 shrink-0 flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2">{back && <Button variant="outline" size="sm" onClick={back}><ArrowLeft />{t.back}</Button>}</div>
      <div className="flex flex-wrap items-center gap-2">{tools}</div>
    </header>
  ) : null;

  return (
    <TooltipProvider delayDuration={200}>
      <ToolsContext.Provider value={setTools}>
        <BackContext.Provider value={setBack}>
          <RunnerContext.Provider value={runnerUp}>
            {phone ? (
              <div className="flex h-[100dvh] w-full min-w-0 flex-col gap-2 overflow-hidden p-2"
                style={{ paddingTop: 'max(8px, env(safe-area-inset-top))', paddingBottom: 'max(8px, env(safe-area-inset-bottom))' }}>
                <header className="flex min-h-10 shrink-0 items-center justify-between gap-2">
                  {back ? <Button variant="outline" size="sm" onClick={back}><ArrowLeft />{t.back}</Button> : !tools && <Brand showName />}
                  <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
                    {tools}
                    <Button variant="outline" size={tools ? 'icon' : 'sm'} aria-label={t.languageLabel} title={t.languageLabel} onClick={switchLang} lang={lang === 'ka' ? 'en' : 'ka'}>
                      {tools ? <Languages /> : t.language}
                    </Button>
                    <Button variant="outline" size="icon" aria-label={themeLabel} onClick={toggleTheme}>{themeIcon}</Button>
                  </div>
                </header>
                <main className="relative min-h-0 flex-1">{children}</main>
                <nav aria-label={t.screens} className="flex shrink-0 justify-between rounded-2xl border bg-card p-1 shadow-card">
                  {VIEWS.map(v => (
                    <Link key={v.href} href={v.href} aria-label={t.nav[v.key]} aria-current={isActive(v.href) ? 'page' : undefined}
                      className={cn('relative flex h-11 flex-1 items-center justify-center rounded-xl', isActive(v.href) ? 'bg-primary-soft text-primary' : 'text-muted-foreground')}>
                      <v.icon className="size-5" />
                      {v.href === '/approvals' && approvals > 0 && <span className="absolute right-2 top-1.5 size-2 rounded-full bg-warning" />}
                    </Link>
                  ))}
                </nav>
              </div>
            ) : (
              <div className="flex h-[100dvh] w-full min-w-0 gap-4 overflow-hidden p-4">
                <motion.nav aria-label={t.screens} initial={false} animate={{ width: collapsed ? 68 : 232 }} transition={SPRING.smooth}
                  className="flex shrink-0 flex-col gap-4 overflow-hidden rounded-3xl border bg-card p-2.5 shadow-card">
                  <Brand showName={!collapsed} />
                  <div className="flex flex-col gap-1">
                    {VIEWS.map(v => <NavItem key={v.href} href={v.href} icon={v.icon} label={t.nav[v.key]} active={isActive(v.href)} collapsed={collapsed} count={v.href === '/approvals' ? approvals : undefined} />)}
                  </div>
                  <div className="mt-auto flex flex-col gap-0.5 border-t pt-2">
                    <FootItem collapsed={collapsed} icon={dot} label={status.label} />
                    <FootItem collapsed={collapsed} icon={langIcon} label={t.language} onClick={switchLang} />
                    <FootItem collapsed={collapsed} icon={themeIcon} label={themeLabel} onClick={toggleTheme} />
                    <FootItem collapsed={collapsed} icon={collapsed ? <ChevronsRight /> : <ChevronsLeft />} label={collapsed ? t.expand : t.collapse} onClick={toggleCollapsed} />
                  </div>
                </motion.nav>
                <div className="flex min-w-0 flex-1 flex-col gap-4">
                  {head}
                  <main className="relative min-h-0 flex-1">{children}</main>
                </div>
              </div>
            )}
            <Toaster position="bottom-center" richColors closeButton theme={theme} containerAriaLabel={t.notifications} toastOptions={{ closeButtonAriaLabel: t.close }} />
          </RunnerContext.Provider>
        </BackContext.Provider>
      </ToolsContext.Provider>
    </TooltipProvider>
  );
}
