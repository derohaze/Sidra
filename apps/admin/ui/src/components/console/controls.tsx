import { Check, Copy, MoreHorizontal, type LucideIcon } from "lucide-react";
import { Children, isValidElement, useState, type ReactNode } from "react";
import type * as React from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { formatCount as formatCountValue, formatRelative, humanizeLabel } from "@/lib/format";

/* ------------------------------------------------------------------ */
/* Form controls                                                       */
/* ------------------------------------------------------------------ */

export const controlClass =
  "h-9 w-full rounded-lg border border-input bg-card px-3 text-[16px] text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-brand/50 focus:ring-2 focus:ring-brand/15 disabled:opacity-60";

export function Field({
  label,
  hint,
  children,
  className,
  required,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
  required?: boolean;
}) {
  return (
    <label className={cn("block min-w-0 space-y-1.5", className)}>
      <span className="flex items-center justify-between gap-3">
        <span
          className={cn(
            "text-[13.5px] font-semibold uppercase tracking-[0.06em] text-muted-foreground",
            required && "field-required",
          )}
        >
          {label}
        </span>
        {hint ? <span className="truncate text-[13px] text-muted-foreground/80">{hint}</span> : null}
      </span>
      {children}
    </label>
  );
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(controlClass, props.className)} />;
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cn(controlClass, "h-auto min-h-[84px] py-2.5 leading-relaxed", props.className)}
    />
  );
}

type SelectInputProps = {
  children?: ReactNode;
  className?: string;
  style?: React.CSSProperties;
  value?: string | number;
  defaultValue?: string | number;
  onChange?: (event: { target: { value: string } }) => void;
  id?: string;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  form?: string;
  dir?: "ltr" | "rtl";
  "aria-label"?: string;
  placeholder?: string;
};

type ParsedOption = {
  key: string;
  value: string;
  label: ReactNode;
  text: string;
  disabled?: boolean;
};

export function SelectInput(props: SelectInputProps) {
  const {
    children,
    className,
    style,
    value,
    defaultValue,
    onChange,
    id,
    disabled,
    required,
    name,
    form,
    dir,
    "aria-label": ariaLabel,
    placeholder,
  } = props;

  const parsed = Children.toArray(children).flatMap((child, index): ParsedOption[] => {
    if (
      !isValidElement<React.OptionHTMLAttributes<HTMLOptionElement>>(child) ||
      child.type !== "option"
    ) {
      return [];
    }
    const optionValue = String(child.props.value ?? child.props.children ?? "");
    return [
      {
        key: String(child.key ?? `${optionValue}-${index}`),
        value: optionValue,
        label: child.props.children,
        text: String(child.props.children ?? optionValue),
        ...(child.props.disabled ? { disabled: true } : {}),
      },
    ];
  });

  const placeholderOption = parsed.find((option) => option.value === "");
  const items = parsed.filter((option) => option.value !== "");
  const controlled = value !== undefined;
  const selectedValue = controlled ? String(value ?? "") : undefined;
  const fallbackValue =
    defaultValue === undefined ? undefined : String(defaultValue ?? "");
  const valueIsSelectable =
    selectedValue !== undefined && items.some((option) => option.value === selectedValue);
  const fallbackIsSelectable =
    fallbackValue !== undefined && items.some((option) => option.value === fallbackValue);
  const resolvedPlaceholder =
    placeholder ?? (placeholderOption ? placeholderOption.text : "Select an option");

  return (
    <Select
      {...(controlled
        ? { value: valueIsSelectable ? selectedValue : "" }
        : fallbackIsSelectable
          ? { defaultValue: fallbackValue }
          : {})}
      onValueChange={(nextValue) => onChange?.({ target: { value: nextValue } })}
      {...(disabled ? { disabled: true } : {})}
      {...(required ? { required: true } : {})}
      {...(name ? { name } : {})}
      {...(form ? { form } : {})}
      {...(dir ? { dir } : {})}
    >
      <SelectTrigger
        id={id}
        disabled={disabled}
        className={cn(controlClass, "cursor-pointer pr-9", className)}
        style={style}
        aria-label={ariaLabel}
      >
        <SelectValue placeholder={resolvedPlaceholder} />
      </SelectTrigger>
      <SelectContent>
        {items.map((option) => (
          <SelectItem
            key={option.key}
            value={option.value}
            {...(option.disabled ? { disabled: true } : {})}
          >
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function CheckboxField({
  label,
  description,
  checked,
  onCheckedChange,
}: {
  label: ReactNode;
  description?: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border/70 bg-card px-3 py-2.5 transition-colors hover:border-input">
      <Checkbox
        checked={checked}
        onCheckedChange={(value) => onCheckedChange(value === true)}
        className="mt-0.5"
      />
      <span className="min-w-0">
        <span className="block text-[14.5px] font-medium text-foreground">{label}</span>
        {description ? (
          <span className="mt-0.5 block text-[13.5px] leading-snug text-muted-foreground">
            {description}
          </span>
        ) : null}
      </span>
    </label>
  );
}

export function ToggleRow({
  title,
  description,
  checked,
  onCheckedChange,
  badge,
  disabled = false,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  badge?: ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-3 rounded-lg border border-border/70 bg-card px-3 py-2.5",
        className,
      )}
    >
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-1.5 text-[14.5px] font-medium text-foreground">
          {title}
          {badge}
        </p>
        {description ? (
          <p className="mt-0.5 text-[13.5px] leading-snug text-muted-foreground">{description}</p>
        ) : null}
      </div>
      <Switch
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-label={typeof title === "string" ? title : "Toggle"}
      />
    </div>
  );
}

export function ToggleGrid({
  options,
  values,
  onChange,
  optionLabels,
  optionDescriptions,
  columns = 2,
  maxHeight,
  emptyMessage = "No options are available.",
  disabledOptions = [],
}: {
  options: string[];
  values: string[];
  onChange: (next: string[]) => void;
  optionLabels?: Record<string, string>;
  optionDescriptions?: Record<string, string>;
  columns?: 1 | 2 | 3;
  maxHeight?: string;
  emptyMessage?: string;
  disabledOptions?: string[];
}) {
  const selected = new Set(values);
  const disabled = new Set(disabledOptions);
  return (
    <div
      className={cn(
        "grid gap-2 overflow-auto rounded-lg border border-border/70 bg-muted/20 p-2.5",
        columns === 3 ? "sm:grid-cols-3" : columns === 1 ? "grid-cols-1" : "sm:grid-cols-2",
      )}
      style={maxHeight ? { maxHeight } : undefined}
    >
      {options.map((option) => {
        const active = selected.has(option);
        return (
          <label
            key={option}
            className={cn(
              "flex cursor-pointer items-center justify-between gap-3 rounded-md border px-2.5 py-2 transition-colors",
              active
                ? "border-brand/25 bg-brand-soft/45"
                : "border-transparent bg-card hover:border-border/80",
              disabled.has(option) && "cursor-not-allowed opacity-60",
            )}
          >
            <span className="min-w-0">
              <span className="block truncate text-[14px] font-medium leading-tight text-foreground">
                {optionLabels?.[option] ?? humanizeLabel(option)}
              </span>
              {optionDescriptions?.[option] ? (
                <span className="mt-1 block text-[12px] leading-snug text-muted-foreground">
                  {optionDescriptions[option]}
                </span>
              ) : null}
            </span>
            <Switch
              checked={active}
              onCheckedChange={(checked) => {
                const next = new Set(selected);
                if (checked) next.add(option);
                else next.delete(option);
                onChange([...next]);
              }}
              disabled={disabled.has(option)}
              aria-label={optionLabels?.[option] ?? humanizeLabel(option)}
            />
          </label>
        );
      })}
      {!options.length ? (
        <p className="px-1 py-2 text-[14px] text-muted-foreground">{emptyMessage}</p>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Dialog & drawer                                                     */
/* ------------------------------------------------------------------ */

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  onConfirm,
  tone = "default",
  requireText,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  onConfirm: () => void;
  tone?: "default" | "danger";
  requireText?: string | undefined;
}) {
  const [typed, setTyped] = useState("");
  const blocked = Boolean(requireText) && typed !== requireText;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setTyped("");
      }}
    >
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {requireText ? (
          <Field label={`Type “${requireText}” to confirm`}>
            <TextInput
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoFocus
            />
          </Field>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant={tone === "danger" ? "destructive" : "default"}
            disabled={blocked}
            onClick={() => {
              onConfirm();
              onOpenChange(false);
              setTyped("");
            }}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SlideOver({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  width = "sm:max-w-lg",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className={cn(
          "flex w-full flex-col gap-0 overflow-y-auto border-border/80 bg-card p-0",
          width,
        )}
      >
        <SheetHeader className="border-b border-border/70 px-5 py-3.5 text-left">
          <SheetTitle className="text-lg">{title}</SheetTitle>
          {description ? <SheetDescription className="text-[14px]">{description}</SheetDescription> : null}
        </SheetHeader>
        <div className="flex-1 space-y-3 px-5 py-4">{children}</div>
        {footer ? (
          <SheetFooter className="flex-row justify-end gap-2 border-t border-border/70 bg-muted/30 px-5 py-3">
            {footer}
          </SheetFooter>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Table helpers                                                       */
/* ------------------------------------------------------------------ */

export type RowAction = {
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  tone?: "danger" | undefined;
  separatorBefore?: boolean | undefined;
  disabled?: boolean | undefined;
};

export function RowMenu({
  actions,
  label = "Row actions",
}: {
  actions: RowAction[];
  label?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          className="text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <MoreHorizontal className="h-3.5 w-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {actions.map((action) => (
          <div key={action.label}>
            {action.separatorBefore ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem
              {...(action.disabled === undefined ? {} : { disabled: action.disabled })}
              onSelect={() => action.onSelect()}
              className={cn(
                "gap-2 text-[14px]",
                action.tone === "danger" && "text-rose focus:bg-rose-soft focus:text-rose",
              )}
            >
              {action.icon ? <action.icon className="h-3 w-3" /> : null}
              {action.label}
            </DropdownMenuItem>
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function BulkBar({
  count,
  onClear,
  children,
}: {
  count: number;
  onClear: () => void;
  children: ReactNode;
}) {
  if (count === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-brand/20 bg-brand-soft/60 px-4 py-2.5">
      <span className="rounded bg-brand px-1.5 py-0.5 font-mono text-[13px] font-semibold leading-none text-white">
        {count}
      </span>
      <span className="text-[14px] font-medium text-foreground">selected</span>
      <span className="ml-1 flex flex-wrap items-center gap-1.5">{children}</span>
      <button
        type="button"
        onClick={onClear}
        className="ml-auto text-[13.5px] font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
      >
        Clear selection
      </button>
    </div>
  );
}

export function Pager({
  page,
  pageSize,
  total,
  onPage,
  onPageSize,
  pageSizeOptions = [10, 25, 50, 100],
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
  onPageSize?: (size: number) => void;
  pageSizeOptions?: number[];
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const start = total === 0 ? 0 : page * pageSize + 1;
  const end = Math.min(total, (page + 1) * pageSize);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-4 py-2.5">
      <p className="text-[13.5px] text-muted-foreground">
        Showing{" "}
        <span className="font-medium text-foreground">
          {start}–{end}
        </span>{" "}
        of <span className="font-medium text-foreground">{total.toLocaleString()}</span>
      </p>
      <div className="flex items-center gap-1.5">
        {onPageSize ? (
          <SelectInput
            aria-label="Rows per page"
            value={pageSize}
            onChange={(event) => onPageSize(Number(event.target.value))}
            className="h-8 w-[104px] text-[13.5px]"
          >
            {pageSizeOptions.map((size) => (
              <option key={size} value={size}>
                {size} / page
              </option>
            ))}
          </SelectInput>
        ) : null}
        <Button
          variant="outline"
          size="sm"
          className="h-8"
          disabled={page === 0}
          onClick={() => onPage(page - 1)}
        >
          Previous
        </Button>
        <span className="px-1 font-mono text-[13.5px] text-muted-foreground">
          {page + 1} / {pages}
        </span>
        <Button
          variant="outline"
          size="sm"
          className="h-8"
          disabled={page + 1 >= pages}
          onClick={() => onPage(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}

export function CopyButton({
  value,
  label = "Copy ID",
  className,
}: {
  value: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(value).then(() => {
          setCopied(true);
          toast.success(`${label.replace("Copy ", "")} copied`, { description: value });
          window.setTimeout(() => setCopied(false), 1400);
        });
      }}
      className={cn(
        "inline-flex items-center gap-1 text-[13.5px] font-medium text-muted-foreground transition-colors hover:text-foreground",
        className,
      )}
    >
      {copied ? <Check className="h-3 w-3 text-mint" /> : <Copy className="h-3 w-3" />}
      {copied ? "Copied" : label}
    </button>
  );
}

export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-2 border-b border-border/70 p-3.5 lg:flex-row lg:items-center",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function FilterGroup({
  children,
  label,
  className,
}: {
  children: ReactNode;
  label?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {label ? (
        <span className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted-foreground/80">
          {label}
        </span>
      ) : null}
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Utilities                                                           */
/* ------------------------------------------------------------------ */

export function exportCsv(filename: string, rows: Record<string, unknown>[]) {
  if (rows.length === 0) {
    toast.error("Nothing to export", { description: "The current view has no rows." });
    return;
  }
  const headers = Object.keys(rows[0] ?? {});
  const escape = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const csv = [
    headers.join(","),
    ...rows.map((row) => headers.map((key) => escape(row[key])).join(",")),
  ].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
  toast.success("Export ready", { description: `${rows.length} rows saved to ${filename}` });
}

export const formatCount = formatCountValue;

export function shortTime() {
  return new Date().toLocaleTimeString("en-GB", { hour12: false });
}

export { formatRelative };
