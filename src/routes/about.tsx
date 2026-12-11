import { Link, createFileRoute } from "@tanstack/react-router";
import { BrandMark } from "@/components/brand/BrandMark";

export const Route = createFileRoute("/about")({
  head: () => ({ meta: [{ title: "About · Homefolio" }] }),
  component: About,
});

function About() {
  return (
    <main id="main" className="page-wrap px-0 py-12">
      <section className="island-shell rounded-[1.6rem] p-6 sm:p-10">
        <BrandMark size={64} />
        <p className="island-kicker mb-2 mt-5">About</p>
        <h1 className="display-title mb-4 text-4xl sm:text-5xl">
          A little model of the house you live in.
        </h1>
        <div className="max-w-2xl space-y-4 text-lg leading-relaxed text-[var(--sea-ink-soft)]">
          <p>
            Homefolio is a home record you'll actually open. Your rooms become a
            cutaway you can click into; every appliance, paint colour, receipt
            and warranty is filed where it physically lives.
          </p>
          <p>
            Upkeep reminders reschedule themselves when you mark them done, and
            every chore lands in your house's log — so the next owner (or future
            you) knows exactly what happened and when.
          </p>
        </div>
        <Link to="/" className="btn-primary mt-8 px-5 py-2.5">
          Back to the house
        </Link>
      </section>
    </main>
  );
}
