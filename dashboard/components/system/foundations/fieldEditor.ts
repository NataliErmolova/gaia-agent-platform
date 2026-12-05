import { createContext, useContext } from 'react';

/*
  Set while a FieldRow is editing. The row draws the one focus ring and the light fill, so a field
  inside it (Input, Textarea, Select) takes its bare look by default: one ring, never two. A field
  that passes `variant` explicitly keeps it.
*/
export const FieldEditorContext = createContext(false);

export function useInFieldEditor(): boolean {
  return useContext(FieldEditorContext);
}
