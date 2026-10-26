import { useEffect, useState, type ReactNode } from "react";

import { ConfirmDialog } from "./controls";

export type ConfirmOptions = {
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  tone?: "default" | "danger";
  requireText?: string;
};

type PendingConfirm = {
  options: ConfirmOptions;
  resolve: (confirmed: boolean) => void;
};

let handler: ((pending: PendingConfirm) => void) | null = null;

export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    if (!handler) {
      console.warn("Confirmation host is not mounted.");
      resolve(false);
      return;
    }
    handler({ options, resolve });
  });
}

export function ConfirmHost() {
  const [pending, setPending] = useState<PendingConfirm | null>(null);

  useEffect(() => {
    handler = (next) => {
      setPending((current) => {
        current?.resolve(false);
        return next;
      });
    };
    return () => {
      handler = null;
      setPending((current) => {
        current?.resolve(false);
        return null;
      });
    };
  }, []);

  return (
    <ConfirmDialog
      open={Boolean(pending)}
      onOpenChange={(open) => {
        if (open) return;
        setPending((current) => {
          current?.resolve(false);
          return null;
        });
      }}
      title={pending?.options.title ?? "Confirm action"}
      description={pending?.options.description ?? ""}
      confirmLabel={pending?.options.confirmLabel}
      tone={pending?.options.tone}
      requireText={pending?.options.requireText}
      onConfirm={() => {
        setPending((current) => {
          current?.resolve(true);
          return null;
        });
      }}
    />
  );
}
