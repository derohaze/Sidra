import { createFileRoute } from "@tanstack/react-router";
import { Archive, Download } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { AdminActionForm, AdminApiTablePage, AdminPageFrame } from "@/components/console/AdminApiPage";
import { Field, SelectInput, TextInput } from "@/components/console/controls";
import { Panel } from "@/components/console/primitives";
import { Button } from "@/components/ui/button";
import { adminApi } from "@/lib/admin-api";
import { getAdminApiErrorMessage } from "@/lib/use-admin-api";

export const Route = createFileRoute("/_console/archives")({ component: ArchivesPage });

function ArchiveDownloadForm() {
  const [subjectType, setSubjectType] = useState("user");
  const [subjectId, setSubjectId] = useState("");
  const [archiveId, setArchiveId] = useState("");
  const [pending, setPending] = useState(false);

  async function download(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    try {
      const response = await adminApi.get<{ downloadUrl?: string }>(
        `/archives/${encodeURIComponent(subjectType)}/${encodeURIComponent(subjectId)}/${encodeURIComponent(archiveId)}/download`,
      );
      if (!response.downloadUrl) throw new Error("The archive API did not return a download URL.");
      const url = new URL(response.downloadUrl, window.location.origin);
      if (url.protocol !== "https:" && url.origin !== window.location.origin) {
        throw new Error("The archive API returned an unsupported download URL.");
      }
      window.location.assign(url.href);
    } catch (error) {
      toast.error(getAdminApiErrorMessage(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <Panel title="Download archive" subtitle="Request a short-lived download URL for an existing archive." icon={Download} padded>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => void download(event)}>
        <Field label="Subject type" required>
          <SelectInput
            required
            value={subjectType}
            onChange={(event) => setSubjectType(event.target.value)}
          >
            <option value="user">User</option>
            <option value="guild">Guild</option>
          </SelectInput>
        </Field>
        <Field label="Subject ID" required>
          <TextInput required value={subjectId} onChange={(event) => setSubjectId(event.target.value)} />
        </Field>
        <Field label="Archive ID" required className="sm:col-span-2">
          <TextInput required value={archiveId} onChange={(event) => setArchiveId(event.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <Button type="submit" disabled={pending}>
            <Download className="h-3 w-3" />
            {pending ? "Preparing…" : "Get download URL"}
          </Button>
        </div>
      </form>
    </Panel>
  );
}

function ArchivesPage() {
  return (
    <AdminPageFrame
      title="Archives"
      description="Request archives for accounts or guilds, track progress and download completed exports."
    >
      <div className="grid gap-3 xl:grid-cols-2">
        <AdminActionForm
          title="Request archive"
          description="Choose a user or guild ID. Progress and download availability are returned by the API."
          icon={Archive}
          endpoint={(values) =>
            values.subject_type === "guild"
              ? `/guilds/${encodeURIComponent(values.subject_id)}/archives`
              : `/users/${encodeURIComponent(values.subject_id)}/archives`
          }
          fields={[
            {
              name: "subject_type",
              label: "Subject type",
              type: "select",
              options: ["user", "guild"],
              required: true,
            },
            { name: "subject_id", label: "Subject ID", required: true },
            {
              name: "include_attachments",
              label: "Include attachments",
              type: "switch",
              defaultValue: "false",
            },
            { name: "audit_reason", label: "Audit reason" },
          ]}
          submitLabel="Request archive"
          buildBody={(values) => ({ include_attachments: values.include_attachments === "true" })}
        />
        <ArchiveDownloadForm />
      </div>
      <AdminApiTablePage
        embedded
        title="Archive jobs"
        description="Archive requests and their current status from the admin API."
        endpoint="/archives?subject_type=all&limit=50"
        recordsKey="archives"
        searchParams={["subject_type", "subject_id", "requested_by", "include_expired"]}
        filterOptions={{ subject_type: ["user", "guild", "all"], include_expired: ["false", "true"] }}
        columns={[
          { key: "archive_id", label: "Archive ID" },
          { key: "subject_type", label: "Type" },
          { key: "subject_id", label: "Subject ID" },
          { key: "requested_at", label: "Requested" },
          { key: "progress_percent", label: "Progress" },
          { key: "progress_step", label: "Current step" },
          { key: "download_url_expires_at", label: "Download expires" },
        ]}
      />
    </AdminPageFrame>
  );
}
