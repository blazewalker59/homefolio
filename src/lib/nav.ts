/** App navigation (desktop pill nav + mobile tab bar). */

export type AppPath =
  | "/home"
  | "/rooms"
  | "/systems"
  | "/items"
  | "/upkeep"
  | "/documents"
  | "/activities"
  | "/blueprint"
  | "/settings";

export const APP_NAV: Array<{ to: AppPath; label: string }> = [
  { to: "/home", label: "Home" },
  { to: "/rooms", label: "Rooms" },
  { to: "/systems", label: "Systems" },
  { to: "/items", label: "Things" },
  { to: "/upkeep", label: "Upkeep" },
  { to: "/documents", label: "Papers" },
  { to: "/activities", label: "Log" },
  { to: "/blueprint", label: "Layout" },
];

const APP_PREFIXES = [
  ...APP_NAV.map((n) => n.to),
  "/settings",
  "/search",
  "/templates",
];

export function isAppPath(pathname: string): boolean {
  return APP_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}
