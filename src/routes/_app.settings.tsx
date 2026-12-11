import { Link, createFileRoute, getRouteApi } from "@tanstack/react-router";
import {
  ChevronRight,
  FileText,
  LayoutDashboard,
  Package,
  Search,
  Wrench,
} from "lucide-react";
import ConfigSidebar from "@/components/ConfigSidebar";
import { HomePhoto } from "@/components/HomePhoto";

const appRoute = getRouteApi("/_app");

export const Route = createFileRoute("/_app/settings")({
  head: () => ({ meta: [{ title: "Settings · Homefolio" }] }),
  component: SettingsPage,
});

const MORE = [
  {
    to: "/systems",
    label: "Systems",
    hint: "HVAC, plumbing, electrical…",
    icon: Wrench,
  },
  {
    to: "/items",
    label: "Things",
    hint: "Everything you've catalogued",
    icon: Package,
  },
  {
    to: "/documents",
    label: "Papers",
    hint: "Receipts, manuals, warranties",
    icon: FileText,
  },
  {
    to: "/blueprint",
    label: "Layout",
    hint: "Arrange rooms on each floor",
    icon: LayoutDashboard,
  },
] as const;

function SettingsPage() {
  const { home, totalInvested } = appRoute.useLoaderData();
  return (
    <main className="page-wrap px-0 pt-5">
      <p className="island-kicker">Settings</p>
      <h1 className="mt-1 font-serif text-4xl font-bold">You & your house</h1>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-6">
          <nav
            aria-label="More sections"
            className="island-shell rounded-[1.4rem] p-2 lg:hidden"
          >
            <ul>
              {MORE.map(({ to, label, hint, icon: Icon }) => (
                <li key={to}>
                  <Link
                    to={to}
                    className="flex items-center gap-3 rounded-2xl px-3 py-3 text-[var(--sea-ink)] no-underline hover:bg-[var(--sand)]"
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                    <span className="flex-1">
                      <span className="block font-bold">{label}</span>
                      <span className="block text-xs text-[var(--sea-ink-soft)]">
                        {hint}
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </li>
              ))}
              <li>
                <Link
                  to="/search"
                  search={{ q: "" }}
                  className="flex items-center gap-3 rounded-2xl px-3 py-3 text-[var(--sea-ink)] no-underline hover:bg-[var(--sand)]"
                >
                  <Search className="h-5 w-5" aria-hidden="true" />
                  <span className="flex-1 font-bold">Search the house</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </li>
            </ul>
          </nav>
          <section
            aria-labelledby="photo-h"
            className="island-shell rounded-[1.4rem] p-5"
          >
            <h2 id="photo-h" className="mb-3 font-extrabold">
              Home photo
            </h2>
            <HomePhoto home={home} />
          </section>
        </div>
        <section
          aria-label="Account and home"
          className="island-shell rounded-[1.4rem] p-5 lg:self-start"
        >
          <ConfigSidebar
            home={home}
            totalInvested={totalInvested}
            idPrefix="settings"
          />
        </section>
      </div>
    </main>
  );
}
