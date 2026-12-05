'use client';

import '../tokens/tokens.css';
import { useId, useRef, useState, type ReactNode } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBracketsCurly, faFaceSmile, faLink } from '@/components/system/icons';
import { cn } from '@/lib/utils/tailwindMerge';
import { affordance, useAiPrimitive, type AiHint } from '@/lib/ai';
import { aiAnchor, aiRef } from '@/components/ui/aiPrimitiveProps';
import { Button } from '../Button/Button';
import { Field } from '../Field/Field';
import { Input } from '../Input/Input';
import { ActionMenu } from '../Menu/ActionMenu';
import { Popover } from '../Menu/Menu';
import { EmojiPicker } from './EmojiPicker';
import { normalizeUrl, type MessageCapabilities } from './messageFormat';
import { TokenText, type TextToken, type TokenTextHandle } from './TokenText';

/*
  MessageComposer: a message people write for many recipients (a campaign SMS, a template). The
  label-inside field look of Textarea, holding text whose variables ({first_name}) show as chips, with
  a tool row inside the field's foot: insert a variable, an emoji, a link. What it accepts follows
  `capabilities` (SMS: plain text, a link as its address). `footer` sits at the end of the tool row
  (an SMS part count). The value is the stored text (`{first_name}` written out).
*/

export interface MessageComposerProps {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  /** The variables it offers; none hides the variable tool. */
  tokens?: TextToken[];
  /** What a message may hold. Default: plain text with `tokens`, emoji and plain links. */
  capabilities?: MessageCapabilities;
  placeholder?: string;
  description?: ReactNode;
  error?: boolean | ReactNode;
  disabled?: boolean;
  /** At the end of the tool row: a count, a hint. */
  footer?: ReactNode;
  /** A line under the emoji grid (what an emoji costs on SMS). */
  emojiNote?: ReactNode;
  ai?: AiHint;
}

const FRAME =
  'group/composer relative flex min-w-0 flex-col rounded-[var(--ds-radius-2xl)] border bg-[var(--ds-bg-surface-default-1)] border-[color:var(--ds-stroke-default-accent-primary)] transition-[border-color,box-shadow] duration-150 hover:border-[color:var(--ds-stroke-default-accent-tertiary)] hover:[box-shadow:var(--sys-shadow-card)] focus-within:border-[color:var(--ds-stroke-indigo-solid-primary)] focus-within:[box-shadow:var(--ds-shadow-focus-primary)] focus-within:hover:[box-shadow:var(--ds-shadow-focus-primary)]';

export function MessageComposer({
  label,
  value,
  onValueChange,
  tokens = [],
  capabilities,
  placeholder,
  description,
  error,
  disabled = false,
  footer,
  emojiNote,
  ai,
}: MessageComposerProps) {
  const caps: MessageCapabilities = capabilities ?? { variables: tokens.length > 0, emoji: true, links: 'plain', marks: [] };
  const editor = useRef<TokenTextHandle>(null);
  const linkTool = useRef<HTMLSpanElement>(null);
  const id = useId();
  const helperId = `${id}-help`;

  const binding = useAiPrimitive<HTMLDivElement>(
    {
      primitive: 'input',
      type: 'message-field',
      label,
      disabled,
      filled: value.trim() !== '',
      affordances: disabled
        ? []
        : [
            affordance({
              name: 'fill',
              kind: 'invoke',
              effect: ai ? ai.effect ?? 'view' : 'view',
              description: tokens.length ? `Write the message; ${tokens.map(t => `{${t.key}}`).join(', ')} becomes each recipient's ${tokens.map(t => t.label.toLowerCase()).join(', ')}` : 'Write the message',
              params: { type: 'object', properties: { value: { type: 'string' } }, required: ['value'] },
            }),
          ],
      onInvoke: (name, args) => {
        if (name === 'fill' && typeof args?.value === 'string') onValueChange(args.value);
      },
    },
    ai
  );
  const frameRef = aiRef(binding) as React.Ref<HTMLDivElement>;

  const tool = (icon: typeof faLink, text: string) => ({
    intent: 'ghostGray' as const,
    shape: 'pill' as const,
    size: 'sm' as const,
    icon: <FontAwesomeIcon icon={icon} />,
    'aria-label': text,
    title: text,
    disabled,
    ai: false as const,
  });

  return (
    <Field description={description} error={error} helperId={helperId} helperSize="xs">
      <div ref={frameRef} {...aiAnchor(binding.props)} data-ds-component="MessageComposer" className={cn(FRAME, disabled && 'pointer-events-none border-[color:var(--ds-stroke-default-accent-secondary)] bg-transparent opacity-70', !!error && 'border-[color:var(--ds-stroke-error-solid-primary)]')}>
        <span id={`${id}-label`} className="ds-text-p-xs pointer-events-none px-4 pt-2 text-[var(--ds-text-default-tertiary)]">{label}</span>
        <div className="px-4 pb-1 pt-1">
          <TokenText
            ref={editor}
            value={value}
            onChange={onValueChange}
            tokens={caps.variables ? tokens : []}
            capabilities={caps}
            placeholder={placeholder}
            ariaLabel={label}
            disabled={disabled}
            onLinkShortcut={() => linkTool.current?.querySelector('button')?.click()}
          />
        </div>
        <div className="flex min-h-10 items-center gap-1 px-2 pb-2">
          {caps.variables && tokens.length === 1 && (
            <Button {...tool(faBracketsCurly, `Insert ${tokens[0].label.toLowerCase()}`)} onClick={() => editor.current?.insertToken(tokens[0].key)} />
          )}
          {caps.variables && tokens.length > 1 && (
            <ActionMenu
              ariaLabel="Insert a variable"
              items={tokens.map(t => ({ value: t.key, label: t.label }))}
              onSelect={key => editor.current?.insertToken(key)}
              trigger={(toggle, open, props) => <Button {...props} {...tool(faBracketsCurly, 'Insert a variable')} aria-pressed={open} onClick={toggle} />}
            />
          )}
          {caps.emoji && (
            <Popover width={320} trigger={<Button {...tool(faFaceSmile, 'Insert an emoji')} />}>
              {close => <EmojiPicker footer={emojiNote} onSelect={char => { editor.current?.insertText(char); close(); }} />}
            </Popover>
          )}
          {caps.links && (
            <span ref={linkTool} className="flex">
              <LinkTool plain={caps.links === 'plain'} disabled={disabled}
                selected={() => editor.current?.selectedText() ?? ''} onAdd={(url, text) => editor.current?.insertLink(url, text)} />
            </span>
          )}
          {footer && <span className="ds-text-p-xs ms-auto min-w-0 truncate pe-2 text-[var(--ds-text-default-tertiary)]">{footer}</span>}
        </div>
      </div>
    </Field>
  );
}

/** The link tool: the button, and the small form (address; on a rich channel its words) at it. */
function LinkTool({ plain, disabled, selected, onAdd }: {
  plain: boolean;
  disabled: boolean;
  selected: () => string;
  onAdd: (url: string, text?: string) => void;
}) {
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const add = (close: () => void) => {
    const href = normalizeUrl(url);
    if (!href) return setError('Enter a web address, like example.com/offer');
    onAdd(href, plain ? undefined : text || undefined);
    setUrl('');
    setText('');
    setError(null);
    close();
  };
  return (
    <Popover width={320} trigger={<Button intent="ghostGray" shape="pill" size="sm" icon={<FontAwesomeIcon icon={faLink} />} aria-label="Add a link" title="Add a link (⌘K)" disabled={disabled} ai={false}
      onPointerDown={() => { if (!plain) setText(selected()); }} />}>
      {close => (
        <form className="flex flex-col gap-2 p-3" onSubmit={e => { e.preventDefault(); add(close); }}>
          <Input layout="labelInside" label="Web address" placeholder="example.com/offer" value={url} autoFocus error={error ?? undefined}
            description={plain ? 'Shows as the full address; phones make it tappable.' : undefined}
            onChange={e => { setUrl(e.target.value); setError(null); }} ai={{ label: 'Link address', effect: 'view' }} />
          {!plain && <Input layout="labelInside" label="Text" value={text} onChange={e => setText(e.target.value)} ai={{ label: 'Link text', effect: 'view' }} />}
          <div className="flex justify-end">
            <Button type="submit" shape="pill" size="sm" disabled={!url.trim()} ai={{ label: 'Add the link', effect: 'view' }}>Add link</Button>
          </div>
        </form>
      )}
    </Popover>
  );
}
