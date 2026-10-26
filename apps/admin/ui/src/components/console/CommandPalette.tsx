import { useNavigate } from "@tanstack/react-router";
import { HugeiconsIcon } from "@hugeicons/react";
import { Fragment } from "react";

import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";

import { visibleNavGroups } from "./nav";

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Search pages, users, guilds…" />
      <CommandList className="max-h-[380px]">
        <CommandEmpty>No matches found.</CommandEmpty>
        {visibleNavGroups.map((group, index) => (
          <Fragment key={group.label}>
            <CommandGroup heading={group.label}>
              {group.items.map((item) => (
                <CommandItem
                  key={item.to}
                  value={`${item.label} ${item.hint} ${group.label}`}
                  onSelect={() => {
                    onOpenChange(false);
                    navigate({ to: item.to });
                  }}
                  className="gap-3 rounded-lg px-2.5 py-2"
                >
                  <span className="grid h-7 w-7 place-items-center rounded-lg bg-muted text-muted-foreground">
                    <HugeiconsIcon icon={item.icon} size={14} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <span className="flex-1 leading-tight">
                    <span className="block text-xs font-medium text-foreground">{item.label}</span>
                    <span className="block text-[13.5px] text-muted-foreground">{item.hint}</span>
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
            {index < visibleNavGroups.length - 1 ? <CommandSeparator /> : null}
          </Fragment>
        ))}
      </CommandList>
      <div className="flex items-center justify-between border-t border-border/70 px-3 py-2 text-[13px] text-muted-foreground">
        <span className="flex items-center gap-2">
          <kbd className="rounded border border-border bg-muted px-1 py-0.5 font-mono">↑↓</kbd>
          navigate
          <kbd className="rounded border border-border bg-muted px-1 py-0.5 font-mono">↵</kbd>
          open
        </span>
        <span className="font-mono">esc to close</span>
      </div>
    </CommandDialog>
  );
}
