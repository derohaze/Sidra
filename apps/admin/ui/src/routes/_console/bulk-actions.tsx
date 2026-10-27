import { createFileRoute } from "@tanstack/react-router";

import { AdminActionForm, AdminPageFrame } from "@/components/console/AdminApiPage";
import { GUILD_FEATURE_OPTIONS, USER_FLAG_LABELS, USER_FLAGS_ADDABLE, USER_FLAGS_BULK_REMOVABLE } from "@/components/console/admin-options";
import { ENFORCEMENT_REASON_OPTIONS } from "@/components/console/moderation-form";

export const Route = createFileRoute("/_console/bulk-actions")({ component: BulkActionsPage });

const tasks = [
	"update_user_flags",
	"update_guild_features",
	"add_guild_members",
	"schedule_user_deletion",
	"delete_user_messages",
];

function splitIds(value: string) {
	return value.split(/[\n,]/).map((entry) => entry.trim()).filter(Boolean);
}

function moderationBasis(values: Record<string, string>) {
	if (values.basis_type !== "enforcement") return { type: values.basis_type };
	return {
		type: values.basis_type,
		decision: {
			reason_code: Number(values.reason_code),
			source: "own_review",
			automation: values.automation,
			statement: values.statement,
		},
	};
}

function BulkActionsPage() {
	return (
		<AdminPageFrame title="Bulk actions" description="Queue supported account and guild operations. Every job is validated by the admin service and tracked in Jobs.">
			<AdminActionForm
				title="Queue a bulk operation"
				description="Choose an operation, enter the affected accounts or guilds, and review the details before queuing it."
				endpoint="/bulk-jobs"
				fields={[
					{ name: "task", label: "Operation", type: "select", options: tasks, required: true, placeholder: "Choose an operation" },
					{ name: "user_ids", label: "User IDs", type: "textarea", required: true, placeholder: "Enter one ID per line or separate IDs with commas", visibleWhen: { field: "task", value: "update_user_flags" } },
					{ name: "user_ids", label: "User IDs", type: "textarea", required: true, placeholder: "Enter one ID per line or separate IDs with commas", visibleWhen: { field: "task", value: "add_guild_members" } },
					{ name: "guild_id", label: "Guild ID", required: true, visibleWhen: { field: "task", value: "add_guild_members" } },
					{ name: "user_ids", label: "User IDs", type: "textarea", required: true, placeholder: "Enter one ID per line or separate IDs with commas", visibleWhen: { field: "task", value: "schedule_user_deletion" } },
					{ name: "days_until_deletion", label: "Days until deletion", type: "number", required: true, visibleWhen: { field: "task", value: "schedule_user_deletion" } },
					{ name: "user_ids", label: "User IDs", type: "textarea", required: true, placeholder: "Enter one ID per line or separate IDs with commas", visibleWhen: { field: "task", value: "delete_user_messages" } },
					{ name: "guild_ids", label: "Guild IDs", type: "textarea", required: true, placeholder: "Enter one ID per line or separate IDs with commas", visibleWhen: { field: "task", value: "update_guild_features" } },
                    { name: "add_flags", label: "Add account flags", type: "checkboxes", options: USER_FLAGS_ADDABLE, optionLabels: USER_FLAG_LABELS, visibleWhen: { field: "task", value: "update_user_flags" } },
                    { name: "remove_flags", label: "Remove account flags", type: "checkboxes", options: USER_FLAGS_BULK_REMOVABLE, optionLabels: USER_FLAG_LABELS, visibleWhen: { field: "task", value: "update_user_flags" } },
                    { name: "add_features", label: "Add guild features", type: "checkboxes", options: GUILD_FEATURE_OPTIONS, visibleWhen: { field: "task", value: "update_guild_features" } },
                    { name: "remove_features", label: "Remove guild features", type: "checkboxes", options: GUILD_FEATURE_OPTIONS, visibleWhen: { field: "task", value: "update_guild_features" } },
					{ name: "basis_type", label: "Reason for deletion", type: "select", options: ["housekeeping", "holder_request", "enforcement"], required: true, visibleWhen: { field: "task", value: "schedule_user_deletion" } },
					{ name: "basis_type", label: "Reason for deletion", type: "select", options: ["housekeeping", "holder_request", "enforcement"], required: true, visibleWhen: { field: "task", value: "delete_user_messages" } },
                    ...["schedule_user_deletion", "delete_user_messages"].flatMap((task) => [
                      { name: "reason_code", label: "Enforcement reason", type: "select" as const, options: ENFORCEMENT_REASON_OPTIONS.map(([value]) => value), optionLabels: Object.fromEntries(ENFORCEMENT_REASON_OPTIONS), required: true, visibleWhen: { all: [{ field: "basis_type", value: "enforcement" }, { field: "task", value: task }] } },
                      { name: "automation", label: "Automated tools", type: "select" as const, options: ["none", "flagged"], required: true, visibleWhen: { all: [{ field: "basis_type", value: "enforcement" }, { field: "task", value: task }] } },
                      { name: "statement", label: "Message to affected users", type: "textarea" as const, required: true, visibleWhen: { all: [{ field: "basis_type", value: "enforcement" }, { field: "task", value: task }] } },
                    ]),
					{ name: "audit_reason", label: "Audit reason" },
				]}
				submitLabel="Queue operation"
				buildBody={(values) => {
					switch (values.task) {
						case "update_user_flags": return { task: values.task, user_ids: splitIds(values.user_ids), add_flags: values.add_flags?.split(",").filter(Boolean) ?? [], remove_flags: values.remove_flags?.split(",").filter(Boolean) ?? [] };
						case "update_guild_features": return { task: values.task, guild_ids: splitIds(values.guild_ids), add_features: values.add_features?.split(",").filter(Boolean) ?? [], remove_features: values.remove_features?.split(",").filter(Boolean) ?? [] };
						case "add_guild_members": return { task: values.task, guild_id: values.guild_id, user_ids: splitIds(values.user_ids) };
						case "schedule_user_deletion": return { task: values.task, user_ids: splitIds(values.user_ids), days_until_deletion: Number(values.days_until_deletion), basis: moderationBasis(values) };
						case "delete_user_messages": return { task: values.task, user_ids: splitIds(values.user_ids), basis: moderationBasis(values) };
						default: throw new Error("Choose a supported bulk operation.");
					}
				}}
				confirm="Queue this operation for every listed target?"
			/>
		</AdminPageFrame>
	);
}
