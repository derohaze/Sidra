import { Link, useRouterState } from "@tanstack/react-router";
import { HugeiconsIcon } from "@hugeicons/react";
import { Activity, Command } from "lucide-react";

import { cn } from "@/lib/utils";

import { visibleNavGroups } from "./nav";

function Brand() {
  return (
    <div className="flex items-center gap-3">
      <span className="grid h-9 w-9 place-items-center rounded-lg bg-foreground text-background">
        <Activity className="h-4.5 w-4.5" />
      </span>
      <span className="leading-tight">
        <span className="block text-[18px] font-semibold tracking-tight">Sidra</span>
        <span className="block font-mono text-[11.5px] uppercase tracking-[0.2em] text-muted-foreground">
          Admin console
        </span>
      </span>
    </div>
  );
}

export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  const isActive = (to: string) => (to === "/" ? pathname === "/" : pathname.startsWith(to));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="px-4 pb-1 pt-4">
        <Brand />
      </div>

      <nav className="no-scrollbar mt-3 min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {visibleNavGroups.map((group) => (
          <div key={group.label} className="mb-3 last:mb-0">
            <p className="mb-1.5 px-2.5 text-[12px] font-semibold uppercase tracking-[0.1em] text-muted-foreground/70">
              {group.label}
            </p>
            <div className="space-y-px">
              {group.items.map((item) => {
                const active = isActive(item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => onNavigate?.()}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group flex min-h-9 items-center gap-3 rounded-md px-3 py-1.5 text-[14.5px] transition-colors duration-150",
                      active
                        ? "bg-card font-medium text-foreground shadow-[0_1px_2px_rgba(15,23,42,0.06)] ring-1 ring-border/60 dark:shadow-none"
                        : "text-muted-foreground hover:bg-card/70 hover:text-foreground",
                    )}
                  >
                    <HugeiconsIcon
                      icon={item.icon}
                      size={16}
                      strokeWidth={1.7}
                      aria-hidden="true"
                      className={cn(
                        "shrink-0",
                        active ? "text-brand" : "text-muted-foreground/80",
                      )}
                    />
                    <span className="truncate">{item.label}</span>
                    {item.badge ? (
                      <span className="ml-auto rounded bg-ember-soft px-1.5 py-0.5 font-mono text-[12.5px] font-semibold leading-none text-ember">
                        {item.badge}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-border/60 px-4 py-3">
        <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <Command className="h-3 w-3" />
          <kbd className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[12px]">
            ⌘K
          </kbd>
          quick navigation
        </p>
      </div>
    </div>
  );
}

export function Sidebar() {
  return (
    <aside className="hidden h-full w-[256px] shrink-0 flex-col bg-sidebar px-1 lg:flex xl:w-[268px]">
      <SidebarContent />
    </aside>
  );
}
