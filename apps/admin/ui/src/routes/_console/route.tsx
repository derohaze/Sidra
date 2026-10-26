import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { CommandPalette } from "@/components/console/CommandPalette";
import { ConfirmHost } from "@/components/console/confirm";
import { Sidebar, SidebarContent } from "@/components/console/Sidebar";
import { Topbar } from "@/components/console/Topbar";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Toaster } from "@/components/ui/sonner";

export const Route = createFileRoute("/_console")({
  component: ConsoleLayout,
});

function ConsoleShell() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const pageScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (pageScrollRef.current) pageScrollRef.current.scrollTop = 0;
  }, [pathname]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((open) => !open);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="flex h-[100dvh] min-h-[100svh] overflow-hidden bg-canvas">
      <Sidebar />
      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
        <Topbar onOpenMenu={() => setMenuOpen(true)} onOpenSearch={() => setSearchOpen(true)} />
        <main className="mx-auto flex min-h-0 w-full max-w-[1800px] flex-1 flex-col px-2 pb-2 sm:px-3 sm:pb-3 lg:px-4 lg:pb-4">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border/60 bg-card shadow-card sm:rounded-2xl">
            <div
              ref={pageScrollRef}
              className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-3 py-3.5 sm:px-5 sm:py-4 lg:px-6 lg:py-5 [-webkit-overflow-scrolling:touch]"
            >
              <Outlet />
            </div>
          </div>
        </main>
      </div>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-[248px] bg-sidebar p-0 sm:max-w-[248px]">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarContent onNavigate={() => setMenuOpen(false)} />
        </SheetContent>
      </Sheet>

      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} />
      <ConfirmHost />
      <Toaster position="bottom-right" closeButton />
    </div>
  );
}

function ConsoleLayout() {
  return <ConsoleShell />;
}
