import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import type { SearchResult, SearchResults } from "@/lib/search";
import { getHomeFn } from "@/server/home";
import { searchFn } from "@/server/search";

export const Route = createFileRoute("/search")({
  validateSearch: (search) => ({
    q: (search.q as string) || "",
  }),
  loaderDeps: ({ search: { q } }) => ({ q }),
  loader: async ({ deps: { q } }) => {
    try {
      const home = await getHomeFn();
      if (!home?.address) {
        throw redirect({ to: "/setup" });
      }

      let results: SearchResults = {
        rooms: [],
        systems: [],
        items: [],
        documents: [],
        activities: [],
        total: 0,
      };

      if (q.trim()) {
        results = await searchFn({ data: { query: q } });
      }

      return { home, results, query: q };
    } catch (err) {
      if (err instanceof Error && err.message === "Not authenticated") {
        throw redirect({ to: "/sign-in" });
      }
      throw err;
    }
  },
  component: SearchPage,
});

function SearchPage() {
  const { results, query } = Route.useLoaderData();
  const [searchInput, setSearchInput] = useState(query);
  const navigate = Route.useNavigate();

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (searchInput.trim()) {
      navigate({ search: { q: searchInput.trim() } });
    }
  }

  return (
    <main id="main" className="page-wrap px-0 pb-28 pt-6 lg:pb-8">
      <section className="pb-8">
        <p className="island-kicker mb-2">Find anything</p>
        <h1 className="mb-3 font-serif text-4xl font-bold sm:text-5xl">
          Search the house
        </h1>
        <p className="mb-6 max-w-2xl text-lg text-[var(--sea-ink-soft)]">
          Rooms, systems, things, papers and the log — all at once.
        </p>

        <form onSubmit={handleSearch} className="mb-8">
          <div className="flex gap-2">
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search..."
              className="flex-1 rounded-sm border border-[var(--line)] bg-[var(--surface-strong)] px-4 py-2.5 text-sm text-[var(--sea-ink)] placeholder:text-[var(--sea-ink-soft)] focus:border-[var(--lagoon-deep)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              autoFocus
            />
            <button type="submit" className="btn-primary px-5 py-2.5 text-sm">
              Search
            </button>
          </div>
        </form>
      </section>

      {query && (
        <section className="mt-8">
          {results.total === 0 ? (
            <div className="island-shell rounded-2xl p-8 text-center">
              <p className="text-sm text-[var(--sea-ink-soft)]">
                No results found for "{query}"
              </p>
            </div>
          ) : (
            <div className="space-y-8">
              {results.rooms.length > 0 && (
                <ResultSection
                  title="Rooms"
                  count={results.rooms.length}
                  results={results.rooms}
                  icon="🏠"
                />
              )}

              {results.systems.length > 0 && (
                <ResultSection
                  title="Systems"
                  count={results.systems.length}
                  results={results.systems}
                  icon="⚙️"
                />
              )}

              {results.items.length > 0 && (
                <ResultSection
                  title="Items"
                  count={results.items.length}
                  results={results.items}
                  icon="📦"
                />
              )}

              {results.documents.length > 0 && (
                <ResultSection
                  title="Documents"
                  count={results.documents.length}
                  results={results.documents}
                  icon="📄"
                />
              )}

              {results.activities.length > 0 && (
                <ResultSection
                  title="Activities"
                  count={results.activities.length}
                  results={results.activities}
                  icon="📝"
                />
              )}
            </div>
          )}
        </section>
      )}
    </main>
  );
}

function ResultSection({
  title,
  count,
  results,
  icon,
}: {
  title: string;
  count: number;
  results: Array<SearchResult>;
  icon: string;
}) {
  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <span className="text-lg">{icon}</span>
        <h2 className="text-xl font-bold text-[var(--sea-ink)]">{title}</h2>
        <span className="rounded bg-[var(--chip-bg)] px-2 py-0.5 text-xs text-[var(--sea-ink-soft)]">
          {count}
        </span>
      </div>
      <div className="space-y-2">
        {results.map((result) => (
          <Link
            key={result.id}
            to={result.url}
            className="feature-card block rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] p-4 transition hover:border-[var(--lagoon-deep)]"
          >
            <div className="font-medium text-[var(--sea-ink)]">
              {result.name}
            </div>
            {result.description && (
              <div className="mt-1 text-sm text-[var(--sea-ink-soft)]">
                {result.description}
              </div>
            )}
          </Link>
        ))}
      </div>
    </div>
  );
}
