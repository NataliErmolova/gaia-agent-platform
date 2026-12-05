export type Placement = 'page' | 'panel' | 'list' | 'overlay' | 'toolbar' | 'inline';
export type Category = 'Foundations' | 'Layout' | 'Panels' | 'Rows & lists' | 'Overlays' | 'Islands & toolbar' | 'Buttons' | 'Fields' | 'Choices' | 'Text' | 'Labels' | 'Feedback' | 'Progress' | 'Data display' | 'Navigation' | 'Media & files' | 'Motion' | 'Permissions';
export interface ComponentContract {
    name: string;
    category: Category;
    status: 'stable' | 'deprecated' | 'internal';
    replacedBy?: string;
    purpose: string;
    useWhen: string[];
    dontUseWhen: {
        case: string;
        use: string;
    }[];
    placement: Placement[];
    slots?: {
        name: string;
        required?: boolean;
        accepts: string;
    }[];
    variants?: Record<string, readonly string[]>;
    handles?: string[];
    reads?: string[];
    antiPatterns?: string[];
    aliases?: Record<string, string>;
    examples?: string[];
}
export function defineContract<T extends ComponentContract>(contract: T): T {
    return contract;
}
