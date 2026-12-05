'use client';
import { createContext, useContext, type ReactNode } from 'react';
import { TitleIsland } from '../Layer/Layer';
export interface CardHeadStyle {
    title: 'text' | 'badge';
    fold: boolean;
}
const DEFAULT: CardHeadStyle = { title: 'text', fold: true };
const CardHeadContext = createContext<CardHeadStyle>(DEFAULT);
export function CardHeads({ title = 'text', fold = true, children }: Partial<CardHeadStyle> & {
    children: ReactNode;
}) {
    return <CardHeadContext.Provider value={{ title, fold }}>{children}</CardHeadContext.Provider>;
}
export const useCardHeads = () => useContext(CardHeadContext);
export function headBand(padding = 16): {
    className: string;
    style: {
        marginInline: number;
        marginTop: number;
        marginBottom: number;
        paddingInline: number;
    };
} {
    return {
        className: '',
        style: { marginInline: -padding, marginTop: -(padding - 16), marginBottom: 0, paddingInline: 24 },
    };
}
export function CardTitle({ children, className, icon, count }: {
    children: ReactNode;
    className?: string;
    icon?: ReactNode;
    count?: number;
}) {
    const { title } = useCardHeads();
    if (title === 'badge')
        return (<h3 data-ds-text="" className={['flex min-w-0', className].filter(Boolean).join(' ')}>
        <TitleIsland icon={icon} iconBg="bg-[var(--ds-bg-states-gray-accent-default)]" iconFg="text-text-secondary" title={children} count={count} fluid className="ds-text-p-sm max-w-full"/>
      </h3>);
    return <h3 data-ds-text="" className={['ds-text-p-md min-w-0 truncate font-semibold text-[var(--ds-text-default-primary)]', className].filter(Boolean).join(' ')}>{children}</h3>;
}
