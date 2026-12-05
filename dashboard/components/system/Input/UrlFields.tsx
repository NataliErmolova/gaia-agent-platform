'use client';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faLink, faTrash } from '@/components/system/icons';
import { Button } from '../Button/Button';
import { AddNewRow } from '../Rows/Row';
import { Stack, type Space } from '../foundations/layout';
import { Input, type InputProps } from './Input';

export interface UrlFieldsProps {
  values: readonly string[];
  onValueChange: (index: number, value: string) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
  addLabel?: string;
  shape?: InputProps['shape'];
  gap?: Space;
  actionAi?: false;
}

/** The controls for a repeated URL field. The caller owns the draft, validation and persistence. */
export function UrlFields({ values, onValueChange, onAdd, onRemove, addLabel = 'Add new URL', shape, gap = 3, actionAi }: UrlFieldsProps) {
  return (
    <Stack gap={gap} data-ds-component="UrlFields">
      {values.map((url, index) => (
        <Input
          key={index}
          layout="labelInside"
          shape={shape}
          label={index === 0 ? 'URL' : `URL ${index + 1}`}
          placeholder="Enter domain URL"
          leadingIcon={<FontAwesomeIcon icon={faLink} />}
          value={url}
          onChange={event => onValueChange(index, event.target.value)}
          trailingAction={values.length > 1 ? (
            <Button intent="destructive" size="sm" shape="pill" iconSize={16}
              icon={<FontAwesomeIcon icon={faTrash} />} aria-label={`Remove URL ${index + 1}`}
              onClick={() => onRemove(index)} ai={actionAi} />
          ) : undefined}
        />
      ))}
      <AddNewRow onClick={onAdd} ai={actionAi}>{addLabel}</AddNewRow>
    </Stack>
  );
}
