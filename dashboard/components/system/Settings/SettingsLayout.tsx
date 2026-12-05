'use client';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { Sidebar, type SidebarGroup } from '../Layout/Layout';
import { Panel } from '../Panel/Panel';
import { useAppLayout, type ScreenLayout } from '../responsive';
import { ScrollContainer } from '../ScrollContainer/ScrollContainer';
import { Tabs } from '../Tabs/Tabs';
import '../tokens/semantic.css';
const RAIL_MIN = 720;
export interface SettingsLayoutProps {
    groups: SidebarGroup[];
    value: string;
    onValueChange: (id: string) => void;
    label?: string;
    children: ReactNode;
    className?: string;
}
export function SettingsLayout({ groups, value, onValueChange, label = 'Settings', children, className }: SettingsLayoutProps) {
    const root = useRef<HTMLDivElement>(null);
    const [narrow, setNarrow] = useState(false);
    useLayoutEffect(() => {
        const node = root.current;
        if (!node)
            return;
        const measure = () => setNarrow(node.clientWidth < RAIL_MIN);
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(node);
        return () => ro.disconnect();
    }, []);
    const items = groups.flatMap(g => g.items);
    return (<div ref={root} data-ds-component="SettingsLayout" data-narrow={narrow || undefined} className={cn('flex min-h-0 min-w-0 gap-3', narrow ? 'flex-col' : 'flex-row', className)}>
      {narrow ? (<Tabs items={items.map(i => ({ value: i.id, label: i.label, icon: i.icon }))} value={value} onValueChange={onValueChange} shape="pill" size="sm" aria-label={label} className="shrink-0"/>) : (<div className="relative shrink-0 self-start rounded-[28px] ds-ring bg-bg-solid-primary p-2 [box-shadow:var(--sys-shadow-raised)] dark:shadow-none">
          <Sidebar groups={groups} value={value} onValueChange={onValueChange} label={label} className="w-56"/>
        </div>)}
      <div role="region" aria-label={items.find(i => i.id === value)?.label} className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
        {children}
      </div>
    </div>);
}
export interface SideColumnProps {
    open: boolean;
    onClose: () => void;
    title: string;
    icon?: ReactNode;
    width?: number;
    children: ReactNode;
    layout?: 'auto' | ScreenLayout;
    container?: HTMLElement | null;
    className?: string;
}
export function SideColumn({ open, onClose, title, icon, width = 340, children, layout: layoutProp = 'auto', container, className }: SideColumnProps) {
    const screen = useAppLayout();
    const layout = layoutProp === 'auto' ? screen : layoutProp;
    if (layout === 'phone')
        return (<Panel open={open} onClose={onClose} title={title} icon={icon} layout="phone" container={container} bodyPadding={8}>
        {children}
      </Panel>);
    if (!open)
        return null;
    return (<aside aria-label={title} data-ds-component="SideColumn" className={cn('flex min-h-0 shrink-0 flex-col', className)} style={{ width, maxWidth: '45%' }}>
      <ScrollContainer framed elevated className="h-full" contentClassName="gap-2">
        {children}
      </ScrollContainer>
    </aside>);
}
