import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { Activity, AlertTriangle, ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-canvas px-4 py-8">
      <div className="pointer-events-none absolute inset-0 grid-noise opacity-40" />
      <div className="relative w-full max-w-sm">
        <div className="mb-4 flex items-center gap-3">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-foreground text-background">
            <Activity className="h-4 w-4" />
          </span>
          <span className="leading-tight">
            <span className="block text-[18px] font-semibold tracking-tight">Sidra</span>
            <span className="block font-mono text-[11.5px] uppercase tracking-[0.2em] text-muted-foreground">
              Admin console
            </span>
          </span>
        </div>
        <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-pop">{children}</section>
      </div>
    </main>
  );
}

function NotFoundComponent() {
  return (
    <Shell>
      <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-brand">404</p>
      <h1 className="mt-1 text-[21px] font-semibold tracking-tight">Page not found</h1>
      <p className="mt-1 text-[14.5px] leading-relaxed text-muted-foreground">
        This page does not exist or has been moved to another section of the console.
      </p>
      <Button asChild className="mt-4">
        <Link to="/">
          <ArrowLeft className="h-3 w-3" /> Back to overview
        </Link>
      </Button>
    </Shell>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();

  return (
    <Shell>
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-rose-soft text-rose">
        <AlertTriangle className="h-4 w-4" />
      </span>
      <h1 className="mt-2 text-[21px] font-semibold tracking-tight">This page didn’t load</h1>
      <p className="mt-1 text-[14.5px] leading-relaxed text-muted-foreground">
        Something went wrong while rendering this section. Retry the request or return to the
        overview.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          onClick={() => {
            void router.invalidate();
            reset();
          }}
        >
          Try again
        </Button>
        <Button variant="outline" asChild>
          <Link to="/">Back to overview</Link>
        </Button>
      </div>
    </Shell>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
    </QueryClientProvider>
  );
}
