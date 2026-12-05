# components/system

The website's one UI library (Nairos UI): tokens from the DS_Nairos Figma, FiraGO, and one component
per job. Import everything from `@/components/system`.

- **Rules:** [CONVENTIONS.md](./CONVENTIONS.md) (binding) and the prop vocabulary in [vocabulary.ts](./vocabulary.ts).
- **Contracts:** each component documents itself in `<Name>.contract.ts` ([contract.ts](./contract.ts)) with
  compiling examples in `<Name>.example.tsx`.
- **Component library:** `/dev/system` (dev only). It is generated from the contracts, examples and
  tokens here; after adding or renaming a contract or example run `npm run ds:registry`
  (`scripts/ds-registry.mjs`). The old preview with every demo and the rebuilt apps is `/dev/system/playground`.
