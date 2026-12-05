import { createContext, useContext } from 'react';

/** True inside an Island: a control that brings its own island in a header (a minimized search) skips it there. */
export const InIslandContext = createContext(false);
export const useInIsland = () => useContext(InIslandContext);
