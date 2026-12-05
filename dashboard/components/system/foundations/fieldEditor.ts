import { createContext, useContext } from 'react';
export const FieldEditorContext = createContext(false);
export function useInFieldEditor(): boolean {
    return useContext(FieldEditorContext);
}
