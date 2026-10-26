import { createFileRoute } from "@tanstack/react-router";
import { MessageSquareText, Search, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { AdminPageFrame } from "@/components/console/AdminApiPage";
import { confirmAction } from "@/components/console/confirm";
import { Field, TextInput } from "@/components/console/controls";
import {
  Avatar,
  EmptyState,
  InlineAlert,
  Panel,
  RelativeTime,
  Skeleton,
} from "@/components/console/primitives";
import { Button } from "@/components/ui/button";
import { adminApi } from "@/lib/admin-api";
import { getAdminApiErrorMessage, useAdminApi, useAdminMutation } from "@/lib/use-admin-api";

export const Route = createFileRoute("/_console/messages")({ component: MessagesPage });

function initialChannelSearch() {
  const params = new URLSearchParams(window.location.search);
  const channelId = params.get("channel_id")?.trim() ?? "";
  if (!channelId) return { channelId: "", requestUrl: "" };
  const contextLimit = params.get("context_limit");
  const limit = contextLimit && /^\d+$/.test(contextLimit) ? contextLimit : "100";
  return {
    channelId,
    requestUrl: `/messages?${new URLSearchParams({ channel_id: channelId, limit })}`,
  };
}

type Message = {
  id: string;
  channel_id: string;
  channel_name?: string;
  author_username?: string;
  author_global_name?: string;
  content?: string;
  timestamp?: string;
};

type MessageSearchResponse = {
  messages?: Message[];
  message_responses?: Message[];
  total?: number;
};

function MessagesPage() {
  const [initialSearch] = useState(initialChannelSearch);
  const [channelInput, setChannelInput] = useState(initialSearch.channelId);
  const [messageQuery, setMessageQuery] = useState("");
  const [messageId, setMessageId] = useState("");
  const [attachmentId, setAttachmentId] = useState("");
  const [filename, setFilename] = useState("");
  const [auditReason, setAuditReason] = useState("");
  const [channelId, setChannelId] = useState(initialSearch.channelId);
  const [requestUrl, setRequestUrl] = useState(initialSearch.requestUrl);
  const data = useAdminApi<MessageSearchResponse>(requestUrl, Boolean(requestUrl));
  const { pending, run } = useAdminMutation();
  const messages = data.data?.messages ?? data.data?.message_responses ?? [];

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = channelInput.trim();
    if (!id) {
      toast.error("Enter a channel ID.");
      return;
    }
    const query = new URLSearchParams({ channel_id: id, limit: "100" });
    if (messageQuery.trim()) query.set("q", messageQuery.trim());
    if (messageId.trim()) query.set("message_id", messageId.trim());
    if (attachmentId.trim()) query.set("attachment_id", attachmentId.trim());
    if (filename.trim()) query.set("filename", filename.trim());
    setChannelId(id);
    setRequestUrl(`/messages?${query.toString()}`);
  }

  async function deleteMessage(message: Message) {
    const confirmed = await confirmAction({
      title: "Delete message",
      description: `Message ${message.id} will be removed from the channel for everyone.`,
      confirmLabel: "Delete message",
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      await adminApi.delete(
        `/channels/${encodeURIComponent(message.channel_id || channelId)}/messages/${encodeURIComponent(message.id)}`,
        undefined,
        auditReason,
      );
      toast.success("Message deleted");
      data.reload();
    } catch (error) {
      toast.error(getAdminApiErrorMessage(error));
    }
  }

  async function purgeChannel() {
    if (!channelId) return;
    const confirmed = await confirmAction({
      title: "Delete channel messages",
      description: `Every message in channel ${channelId} will be deleted. This cannot be undone.`,
      confirmLabel: "Delete messages",
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      await run("DELETE", `/channels/${encodeURIComponent(channelId)}`, undefined, auditReason);
      toast.success("Channel message deletion requested");
      data.reload();
    } catch (error) {
      toast.error(getAdminApiErrorMessage(error));
    }
  }

  return (
    <AdminPageFrame
      title="Messages"
      description="Look up messages by channel, text, ID or attachment and remove content with an audit trail."
      actions={
        channelId ? (
          <Button
            variant="destructive"
            size="sm"
            disabled={pending}
            onClick={() => void purgeChannel()}
          >
            <Trash2 className="h-3 w-3" /> Delete channel messages
          </Button>
        ) : null
      }
    >
      <Panel title="Search messages" subtitle="A channel ID is required for every lookup." icon={Search} padded>
        <form className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" onSubmit={search}>
          <Field label="Channel ID" required>
            <TextInput
              required
              value={channelInput}
              onChange={(event) => setChannelInput(event.target.value)}
              placeholder="Channel snowflake"
            />
          </Field>
          <Field label="Message text or ID">
            <TextInput
              value={messageQuery}
              onChange={(event) => setMessageQuery(event.target.value)}
              placeholder="Optional query"
            />
          </Field>
          <Field label="Message ID">
            <TextInput
              value={messageId}
              onChange={(event) => setMessageId(event.target.value)}
              placeholder="Optional"
            />
          </Field>
          <Field label="Attachment ID">
            <TextInput
              value={attachmentId}
              onChange={(event) => setAttachmentId(event.target.value)}
              placeholder="Optional"
            />
          </Field>
          <Field label="Attachment filename">
            <TextInput
              value={filename}
              onChange={(event) => setFilename(event.target.value)}
              placeholder="Optional"
            />
          </Field>
          <Field label="Audit reason for later actions">
            <TextInput
              value={auditReason}
              onChange={(event) => setAuditReason(event.target.value)}
              placeholder="Applied to deletes"
            />
          </Field>
          <div className="flex items-end gap-2 sm:col-span-2 xl:col-span-2">
            <Button type="submit" disabled={data.loading}>
              <Search className="h-3 w-3" /> {data.loading ? "Searching…" : "Search messages"}
            </Button>
            {requestUrl ? (
              <Button type="button" variant="outline" onClick={data.reload} disabled={data.loading}>
                Refresh
              </Button>
            ) : null}
          </div>
        </form>
      </Panel>

      {data.error ? <InlineAlert tone="danger" title="Message lookup failed">{data.error}</InlineAlert> : null}

      {!requestUrl ? (
        <Panel title="Results" subtitle="Search a channel to load messages" padded={false}>
          <EmptyState
            icon={MessageSquareText}
            title="No channel selected"
            description="Enter a channel ID above to load its recent messages and moderation tools."
          />
        </Panel>
      ) : data.loading && !data.data ? (
        <Panel title="Results" subtitle="Loading messages" padded>
          <div className="space-y-2">
            {Array.from({ length: 5 }, (_, index) => (
              <Skeleton key={index} className="h-14 w-full" />
            ))}
          </div>
        </Panel>
      ) : messages.length ? (
        <Panel
          title="Results"
          subtitle={`${data.data?.total ?? messages.length} messages returned from channel ${channelId}`}
          padded={false}
          action={
            <Button size="xs" variant="ghost" onClick={data.reload} disabled={data.loading}>
              Refresh
            </Button>
          }
        >
          <ul className="divide-y divide-border/60">
            {messages.map((message) => {
              const author =
                message.author_global_name || message.author_username || "Unknown author";
              return (
                <li key={message.id} className="flex items-start gap-3 px-3.5 py-3">
                  <Avatar name={author} size="sm" tone="brand" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-[14.5px] font-medium text-foreground">{author}</span>
                      <span className="text-[13px] text-muted-foreground">
                        {message.channel_name ?? message.channel_id}
                        {message.timestamp ? " · " : ""}
                        {message.timestamp ? <RelativeTime value={message.timestamp} /> : null}
                      </span>
                      <span className="font-mono text-[12.5px] text-muted-foreground/70">
                        {message.id}
                      </span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-foreground">
                      {message.content ?? "(No text content)"}
                    </p>
                  </div>
                  <Button
                    size="xs"
                    variant="outline"
                    className="border-rose/25 text-rose hover:border-rose/40 hover:bg-rose-soft/50"
                    disabled={pending}
                    onClick={() => void deleteMessage(message)}
                  >
                    <Trash2 className="h-3 w-3" /> Delete
                  </Button>
                </li>
              );
            })}
          </ul>
        </Panel>
      ) : (
        <Panel title="Results" padded={false}>
          <EmptyState
            icon={MessageSquareText}
            title="No messages found"
            description="The admin API returned no messages for this channel and filter set."
          />
        </Panel>
      )}
    </AdminPageFrame>
  );
}
