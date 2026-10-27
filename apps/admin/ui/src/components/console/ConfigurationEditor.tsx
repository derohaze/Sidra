import { useState } from "react";

import { humanizeLabel } from "@/components/console/StructuredData";
import { Field, SelectInput, TextInput, ToggleRow } from "@/components/console/controls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { isRecord } from "@/lib/format";
import { cn } from "@/lib/utils";

type ConfigRecord = Record<string, unknown>;
type ValueKind = "text" | "number" | "boolean" | "group" | "list";

function emptyValue(kind: ValueKind): unknown {
  if (kind === "number") return 0;
  if (kind === "boolean") return false;
  if (kind === "group") return {};
  if (kind === "list") return [];
  return "";
}

function emptyLike(value: unknown): unknown {
  if (Array.isArray(value)) return [];
  if (isRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, emptyLike(entry)]));
  }
  if (typeof value === "boolean") return false;
  if (typeof value === "number") return 0;
  return "";
}

function valueKind(value: unknown): ValueKind {
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  if (isRecord(value)) return "group";
  if (Array.isArray(value)) return "list";
  return "text";
}

function ConfigNode({
  label,
  value,
  onChange,
  allowedKeys,
  allowedKeysByPath,
  resettableKeysByPath,
  path = "",
  depth = 0,
}: {
  label: string;
  value: unknown;
  onChange: (next: unknown) => void;
  allowedKeys?: string[];
  allowedKeysByPath?: Record<string, string[]>;
  resettableKeysByPath?: Record<string, string[]>;
  path?: string;
  depth?: number;
}) {
  const [newKey, setNewKey] = useState("");
  const [newKind, setNewKind] = useState<ValueKind>("text");
  const [newListKind, setNewListKind] = useState<ValueKind>("text");
  const title = humanizeLabel(label);

  if (value === null || value === undefined) {
    return (
      <Field label={title} hint="Not configured">
        <SelectInput
          aria-label={`${title} value type`}
          value="unset"
          onChange={(event) => {
            const kind = event.target.value as ValueKind | "unset";
            if (kind !== "unset") onChange(emptyValue(kind));
          }}
        >
          <option value="unset">Choose a value type</option>
          <option value="text">Text</option>
          <option value="number">Number</option>
          <option value="boolean">On or off</option>
          <option value="group">Settings group</option>
          <option value="list">List</option>
        </SelectInput>
      </Field>
    );
  }

  if (typeof value === "boolean") {
    return (
      <ToggleRow
        title={title}
        description={value ? "Enabled" : "Disabled"}
        checked={value}
        onCheckedChange={onChange}
      />
    );
  }

  if (typeof value === "number") {
    return (
      <Field label={title}>
        <Input
          type="number"
          value={value}
          onChange={(event) => onChange(event.target.value === "" ? 0 : Number(event.target.value))}
        />
      </Field>
    );
  }

  if (typeof value === "string") {
    return (
      <Field label={title} className={value.length > 100 || value.includes("\n") ? "sm:col-span-2" : undefined}>
        {value.length > 100 || value.includes("\n") ? (
          <Textarea value={value} onChange={(event) => onChange(event.target.value)} />
        ) : (
          <Input value={value} onChange={(event) => onChange(event.target.value)} />
        )}
      </Field>
    );
  }

  if (Array.isArray(value)) {
    const isPrimitiveList = value.every(
      (entry) => entry === null || ["string", "number", "boolean"].includes(typeof entry),
    );
    return (
      <section className="min-w-0 space-y-2 rounded-lg border border-border/70 bg-muted/15 p-2.5 sm:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[14px] font-semibold text-foreground">{title}</h3>
          {value.length === 0 ? (
            <div className="flex items-center gap-1.5">
              <SelectInput
                aria-label={`${title} new item type`}
                value={newListKind}
                onChange={(event) => setNewListKind(event.target.value as ValueKind)}
                className="h-7 w-28 text-[13.5px]"
              >
                <option value="text">Text</option>
                <option value="number">Number</option>
                <option value="boolean">On or off</option>
                <option value="group">Settings group</option>
                <option value="list">List</option>
              </SelectInput>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => onChange([...value, emptyValue(newListKind)])}
              >
                Add item
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() =>
                onChange([
                  ...value,
                  isPrimitiveList ? emptyValue(valueKind(value[0])) : emptyLike(value[0]),
                ])
              }
            >
              Add item
            </Button>
          )}
        </div>
        {isPrimitiveList ? (
          <div className="grid gap-1.5 sm:grid-cols-2">
            {value.map((entry, index) =>
              typeof entry === "boolean" ? (
                <ToggleRow
                  key={index}
                  title={`${title} ${index + 1}`}
                  checked={entry}
                  onCheckedChange={(checked) =>
                    onChange(value.map((item, itemIndex) => (itemIndex === index ? checked : item)))
                  }
                />
              ) : (
                <div key={index} className="flex min-w-0 items-center gap-1.5">
                  <Input
                    type={typeof entry === "number" ? "number" : "text"}
                    aria-label={`${title} item ${index + 1}`}
                    value={entry ?? ""}
                    onChange={(event) =>
                      onChange(
                        value.map((item, itemIndex) =>
                          itemIndex === index
                            ? typeof entry === "number"
                              ? Number(event.target.value)
                              : event.target.value
                            : item,
                        ),
                      )
                    }
                  />
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Remove ${title} item ${index + 1}`}
                    onClick={() => onChange(value.filter((_, itemIndex) => itemIndex !== index))}
                  >
                    ×
                  </Button>
                </div>
              ),
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {value.map((entry, index) => (
              <div key={index} className="rounded-lg border border-border/70 bg-card p-2.5">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <p className="text-[13.5px] font-medium text-muted-foreground">Entry {index + 1}</p>
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    onClick={() => onChange(value.filter((_, itemIndex) => itemIndex !== index))}
                  >
                    Remove
                  </Button>
                </div>
                <ConfigNode
                  label={`Entry ${index + 1}`}
                  value={entry}
                  path={path ? `${path}[]` : "[]"}
                  onChange={(next) =>
                    onChange(value.map((item, itemIndex) => (itemIndex === index ? next : item)))
                  }
                  depth={depth + 1}
                  allowedKeysByPath={allowedKeysByPath}
                  resettableKeysByPath={resettableKeysByPath}
                />
              </div>
            ))}
            {value.length === 0 ? (
              <p className="text-[13.5px] text-muted-foreground">No entries are configured.</p>
            ) : null}
          </div>
        )}
      </section>
    );
  }

  if (isRecord(value)) {
    const keys = Object.keys(value);
    const pathKeys = allowedKeysByPath?.[path] ?? (path === "" ? allowedKeys : undefined);
    const visibleKeys = pathKeys ? keys.filter((key) => pathKeys.includes(key)) : keys;
    const availableKeys = pathKeys?.filter((key) => !(key in value)) ?? [];
    return (
      <section
        className={cn(
          "min-w-0 space-y-2 rounded-lg border border-border/70 bg-muted/15 p-2.5",
          depth > 0 ? "sm:col-span-2" : "",
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[14px] font-semibold text-foreground">{title}</h3>
          {availableKeys.length ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <SelectInput
                aria-label={`Select ${title} setting`}
                value={newKey}
                onChange={(event) => setNewKey(event.target.value)}
                className="h-7 w-40 text-[13.5px]"
              >
                <option value="">Add a setting</option>
                {availableKeys.map((key) => (
                  <option key={key} value={key}>
                    {humanizeLabel(key)}
                  </option>
                ))}
              </SelectInput>
              <SelectInput
                aria-label="New setting value type"
                value={newKind}
                onChange={(event) => setNewKind(event.target.value as ValueKind)}
                className="h-7 w-28 text-[13.5px]"
              >
                <option value="text">Text</option>
                <option value="number">Number</option>
                <option value="boolean">On or off</option>
                <option value="group">Settings group</option>
                <option value="list">List</option>
              </SelectInput>
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={!newKey}
                onClick={() => {
                  onChange({ ...value, [newKey]: emptyValue(newKind) });
                  setNewKey("");
                }}
              >
                Add
              </Button>
            </div>
          ) : null}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {visibleKeys.map((key) => (
            <div key={key} className="relative min-w-0">
              <ConfigNode
                label={key}
                value={value[key]}
                path={path ? `${path}.${key}` : key}
                onChange={(next) => onChange({ ...value, [key]: next })}
                depth={depth + 1}
                allowedKeysByPath={allowedKeysByPath}
                resettableKeysByPath={resettableKeysByPath}
              />
              {resettableKeysByPath?.[path]?.includes(key) ? (
                <div className="mb-1 flex justify-end">
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    aria-label={`Reset ${humanizeLabel(key)} to default`}
                    className="h-6 px-1.5 text-[13px]"
                    disabled={value[key] === null}
                    onClick={() => onChange({ ...value, [key]: null })}
                  >
                    Use default
                  </Button>
                </div>
              ) : null}
            </div>
          ))}
          {keys.length === 0 ? (
            <p className="text-[13.5px] text-muted-foreground">No settings are configured.</p>
          ) : null}
        </div>
      </section>
    );
  }

  return <span className="text-[14px] text-muted-foreground">No value editor is available.</span>;
}

export function ConfigurationEditor({
  value,
  onChange,
  allowedKeys,
  allowedKeysByPath,
  resettableKeysByPath,
}: {
  value: unknown;
  onChange: (next: unknown) => void;
  allowedKeys?: string[];
  allowedKeysByPath?: Record<string, string[]>;
  resettableKeysByPath?: Record<string, string[]>;
}) {
  return (
    <ConfigNode
      label="Configuration"
      value={value}
      onChange={onChange}
      allowedKeys={allowedKeys}
      allowedKeysByPath={allowedKeysByPath}
      resettableKeysByPath={resettableKeysByPath}
    />
  );
}
