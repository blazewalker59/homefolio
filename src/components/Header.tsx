import { Link, useRouterState } from "@tanstack/react-router";
import { Search } from "lucide-react";
import ThemeToggle from "./ThemeToggle";
import { BrandMark, Wordmark } from "./brand/BrandMark";
import { useAuth } from "@/lib/auth/hooks";
import { APP_NAV, isAppPath } from "@/lib/nav";

export default function Header() {
  const { status, user } = useAuth();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const inApp = isAppPath(pathname);

  const avatar = user?.avatarUrl || user?.image || null;
  const initial =
    (user?.displayName || user?.name || "?").trim().charAt(0).toUpperCase() ||
    "?";

  return (
    <header className="sticky top-0 z-50 border-b-2 border-[var(--line-strong)] bg-[var(--header-bg)] backdrop-blur-lg">
      <a
        href="#main"
        className="sr-only-focusable absolute left-3 top-3 z-[70] rounded-full bg-[var(--card)] px-4 py-2 font-bold"
      >
        Skip to content
      </a>
      <div className="mx-auto flex max-w-[1400px] items-center gap-4 px-4 py-2.5 sm:px-6">
        <Link
          to={inApp ? "/home" : "/"}
          className="flex shrink-0 items-center gap-2 no-underline"
          aria-label="Homefolio — home"
        >
          <BrandMark size={34} />
          <Wordmark className="text-[1.45rem]" />
        </Link>

        {inApp && (
          <nav aria-label="Sections" className="hidden lg:block">
            <ul className="flex items-center gap-0.5 rounded-full border-2 border-[var(--line-strong)] bg-[var(--card)] p-1 shadow-[0_3px_0_var(--shadow-ink)]">
              {APP_NAV.map(({ to, label }) => (
                <li key={to}>
                  <Link
                    to={to}
                    className="block rounded-full px-3 py-1.5 text-sm font-bold text-[var(--sea-ink)] no-underline hover:bg-[var(--sand)] xl:px-3.5"
                    activeProps={{
                      className:
                        "!bg-[var(--sea-ink)] !text-[var(--bg-base)] hover:!bg-[var(--sea-ink)]",
                      "aria-current": "page",
                    }}
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}

        <div className="ml-auto flex items-center gap-2">
          {inApp && (
            <Link
              to="/search"
              search={{ q: "" }}
              aria-label="Search the house"
              className="hidden items-center gap-2 rounded-full border-2 border-[var(--line-strong)] bg-[var(--card)] px-3.5 py-1.5 text-sm font-semibold text-[var(--sea-ink-soft)] no-underline shadow-[0_3px_0_var(--shadow-ink)] hover:text-[var(--sea-ink)] sm:flex"
            >
              <Search
                className="h-4 w-4"
                strokeWidth={2.4}
                aria-hidden="true"
              />
              <span className="hidden md:inline">Search the house…</span>
            </Link>
          )}
          {inApp ? (
            <Link
              to="/settings"
              aria-label="Account & settings"
              className="grid h-10 w-10 place-items-center overflow-hidden rounded-full border-2 border-[var(--line-strong)] bg-[var(--butter)] text-sm font-extrabold text-[#2b2520] no-underline shadow-[0_3px_0_var(--shadow-ink)]"
            >
              {avatar ? (
                <img
                  src={avatar}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                initial
              )}
            </Link>
          ) : (
            <>
              <ThemeToggle />
              {status === "authenticated" ? (
                <Link to="/home" className="btn-primary px-4 py-2 text-sm">
                  Open my house
                </Link>
              ) : (
                <Link to="/sign-in" className="btn-secondary px-4 py-2 text-sm">
                  Sign in
                </Link>
              )}
            </>
          )}
        </div>
      </div>
    </header>
  );
}
