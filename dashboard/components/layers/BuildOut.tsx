'use client';
import { forwardRef, type HTMLAttributes } from 'react';
export const Slot = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(function Slot(props, ref) {
    return <div ref={ref} data-unfold-slot="" {...props}/>;
});
export const BuildOut = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(function BuildOut(props, ref) {
    return <div ref={ref} data-build-out="" {...props}/>;
});
export function buildOutBlocks(content: Element | null): HTMLElement[] {
    if (!content)
        return [];
    const blocks: HTMLElement[] = [];
    const childrenOf = (parent: Element) => Array.from(parent.children).filter((child): child is HTMLElement => child instanceof HTMLElement && !child.hasAttribute('data-unfold-static'));
    const walk = (parent: Element, depth: number) => {
        const children = childrenOf(parent);
        for (const child of children) {
            if (child.hasAttribute('data-unfold-slot'))
                blocks.push(child);
            else if (child.hasAttribute('data-build-out-through'))
                walk(child, depth);
            else if (child.hasAttribute('data-build-out')) {
                blocks.push(child);
                if (depth < 4)
                    walk(child, depth + 1);
            }
            else if (depth < 4 &&
                (child.querySelector('[data-unfold-slot], [data-build-out]') ||
                    (children.length === 1 && !child.hasAttribute('data-layer') && child.children.length > 1)))
                walk(child, depth + 1);
            else
                blocks.push(child);
        }
    };
    walk(content, 0);
    if (blocks.length === 1 && !blocks[0].hasAttribute('data-build-out'))
        walk(blocks[0], 1);
    return blocks;
}
