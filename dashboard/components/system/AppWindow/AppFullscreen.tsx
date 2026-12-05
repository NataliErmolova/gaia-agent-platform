'use client';

import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { AppToolbar, type AppToolbarProps } from '../AppToolbar/AppToolbar';
import { AppLayoutContext, useScreenLayout } from '../responsive';
import { AppWindowBody } from './AppWindowBody';

export interface AppFullscreenProps extends Omit<AppToolbarProps, 'onClose' | 'closeAi' | 'closeDisabled' | 'onMinimize' | 'onOpenInNewTab' | 'actions' | 'windowControls' | 'layout' | 'titleClassName' | 'teamContainer'> {
  children: ReactNode;
}

/** The same toolbar and app body, hosted as a page instead of a modal. */
export function AppFullscreen({ children, className, ...toolbar }: AppFullscreenProps) {
  const layout = useScreenLayout();
  const [teamContainer, setTeamContainer] = useState<HTMLDivElement | null>(null);
  return (
    <div
      data-ds-component="AppFullscreen"
      className={cn('flex h-[100dvh] w-full min-w-0 flex-col overflow-hidden bg-bg-solid-base', className)}
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingRight: 'env(safe-area-inset-right, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        paddingLeft: 'env(safe-area-inset-left, 0px)',
      }}
    >
      <header className="flex shrink-0 items-center p-2 sm-layout:p-4">
        <AppToolbar {...toolbar} layout={layout} teamContainer={teamContainer} windowControls={false} />
      </header>
      <AppLayoutContext.Provider value={layout}>
      <AppWindowBody ref={toolbar.team ? setTeamContainer : undefined} appearance="plain" className="flex-1" islands={toolbar.islands} layout={layout}>
        {children}
      </AppWindowBody>
      </AppLayoutContext.Provider>
    </div>
  );
}
