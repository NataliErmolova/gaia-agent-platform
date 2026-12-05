'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheck, faCopy, faFileCode } from '@/components/system/icons';
import { cn } from '@/lib/utils/tailwindMerge';
import type { AiHint } from '@/lib/ai';
import { Button } from '../Button/Button';
import { Swap } from '../motion';

/*
  CodeBlock: code shown the way an editor shows a file. A header with the file's tab (its name and a
  file glyph) and the Copy button; under it the code in a monospace face with line numbers in a
  gutter, never wrapped (it scrolls sideways), and coloured by kind (tags, attributes, strings,
  keywords, comments) with the system's text tokens, so it reads in light and dark alike.
*/

export type CodeLanguage = 'html' | 'js' | 'json' | 'text';

type Kind = 'tag' | 'attr' | 'string' | 'keyword' | 'comment' | 'punct' | 'plain';

/** The colour of each kind: system text tokens (each has its light and dark value). */
const KIND: Record<Kind, string> = {
  tag: 'text-[var(--ds-text-indigo-tertiary)]',
  attr: 'text-[var(--ds-text-warning-tertiary)]',
  string: 'text-[var(--ds-text-success-tertiary)]',
  keyword: 'text-[var(--ds-text-pink-tertiary)]',
  comment: 'text-[var(--ds-text-default-quaternary)] italic',
  punct: 'text-[var(--ds-text-default-tertiary)]',
  plain: 'text-[var(--ds-text-default-primary)]',
};

const KEYWORDS = /^(?:const|let|var|function|return|new|async|await|if|else|true|false|null|undefined|window|document|import|from|export)$/;

/** One line split into coloured pieces (a light tokenizer for HTML, JS and JSON). */
function tokenize(line: string, language: CodeLanguage): { kind: Kind; text: string }[] {
  if (language === 'text') return [{ kind: 'plain', text: line }];
  const out: { kind: Kind; text: string }[] = [];
  const pattern = /(<!--.*?-->|\/\/.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|(<\/?[A-Za-z][\w-]*|\/?>)|([A-Za-z_:][\w:-]*)(?=\s*=)|([A-Za-z_$][\w$]*)|(=>|[{}()[\];,.=:])/g;
  let at = 0;
  for (const m of line.matchAll(pattern)) {
    const i = m.index ?? 0;
    if (i > at) out.push({ kind: 'plain', text: line.slice(at, i) });
    const [text, comment, string, tag, attr, word, punct] = m;
    const kind: Kind = comment ? 'comment' : string ? 'string' : tag ? 'tag' : attr ? (language === 'html' ? 'attr' : 'plain') : word ? (KEYWORDS.test(word) ? 'keyword' : 'plain') : punct ? 'punct' : 'plain';
    out.push({ kind, text });
    at = i + text.length;
  }
  if (at < line.length) out.push({ kind: 'plain', text: line.slice(at) });
  return out;
}

export interface CodeBlockProps {
  /** The code, as it will be copied. */
  code: string;
  /** The file's name in the header tab ("embed.html"). */
  filename?: string;
  language?: CodeLanguage;
  /** Shows Copy in the header; called after the code is on the clipboard. */
  onCopy?: () => void;
  copyLabel?: string;
  /** Things beside Copy in the header (a Docs link). */
  actions?: ReactNode;
  ai?: AiHint | false;
  /** Placement only. */
  className?: string;
}

export function CodeBlock({ code, filename, language = 'text', onCopy, copyLabel = 'Copy code', actions, ai, className }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const lines = code.replace(/\n$/, '').split('\n');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2000);
      onCopy?.();
    } catch {
      setCopied(false);
    }
  };
  return (
    <div data-ds-component="CodeBlock" className={cn('relative flex min-w-0 flex-col overflow-hidden rounded-[var(--ds-radius-5xl)] ds-ring bg-[var(--sys-well-fill)]', className)}>
      <div className="flex min-w-0 items-center justify-between gap-2 border-b border-[color:var(--sys-border-control)] py-1.5 pe-1.5 ps-3">
        <span className="ds-text-p-xs flex min-w-0 items-center gap-2 font-medium text-[var(--ds-text-default-secondary)]">
          <FontAwesomeIcon icon={faFileCode} className="size-3.5 shrink-0 text-[var(--ds-text-default-tertiary)]" />
          <span className="truncate font-mono">{filename ?? language}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {actions}
          {onCopy !== undefined && (
            <Button intent="white" shape="pill" size="sm" iconSize={12} onClick={() => void copy()}
              ai={ai === false ? false : { label: copyLabel, effect: 'view', ...(ai ?? {}) }}
              iconLeft={<Swap id={copied ? 'done' : 'copy'} className="flex"><FontAwesomeIcon icon={copied ? faCheck : faCopy} /></Swap>}>
              {copied ? 'Copied' : copyLabel}
            </Button>
          )}
        </span>
      </div>
      <div data-ds-scroll-root="" className="overflow-x-auto py-3" role="region" aria-label={filename ?? 'Code'} tabIndex={0}>
        <pre className="ds-text-p-xs m-0 min-w-max font-mono">
          <code className="grid grid-cols-[auto_1fr]">
            {lines.map((line, i) => (
              <span key={i} className="contents">
                <span aria-hidden className="select-none pe-4 ps-4 text-right text-[var(--ds-text-default-quaternary)]">{i + 1}</span>
                <span className="pe-4">
                  {tokenize(line, language).map((piece, j) => <span key={j} className={KIND[piece.kind]}>{piece.text}</span>)}
                  {line === '' ? '​' : null}
                </span>
              </span>
            ))}
          </code>
        </pre>
      </div>
    </div>
  );
}
