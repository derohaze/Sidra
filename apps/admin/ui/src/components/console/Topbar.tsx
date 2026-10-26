import { Link, useRouterState } from "@tanstack/react-router";
import { ChevronRight, KeyRound, LogOut, Menu, Search, Settings2, UserRound } from "lucide-react";
import { toast } from "sonner";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAdminApi } from "@/lib/use-admin-api";
import { cn } from "@/lib/utils";
import { adminLoginPath, runtimeConfig } from "@/runtime";

import { findNav } from "./nav";
import { Avatar } from "./primitives";
import { ThemeToggle } from "./ThemeToggle";

const iconButton =
  "grid h-9 w-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function Topbar({
  onOpenMenu,
  onOpenSearch,
}: {
  onOpenMenu: () => void;
  onOpenSearch: () => void;
}) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const current = findNav(pathname);
  const segments = pathname.split("/").filter(Boolean);
  const navDepth = current ? current.to.split("/").filter(Boolean).length : 0;
  const detail = segments.length > navDepth ? segments[segments.length - 1] : undefined;
  const me = useAdminApi<unknown>("/users/@me");
  const user = asRecord(asRecord(me.data).user);
  const name = String(user.global_name || user.username || "Account");
  const email = String(user.email || "");
  const id = typeof user.id === "string" ? user.id : "";

  async function signOut() {
    try {
      const basePath = runtimeConfig.basePath.replace(/\/$/, "");
      const response = await fetch(`${basePath}/logout` || "/logout", {
        method: "POST",
        credentials: "same-origin",
        headers: { "x-csrf-token": runtimeConfig.csrfToken },
      });
      if (!response.ok) throw new Error("Could not end the admin session.");
      window.location.replace(adminLoginPath());
    } catch {
      toast.error("Could not end the admin session. Please try again.");
    }
  }

  return (
    <header className="z-30 shrink-0 bg-canvas">
      <div className="flex h-14 items-center gap-2 px-3 sm:px-4 lg:px-5">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open navigation"
          className={cn(iconButton, "lg:hidden")}
        >
          <Menu className="h-4 w-4" />
        </button>
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-[14px]">
          <span className="hidden font-semibold tracking-tight text-foreground sm:block">Sidra</span>
          <ChevronRight className="hidden h-3 w-3 text-muted-foreground/50 sm:block" />
          <span className="hidden text-muted-foreground md:block">
            {current?.group ?? "Workspace"}
          </span>
          <ChevronRight className="hidden h-3 w-3 text-muted-foreground/50 md:block" />
          <span className="truncate font-medium text-foreground">{current?.label ?? "Overview"}</span>
          {detail ? (
            <>
              <ChevronRight className="h-3 w-3 shrink-0 text-muted-foreground/50" />
              <span className="max-w-[180px] truncate font-mono text-[13.5px] text-muted-foreground">
                {detail}
              </span>
            </>
          ) : null}
        </nav>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenSearch}
            className="hidden h-9 w-[280px] items-center gap-3 rounded-lg border border-border/70 bg-card px-3 text-left transition-colors hover:border-input md:flex"
          >
            <Search className="h-4 w-4 text-muted-foreground" />
            <span className="flex-1 truncate text-[14px] text-muted-foreground">
              Search or jump to…
            </span>
            <kbd className="rounded border border-border bg-muted/60 px-1.5 py-0.5 font-mono text-[12px] text-muted-foreground">
              ⌘K
            </kbd>
          </button>
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search"
            className={cn(iconButton, "md:hidden")}
          >
            <Search className="h-4 w-4" />
          </button>
          <ThemeToggle />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Account menu"
                className="ml-0.5 rounded-full outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-brand/40"
              >
                <Avatar name={name} tone="brand" size="md" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel className="flex items-center gap-3 py-2">
                <Avatar name={name} tone="brand" size="xs" />
                <span className="min-w-0 leading-tight">
                  <span className="block truncate text-[14.5px] font-semibold">{name}</span>
                  <span className="block truncate text-[13px] font-normal text-muted-foreground">
                    {email || id}
                  </span>
                </span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link
                  to={id ? (`/users/${encodeURIComponent(id)}` as never) : ("/users" as never)}
                  className="cursor-pointer text-xs"
                >
                  <UserRound className="h-3.5 w-3.5" /> My account
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/settings" className="cursor-pointer text-xs">
                  <Settings2 className="h-3.5 w-3.5" /> Instance settings
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/api-keys" className="cursor-pointer text-xs">
                  <KeyRound className="h-3.5 w-3.5" /> API keys
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => void signOut()}
                className="text-xs text-rose focus:bg-rose-soft focus:text-rose"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
