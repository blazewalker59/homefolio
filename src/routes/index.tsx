import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { BellRing, FileText, Lock, MousePointerClick } from "lucide-react";
import { getHomeFn } from "@/server/home";
import { signInWithGoogle } from "@/lib/auth/hooks";
import { IsoHouse } from "@/components/iso/IsoHouse";
import { DEMO_BADGES, DEMO_FLOORS, DEMO_ITEMS } from "@/lib/iso/demo";

export const Route = createFileRoute("/")({
  loader: async () => {
    try {
      const home = await getHomeFn();
      if (!home?.address) throw redirect({ to: "/setup" });
      throw redirect({ to: "/home" });
    } catch (err) {
      if (err instanceof Error && err.message === "Not authenticated") {
        return { anonymous: true };
      }
      throw err;
    }
  },
  component: Landing,
});

const FEATURES = [
  {
    icon: MousePointerClick,
    title: "A house you can click into",
    body: "Your rooms become a little cutaway. Tap the kitchen and everything in it is right there — the fridge model, the paint colour, the receipt.",
  },
  {
    icon: BellRing,
    title: "Upkeep that remembers for you",
    body: "Filters, gutters, smoke alarms. Set it once; mark it done and it reschedules itself and writes it in the log.",
  },
  {
    icon: FileText,
    title: "Every paper, filed where it lives",
    body: "Manuals, warranties and receipts attach to the room, system or thing they belong to — and add up what you've invested.",
  },
  {
    icon: Lock,
    title: "Yours, and nobody else's",
    body: "Add it to your phone's home screen like an app. No ads, no selling your floor plan to anyone.",
  },
];

function GoogleButton() {
  return (
    <button
      type="button"
      onClick={() => signInWithGoogle()}
      className="btn-primary px-6 py-3 text-base"
    >
      Continue with Google
    </button>
  );
}

function Landing() {
  return (
    <main id="main">
      <section className="mx-auto grid max-w-[1400px] items-center gap-8 px-5 pb-10 pt-10 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:pt-16">
        <div className="max-w-xl">
          <p className="island-kicker">A home record you'll actually open</p>
          <h1 className="display-title mt-4 text-[3.2rem] sm:text-[4.6rem]">
            Your home,
            <br />
            opened&nbsp;up.
          </h1>
          <p className="mt-5 text-lg leading-relaxed text-[var(--sea-ink-soft)]">
            Homefolio keeps every room, appliance, paint colour, warranty and
            filter change inside a little cutaway model of the house you
            actually live in.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <GoogleButton />
            <a href="#how" className="btn-secondary px-6 py-3 text-base">
              Take the tour
            </a>
          </div>
          <ul className="mt-7 flex flex-wrap gap-x-5 gap-y-1 text-sm font-semibold text-[var(--sea-ink-soft)]">
            <li>✓ Builds itself from your room list</li>
            <li>✓ Reminders that reschedule themselves</li>
            <li>✓ Free</li>
          </ul>
        </div>
        <div
          aria-label="Illustration: a sample house shown as an isometric cutaway"
          role="img"
        >
          <IsoHouse
            floors={DEMO_FLOORS}
            exploded
            itemsByRoom={DEMO_ITEMS}
            badges={DEMO_BADGES}
            labels="none"
            showFloorLabels={false}
            maxHeight="74vh"
            ariaLabel="Sample house"
          />
        </div>
      </section>

      <section
        id="how"
        aria-labelledby="how-h"
        className="border-y-2 border-[var(--line-strong)] bg-[var(--card)]"
      >
        <div className="mx-auto max-w-[1200px] px-5 py-14 sm:px-8">
          <p className="island-kicker">How it works</p>
          <h2 id="how-h" className="mt-2 font-serif text-4xl font-bold">
            Start with a room list. End up with a house.
          </h2>
          <ol className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
            {FEATURES.map(({ icon: Icon, title, body }, i) => (
              <li key={title} className="island-shell rounded-[1.3rem] p-5">
                <span className="mb-4 grid h-11 w-11 place-items-center rounded-xl border-2 border-[var(--line-strong)] bg-[var(--butter)] text-[#2b2520]">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="font-serif text-xl font-bold">
                  <span className="sr-only">Step {i + 1}: </span>
                  {title}
                </h3>
                <p className="mt-2 text-[var(--sea-ink-soft)]">{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-[900px] px-5 py-16 text-center">
        <h2 className="font-serif text-4xl font-bold">Open up your house.</h2>
        <p className="mx-auto mt-3 max-w-lg text-[var(--sea-ink-soft)]">
          Sign in, add your address and rooms, and you'll have your cutaway in
          under a minute.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <GoogleButton />
          <Link to="/sign-in" className="btn-secondary px-6 py-3 text-base">
            Sign in
          </Link>
        </div>
      </section>
      <footer className="border-t-2 border-[var(--line-strong)] px-5 py-6 text-center text-sm text-[var(--sea-ink-soft)]">
        Homefolio · homefolio.blaze.red
      </footer>
    </main>
  );
}
