'use client';

import * as SwitchPrimitive from '@radix-ui/react-switch';
import { useId } from 'react';

export function Switch({ checked, onCheckedChange, label }: { checked: boolean; onCheckedChange: (v: boolean) => void; label: string }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id} className="text-sm">{label}</label>
      <SwitchPrimitive.Root id={id} checked={checked} onCheckedChange={onCheckedChange}
        className="relative h-6 w-10 shrink-0 rounded-full bg-border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=checked]:bg-primary">
        <SwitchPrimitive.Thumb className="block size-5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[18px]" />
      </SwitchPrimitive.Root>
    </div>
  );
}
