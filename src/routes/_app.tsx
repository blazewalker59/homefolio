import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { getHomeOverviewFn } from "@/server/home";
import SectionTabs from "@/components/SectionTabs";

export const Route = createFileRoute("/_app")({
  loader: async () => {
    try {
      const { home, totalInvested } = await getHomeOverviewFn();
      if (!home?.address) {
        throw redirect({ to: "/setup" });
      }
      return { home, totalInvested };
    } catch (err) {
      if (err instanceof Error && err.message === "Not authenticated") {
        throw redirect({ to: "/sign-in" });
      }
      throw err;
    }
  },
  component: AppLayout,
});

function AppLayout() {
  return (
    <>
      {/* Bottom padding clears the floating mobile tab bar (hidden at lg+). */}
      <div id="main" className="pb-28 lg:pb-12">
        <Outlet />
      </div>
      <SectionTabs />
    </>
  );
}
