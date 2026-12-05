'use client';

import { useState, type ReactNode } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCircleQuestion } from '@/components/system/icons';
import { cn } from '@/lib/utils/tailwindMerge';
import { useAiButton } from '@/components/ui/aiShell';
import { Popover, Tooltip } from '../Menu/Menu';
import { Panel } from '../Panel/Panel';

/*
  Help: the small round (?) beside a title, label or value. Pressing it opens a short explanation
  in a Popover; pressing again, Escape or a press outside closes it. Use it instead of a paragraph
  under every field: the screen keeps one short line, the reason or how-to waits behind the (?).
*/

export interface HelpProps {
  /** The explanation: one to three short sentences (a list or a link is fine). */
  children: ReactNode;
  /** What it explains, for the button's name and the popover's title ("Monthly cap"). */
  topic?: string;
  side?: 'top' | 'bottom' | 'left' | 'right';
  align?: 'start' | 'center' | 'end';
  /**
   * `popover` (default): a small bubble by the (?). `dialog`: a centred panel with the screen dimmed,
   * for an explanation too long or too structured for a bubble (a list of terms and their meanings).
   */
  as?: 'popover' | 'dialog' | 'tooltip';
  className?: string;
}

export function Help({ children, topic, side = 'bottom', align = 'start', as = 'popover', className }: HelpProps) {
  const name = topic ? `About ${topic}` : 'What is this?';
  const hint = useAiButton<HTMLButtonElement>({ ai: as === 'tooltip' ? false : { label: name, effect: 'view', description: 'Shows a short explanation' }, ariaLabel: name });
  const [open, setOpen] = useState(false);
  const buttonClass = cn(
    'inline-flex size-5 shrink-0 items-center justify-center rounded-full align-middle text-text-tertiary outline-none transition-colors hover:bg-[var(--ds-bg-states-gray-accent-default)] hover:text-text-secondary focus-visible:[box-shadow:var(--ds-shadow-focus-gray)] aria-expanded:text-primary-shades-base',
    className
  );
  if (as === 'tooltip') return (
    <Tooltip content={children} side={side}>
      <button type="button" data-ds-component="Help" aria-label={name} className={buttonClass}>
        <FontAwesomeIcon icon={faCircleQuestion} className="size-3" aria-hidden />
      </button>
    </Tooltip>
  );
  if (as === 'dialog')
    return (
      <>
        <button
          type="button"
          {...hint.props}
          data-ds-component="Help"
          aria-label={name}
          title={name}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={event => {
            event.stopPropagation();
            setOpen(true);
          }}
          className={buttonClass}
        >
          <FontAwesomeIcon icon={faCircleQuestion} className="size-3.5" aria-hidden />
        </button>
        <Panel open={open} onClose={() => setOpen(false)} form="dialog" size="md" title={topic ?? 'What is this?'} icon={<FontAwesomeIcon icon={faCircleQuestion} />}>
          <div className="ds-text-p-sm px-1 text-text-secondary">{children}</div>
        </Panel>
      </>
    );
  return (
    <Popover
      side={side}
      align={align}
      width={280}
      title={topic}
      trigger={
        <button
          type="button"
          {...hint.props}
          data-ds-component="Help"
          aria-label={name}
          title={name}
          className={cn(
            'inline-flex size-5 shrink-0 items-center justify-center rounded-full align-middle text-text-tertiary outline-none transition-colors hover:bg-[var(--ds-bg-states-gray-accent-default)] hover:text-text-secondary focus-visible:[box-shadow:var(--ds-shadow-focus-gray)] aria-expanded:text-primary-shades-base',
            className
          )}
        >
          <FontAwesomeIcon icon={faCircleQuestion} className="size-3.5" aria-hidden />
        </button>
      }
    >
      <div className="ds-text-p-sm px-2 pb-1.5 text-text-secondary [&_p+p]:mt-2">{children}</div>
    </Popover>
  );
}
