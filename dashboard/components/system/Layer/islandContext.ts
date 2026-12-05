import { createContext, useContext } from 'react';
export const InIslandContext = createContext(false);
export const useInIsland = () => useContext(InIslandContext);
