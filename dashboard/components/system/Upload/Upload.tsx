'use client';

import { useId, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowUpFromBracket, faFile, faFileImage, faFileLines, faFilePdf, faFileSpreadsheet, faFileVideo, faRotateRight, faTrashCan } from '@/components/system/icons';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { cn } from '@/lib/utils/tailwindMerge';
import { Button } from '../Button/Button';

/*
  DropZone + FileTile: adding files (main has 6+ drop zones, none shared, and the document import
  flow twice). The zone takes a drop or a press (it opens the file picker), says what it accepts and
  what went wrong (wrong type, too big); FileTile shows one file with its progress and its errors.
  On touch screens there's nothing to drag onto, so the zone reads "Choose files".
*/

export interface DropZoneProps {
  onFiles: (files: File[]) => void;
  /** `accept` for the picker and the drop check (".pdf,image/*"). */
  accept?: string;
  multiple?: boolean;
  /** Largest file, bytes. */
  maxSize?: number;
  /** "PDF, Word or text, up to 20 MB". */
  hint?: ReactNode;
  title?: ReactNode;
  disabled?: boolean;
  /** `card` (a big area), `compact` (one line, inside a form). */
  size?: 'card' | 'compact';
  className?: string;
}

const matches = (file: File, accept?: string) => {
  if (!accept) return true;
  return accept.split(',').some(raw => {
    const a = raw.trim().toLowerCase();
    if (!a) return false;
    if (a.startsWith('.')) return file.name.toLowerCase().endsWith(a);
    if (a.endsWith('/*')) return file.type.toLowerCase().startsWith(a.slice(0, -1));
    return file.type.toLowerCase() === a;
  });
};

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

export function DropZone({ onFiles, accept, multiple = true, maxSize, hint, title, disabled = false, size = 'card', className }: DropZoneProps) {
  const input = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const take = (list: FileList | null) => {
    if (!list || disabled) return;
    let files = Array.from(list);
    if (!multiple) files = files.slice(0, 1);
    const wrong = files.filter(f => !matches(f, accept));
    const big = maxSize ? files.filter(f => f.size > maxSize) : [];
    const ok = files.filter(f => !wrong.includes(f) && !big.includes(f));
    setProblem(
      wrong.length ? `${wrong.map(f => f.name).join(', ')}: this type of file can’t be added.` : big.length ? `${big.map(f => f.name).join(', ')}: larger than ${formatBytes(maxSize!)}.` : null
    );
    if (ok.length) onFiles(ok);
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    take(event.dataTransfer.files);
  };
  const label = title ?? (multiple ? 'Drop files here or choose them' : 'Drop a file here or choose one');
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <button
        type="button"
        disabled={disabled}
        aria-describedby={hint ? hintId : undefined}
        onClick={() => input.current?.click()}
        onDragOver={event => {
          event.preventDefault();
          if (!disabled) setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        data-ds-component="DropZone"
        data-over={over || undefined}
        className={cn(
          'flex w-full min-w-0 items-center rounded-4xl border border-dashed text-left outline-none transition-colors duration-150 focus-visible:[box-shadow:var(--ds-shadow-focus-primary)]',
          size === 'card' ? 'flex-col justify-center gap-3 px-6 py-10 text-center' : 'gap-3 px-4 py-3',
          over ? 'border-primary-shades-base bg-primary-fill-quaternary' : 'border-stroke-primary bg-bg-solid-base hover:border-text-tertiary',
          disabled && 'cursor-not-allowed opacity-50'
        )}
      >
        <span className={cn('flex shrink-0 items-center justify-center rounded-full relative ds-ring bg-bg-solid-primary text-primary-shades-base [box-shadow:var(--sys-shadow-card)] dark:shadow-none', size === 'card' ? 'size-12 [&_svg]:size-5' : 'size-9 [&_svg]:size-4')}>
          <FontAwesomeIcon icon={faArrowUpFromBracket} aria-hidden />
        </span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="ds-text-p-sm font-medium text-text-primary">
            <span className="[@media(hover:none)]:hidden">{label}</span>
            <span className="hidden [@media(hover:none)]:inline">{multiple ? 'Choose files' : 'Choose a file'}</span>
          </span>
          {hint && (
            <span id={hintId} className="ds-text-p-xs text-text-tertiary">
              {hint}
            </span>
          )}
        </span>
      </button>
      <input ref={input} type="file" hidden accept={accept} multiple={multiple} onChange={event => { take(event.target.files); event.target.value = ''; }} />
      {problem && (
        <p role="alert" className="ds-text-p-xs px-2 text-[var(--ds-text-error-tertiary)]">
          {problem}
        </p>
      )}
    </div>
  );
}

const KIND: { test: RegExp; icon: IconDefinition; tone: string }[] = [
  { test: /\.pdf$/i, icon: faFilePdf, tone: 'text-red-shades-base' },
  { test: /\.(png|jpe?g|gif|webp|svg|heic)$/i, icon: faFileImage, tone: 'text-purple-shades-base' },
  { test: /\.(mp4|mov|webm)$/i, icon: faFileVideo, tone: 'text-blue-shades-base' },
  { test: /\.(csv|xlsx?|numbers)$/i, icon: faFileSpreadsheet, tone: 'text-green-shades-base' },
  { test: /\.(docx?|txt|md|rtf)$/i, icon: faFileLines, tone: 'text-blue-shades-base' },
];

export interface FileTileProps {
  name: string;
  size?: number;
  /** 0–100 while uploading. */
  progress?: number;
  status?: 'uploading' | 'done' | 'error';
  error?: ReactNode;
  /** A thumbnail for images. */
  preview?: string;
  onRemove?: () => void;
  onRetry?: () => void;
}

/** One file being added or already added: its kind, name, size, progress, and why it failed. */
export function FileTile({ name, size, progress = 0, status = 'done', error, preview, onRemove, onRetry }: FileTileProps) {
  const kind = KIND.find(k => k.test.test(name)) ?? { icon: faFile, tone: 'text-text-tertiary' };
  return (
    <div data-ds-component="FileTile" className="relative flex min-w-0 items-center gap-3 overflow-hidden rounded-[20px] bg-bg-solid-primary px-3 py-2.5">
      <span className={cn('flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-bg-solid-base [&_svg]:size-4', kind.tone)}>
        {preview ? <img src={preview} alt="" className="size-full object-cover" /> : <FontAwesomeIcon icon={kind.icon} aria-hidden />}
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="ds-text-p-sm truncate font-medium text-text-primary">{name}</span>
        <span className={cn('ds-text-p-xs truncate', status === 'error' ? 'text-[var(--ds-text-error-tertiary)]' : 'text-text-tertiary')}>
          {status === 'error' ? error ?? 'Couldn’t upload' : status === 'uploading' ? `Uploading… ${Math.round(progress)}%` : size != null ? formatBytes(size) : 'Added'}
        </span>
      </div>
      {status === 'error' && onRetry && <Button intent="white" shape="pill" size="sm" icon={<FontAwesomeIcon icon={faRotateRight} />} aria-label={`Retry ${name}`} ai={{ label: 'Retry upload', effect: 'view' }} onClick={onRetry} />}
      {onRemove && <Button intent="ghostGray" shape="pill" size="sm" icon={<FontAwesomeIcon icon={faTrashCan} />} aria-label={`Remove ${name}`} ai={{ label: 'Remove file', effect: 'view' }} onClick={onRemove} />}
      {status === 'uploading' && (
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-bg-solid-base">
          <span className="block h-full bg-primary-shades-base transition-[width] duration-300" style={{ width: `${Math.max(2, Math.min(100, progress))}%` }} />
        </span>
      )}
    </div>
  );
}

/** Files on the darker layer, 4px apart. */
export function FileList({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex min-w-0 flex-col gap-1 rounded-3xl bg-bg-solid-base p-1', className)}>{children}</div>;
}
