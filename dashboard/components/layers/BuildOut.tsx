'use client';

import { forwardRef, type HTMLAttributes } from 'react';

/**
 * The build-out's blocks (DS-SPEC section 3). A panel that unfolds slots its contents in one after
 * another, 35 ms apart, once its shell has most of its size; on close they leave first, together.
 *
 * Nothing has to be marked for that: the panel takes the blocks of its content by itself (each
 * child of the content, looking through a lone wrapper). These two say more where a panel wants it:
 *
 * - `Slot`: exactly this element is one block (its insides ride in with it).
 * - `BuildOut`: a group that slots in, and then its own children slot in after it, one by one (a
 *   group tray and its field cards, a list and its rows).
 *
 * Both are plain `div`s in layout; they take every `div` prop.
 */
export const Slot = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  function Slot(props, ref) {
    return <div ref={ref} data-unfold-slot="" {...props} />;
  }
);

export const BuildOut = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  function BuildOut(props, ref) {
    return <div ref={ref} data-build-out="" {...props} />;
  }
);

/**
 * The blocks of a panel's content, in the order they slot in. An element marked as a slot is one
 * block; a `BuildOut` group is a block followed by its own children; a wrapper that holds marked
 * blocks, or a lone plain wrapper (one child of its parent), is looked through; anything else is a
 * block. A content that comes down to one block builds that block's children out after it, so a
 * panel holding a single surface still builds in layers. `[data-unfold-static]` keeps an element
 * (and everything in it) out of the build-out, for one that runs its own entrance.
 *
 * Opt-in, `[data-build-out-through]`: a wrapper that is never a block and is looked through without
 * counting toward the depth limit, for content nested deeper than four wrappers (a gallery whose
 * groups and cards each sit in their own motion wrapper). Nothing carries it unless asked.
 */
export function buildOutBlocks(content: Element | null): HTMLElement[] {
  if (!content) return [];
  const blocks: HTMLElement[] = [];
  const childrenOf = (parent: Element) =>
    Array.from(parent.children).filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement && !child.hasAttribute('data-unfold-static')
    );
  const walk = (parent: Element, depth: number) => {
    const children = childrenOf(parent);
    for (const child of children) {
      if (child.hasAttribute('data-unfold-slot')) blocks.push(child);
      else if (child.hasAttribute('data-build-out-through')) walk(child, depth);
      else if (child.hasAttribute('data-build-out')) {
        blocks.push(child);
        if (depth < 4) walk(child, depth + 1);
      } else if (
        depth < 4 &&
        (child.querySelector('[data-unfold-slot], [data-build-out]') ||
          (children.length === 1 && !child.hasAttribute('data-layer') && child.children.length > 1))
      )
        walk(child, depth + 1);
      else blocks.push(child);
    }
  };
  walk(content, 0);
  if (blocks.length === 1 && !blocks[0].hasAttribute('data-build-out')) walk(blocks[0], 1);
  return blocks;
}
