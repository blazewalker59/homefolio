import { Link } from "@tanstack/react-router";
import { BellRing, DoorOpen, House, Menu, ScrollText } from "lucide-react";
import type { LucideIcon } from "lucide-react";

type Tab = {
  to: "/home" | "/rooms" | "/upkeep" | "/activities" | "/settings";
  label: string;
  icon: LucideIcon;
};

const TABS: Array<Tab> = [
  { to: "/home", label: "House", icon: House },
  { to: "/rooms", label: "Rooms", icon: DoorOpen },
  { to: "/upkeep", label: "Upkeep", icon: BellRing },
  { to: "/activities", label: "Log", icon: ScrollText },
  { to: "/settings", label: "More", icon: Menu },
];

/**
 * Mobile / tablet tab bar (the desktop nav lives in the header). Floats as a
 * Dollhouse card above the home indicator.
 */
export default function SectionTabs() {
  return (
    <nav
      aria-label="Sections"
      className="fixed inset-x-3 bottom-3 z-50 lg:hidden"
      style={{ marginBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="mx-auto flex max-w-xl items-stretch rounded-[1.4rem] border-2 border-[var(--line-strong)] bg-[var(--card)] px-1 py-1 shadow-[0_4px_0_var(--shadow-ink)]">
        {TABS.map(({ to, label, icon: Icon }) => (
          <li key={to} className="flex-1">
            <Link
              to={to}
              className="flex flex-col items-center gap-0.5 rounded-2xl py-1.5 text-[0.7rem] font-bold text-[var(--sea-ink-soft)] no-underline"
              activeProps={{
                className: "!text-[var(--lagoon-deep)] bg-[var(--sand)]",
                "aria-current": "page",
              }}
            >
              <Icon
                className="h-[1.3rem] w-[1.3rem]"
                strokeWidth={2.2}
                aria-hidden="true"
              />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
