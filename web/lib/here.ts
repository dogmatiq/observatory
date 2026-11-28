import { createContext, useContext } from "react";
import type { Route } from "./route.ts";

/**
 * HereContext gives the parts of a page that every page shares, such as the
 * explorer, the page that is open, so that they can mark it.
 */
export const HereContext = createContext<Route>({ page: "not-found" });

/** useHere returns the page that is open. */
export function useHere(): Route {
	return useContext(HereContext);
}
