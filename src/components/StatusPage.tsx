import { Link } from "@tanstack/react-router";
import { BrandMark } from "./brand/BrandMark";

/** Branded full-page state for 404s, errors and other dead ends. */
export function StatusPage({
  eyebrow,
  title,
  body,
  action,
}: {
  eyebrow: string;
  title: string;
  body: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <main
      id="main"
      className="page-wrap flex min-h-[70vh] flex-col items-center justify-center px-4 py-16 text-center"
    >
      <div className="mb-6 opacity-90">
        <BrandMark size={96} />
      </div>
      <p className="island-kicker mb-3">{eyebrow}</p>
      <h1 className="display-title mb-4 text-4xl sm:text-5xl">{title}</h1>
      <div className="mx-auto mb-8 max-w-md text-[var(--sea-ink-soft)]">
        {body}
      </div>
      {action ?? (
        <Link to="/" className="btn-primary px-5 py-2.5">
          Back to the house
        </Link>
      )}
    </main>
  );
}

export function NotFoundPage() {
  return (
    <StatusPage
      eyebrow="404 · wrong door"
      title="This room doesn't exist."
      body={
        <p>
          We looked behind every door. Maybe it was moved, or the link has a
          typo.
        </p>
      }
    />
  );
}

export function ErrorPage({
  error,
  reset,
}: {
  error: unknown;
  reset?: () => void;
}) {
  const message =
    error instanceof Error ? error.message : "Something went wrong.";
  return (
    <StatusPage
      eyebrow="Something creaked"
      title="That didn't load."
      body={
        <>
          <p>
            We couldn't open this part of the house. If you're offline, it'll be
            back when you reconnect.
          </p>
          <p className="mt-3 rounded-xl border-2 border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-sm text-[var(--danger-fg)]">
            {message}
          </p>
        </>
      }
      action={
        <div className="flex flex-wrap justify-center gap-3">
          {reset && (
            <button
              type="button"
              onClick={reset}
              className="btn-primary px-5 py-2.5"
            >
              Try again
            </button>
          )}
          <Link to="/" className="btn-secondary px-5 py-2.5">
            Back to the house
          </Link>
        </div>
      }
    />
  );
}
