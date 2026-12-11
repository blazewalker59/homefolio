import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth/hooks";
import { updateHomeFn } from "@/server/home";

export const Route = createFileRoute("/setup")({
  component: SetupPage,
});

function SetupPage() {
  const { status } = useAuth();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Redirect to sign-in if not authenticated (in an effect, not during render).
  useEffect(() => {
    if (status === "anonymous") void navigate({ to: "/sign-in" });
  }, [status, navigate]);
  if (status === "anonymous") return null;

  // Show loading state while auth is resolving.
  if (status === "loading") {
    return (
      <main className="flex min-h-[calc(100vh-4rem)] items-center justify-center">
        <p className="text-sm text-[var(--sea-ink-soft)]">Loading…</p>
      </main>
    );
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);

    const formData = new FormData(e.currentTarget);
    const address = formData.get("address") as string;
    const name = formData.get("name") as string;
    const yearBuilt = formData.get("yearBuilt") as string;
    const sqft = formData.get("sqft") as string;
    const bedCount = formData.get("bedCount") as string;
    const bathCount = formData.get("bathCount") as string;

    if (!address.trim()) {
      setError("Address is required");
      setPending(false);
      return;
    }

    try {
      await updateHomeFn({
        data: {
          address: address.trim(),
          name: name.trim() || null,
          yearBuilt: yearBuilt ? parseInt(yearBuilt, 10) : null,
          sqft: sqft ? parseInt(sqft, 10) : null,
          bedCount: bedCount ? parseInt(bedCount, 10) : null,
          bathCount: bathCount ? parseInt(bathCount, 10) : null,
        },
      });
      void navigate({ to: "/home" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save");
      setPending(false);
    }
  }

  return (
    <main
      id="main"
      className="page-wrap flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12"
    >
      <section className="island-shell w-full max-w-2xl rounded-[1.6rem] px-7 py-9 sm:px-10 sm:py-12">
        <p className="island-kicker mb-3">Step 1 of 2 · the house</p>
        <h1 className="display-title mb-3 text-4xl text-[var(--sea-ink)] sm:text-5xl">
          Where do you live?
        </h1>
        <p className="mb-8 max-w-xl text-base text-[var(--sea-ink-soft)] sm:text-lg">
          A few details about the place. Next you'll add rooms and we'll build
          your cutaway. You can change all of this later.
        </p>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label
              htmlFor="address"
              className="mb-2 block text-sm font-medium text-[var(--sea-ink)]"
            >
              Address <span className="text-[var(--danger-fg)]">*</span>
            </label>
            <input
              type="text"
              id="address"
              name="address"
              required
              placeholder="123 Main St, City, State"
              className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-4 py-2.5 text-sm text-[var(--sea-ink)] placeholder:text-[var(--sea-ink-soft)] focus:border-[var(--lagoon-deep)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
            />
          </div>

          <div>
            <label
              htmlFor="name"
              className="mb-2 block text-sm font-medium text-[var(--sea-ink)]"
            >
              Home name (optional)
            </label>
            <input
              type="text"
              id="name"
              name="name"
              placeholder="My Home"
              className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-4 py-2.5 text-sm text-[var(--sea-ink)] placeholder:text-[var(--sea-ink-soft)] focus:border-[var(--lagoon-deep)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="yearBuilt"
                className="mb-2 block text-sm font-medium text-[var(--sea-ink)]"
              >
                Year built
              </label>
              <input
                type="number"
                id="yearBuilt"
                name="yearBuilt"
                placeholder="1990"
                min="1800"
                max="2100"
                className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-4 py-2.5 text-sm text-[var(--sea-ink)] placeholder:text-[var(--sea-ink-soft)] focus:border-[var(--lagoon-deep)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
            </div>

            <div>
              <label
                htmlFor="sqft"
                className="mb-2 block text-sm font-medium text-[var(--sea-ink)]"
              >
                Square footage
              </label>
              <input
                type="number"
                id="sqft"
                name="sqft"
                placeholder="2000"
                min="0"
                className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-4 py-2.5 text-sm text-[var(--sea-ink)] placeholder:text-[var(--sea-ink-soft)] focus:border-[var(--lagoon-deep)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="bedCount"
                className="mb-2 block text-sm font-medium text-[var(--sea-ink)]"
              >
                Bedrooms
              </label>
              <input
                type="number"
                id="bedCount"
                name="bedCount"
                placeholder="3"
                min="0"
                className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-4 py-2.5 text-sm text-[var(--sea-ink)] placeholder:text-[var(--sea-ink-soft)] focus:border-[var(--lagoon-deep)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
            </div>

            <div>
              <label
                htmlFor="bathCount"
                className="mb-2 block text-sm font-medium text-[var(--sea-ink)]"
              >
                Bathrooms
              </label>
              <input
                type="number"
                id="bathCount"
                name="bathCount"
                placeholder="2"
                min="0"
                step="0.5"
                className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-4 py-2.5 text-sm text-[var(--sea-ink)] placeholder:text-[var(--sea-ink-soft)] focus:border-[var(--lagoon-deep)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger-fg)]">
              {error}
            </div>
          )}

          <div className="flex gap-3 pt-4">
            <button
              type="submit"
              disabled={pending}
              className="btn-primary flex-1 px-6 py-3 text-sm"
            >
              {pending ? "Saving…" : "Continue to rooms"}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
