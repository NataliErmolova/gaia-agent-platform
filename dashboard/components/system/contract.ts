/*
  A component's contract: how it is used, written once next to its code (`<Name>.contract.ts`).
  The component library page, CATALOG.md and the "which component" table are generated from these,
  so people and agents read the same rules. Keep every string short and plain.
*/

export type Placement =
  /** The app window's body or a column. */
  | 'page'
  /** Inside a PanelCard. */
  | 'panel'
  /** Inside a FieldList / RowList. */
  | 'list'
  /** Inside a dialog, sheet, layover or popover. */
  | 'overlay'
  /** Inside an app toolbar or a floating island. */
  | 'toolbar'
  /** Inline, inside text or a row. */
  | 'inline';

export type Category =
  | 'Foundations'
  | 'Layout'
  | 'Panels'
  | 'Rows & lists'
  | 'Overlays'
  | 'Islands & toolbar'
  | 'Buttons'
  | 'Fields'
  | 'Choices'
  | 'Text'
  | 'Labels'
  | 'Feedback'
  | 'Progress'
  | 'Data display'
  | 'Navigation'
  | 'Media & files'
  | 'Motion'
  | 'Permissions';

export interface ComponentContract {
  /** The export name. */
  name: string;
  category: Category;
  /** stable: use it. deprecated: don't, see replacedBy. internal: used by other system parts only. */
  status: 'stable' | 'deprecated' | 'internal';
  replacedBy?: string;
  /** One line: what it is for. */
  purpose: string;
  /** When to reach for it. */
  useWhen: string[];
  /** When not to, and what to use instead. */
  dontUseWhen: { case: string; use: string }[];
  /** Where it may be placed. */
  placement: Placement[];
  /** Named parts the caller fills (props that take ReactNode, or child components). */
  slots?: { name: string; required?: boolean; accepts: string }[];
  /** Closed variant props and their values. */
  variants?: Record<string, readonly string[]>;
  /** What it does for you, so the caller never has to (spacing, clearance, motion, dim, focus...). */
  handles?: string[];
  /** Context it reads that changes how it renders. */
  reads?: string[];
  /** Mistakes seen before. */
  antiPatterns?: string[];
  /** Old prop names still accepted, and their new name. */
  aliases?: Record<string, string>;
  /** Paths (from components/system) to compiling examples. */
  examples?: string[];
}

/** Identity helper that type-checks a contract. */
export function defineContract<T extends ComponentContract>(contract: T): T {
  return contract;
}
