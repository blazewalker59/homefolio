import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { signInWithGoogle, useAuth } from "@/lib/auth/hooks";
import { BrandMark } from "@/components/brand/BrandMark";

export const Route = createFileRoute("/sign-in")({
  component: SignInPage,
});

function SignInPage() {
  const { status } = useAuth();
  const navigate = useNavigate();

  // If already authenticated, bounce to the house (in an effect, not during render).
  useEffect(() => {
    if (status === "authenticated") void navigate({ to: "/home" });
  }, [status, navigate]);
  if (status === "authenticated") return null;

  return (
    <main
      id="main"
      className="flex min-h-[calc(100vh-4.5rem)] items-center justify-center px-4 py-12"
    >
      <section className="island-shell w-full max-w-sm rounded-[1.6rem] px-7 py-9 text-center">
        <div className="mb-4 flex justify-center">
          <BrandMark size={72} />
        </div>
        <p className="island-kicker mb-2 justify-center">Welcome home</p>
        <h1 className="display-title mb-3 text-4xl text-[var(--sea-ink)]">
          Open up your house.
        </h1>
        <p className="mb-8 text-base text-[var(--sea-ink-soft)]">
          Sign in to keep every room, receipt and repair in one place.
        </p>
        <button
          type="button"
          onClick={() => signInWithGoogle()}
          disabled={status === "loading"}
          className="btn-secondary w-full gap-3 px-5 py-3 text-sm"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
          {status === "loading" ? "Checking…" : "Continue with Google"}
        </button>
      </section>
    </main>
  );
}
