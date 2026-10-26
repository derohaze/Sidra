import type { AdminActionField } from "@/components/console/AdminApiPage";

export const ENFORCEMENT_REASON_OPTIONS = [
	["3", "Spam"],
	["4", "Cheating or exploitation"],
	["5", "Coordinated raiding"],
	["6", "Automation or self bot"],
	["7", "Nonconsensual sexual content"],
	["8", "Scam or social engineering"],
	["9", "Child sexual content"],
	["10", "Privacy violation or doxxing"],
	["11", "Harassment or bullying"],
	["12", "Payment fraud"],
	["13", "Child safety violation"],
	["14", "Billing dispute or abuse"],
	["15", "Unsolicited explicit content"],
	["16", "Graphic violence"],
	["17", "Ban evasion"],
	["18", "Token or credential scam"],
	["20", "Hate speech or extremist content"],
	["21", "Malicious links or malware"],
	["22", "Impersonation or false identity"],
	["23", "Threats or violent speech"],
	["24", "Violent extremism"],
	["25", "Self harm promotion"],
	["26", "Sexual content placement"],
	["27", "Illegal goods or activity"],
	["28", "Harmful deception"],
	["29", "Reporting abuse"],
	["30", "Underage account"],
	["31", "Copyright"],
] as const;

export const ENFORCEMENT_DECISION_FIELDS: AdminActionField[] = [
	{ name: "reason_code", label: "Enforcement reason", type: "select", options: ENFORCEMENT_REASON_OPTIONS.map(([value]) => value), optionLabels: Object.fromEntries(ENFORCEMENT_REASON_OPTIONS), required: true },
	{ name: "source", label: "Review source", type: "select", options: ["own_review", "report"], required: true },
	{ name: "automation", label: "Automated tools", type: "select", options: ["none", "flagged"], required: true },
	{ name: "statement", label: "Message to the account holder", type: "textarea" },
	{ name: "report_ids", label: "Related report IDs", type: "textarea", required: true, placeholder: "One report ID per line", visibleWhen: { field: "source", value: "report" } },
	{ name: "channel_ids", label: "Evidence channel IDs", type: "textarea", placeholder: "Use the same order as message IDs" },
	{ name: "message_ids", label: "Evidence message IDs", type: "textarea", placeholder: "Use the same order as channel IDs" },
	{ name: "rights_holder", label: "Rights holder", required: true, visibleWhen: { field: "reason_code", value: "31" } },
	{ name: "confirmations", label: "Required confirmations", type: "checkboxes", options: ["evidence_preserved", "reports_filed_or_not_required"], optionLabels: { evidence_preserved: "Evidence has been preserved", reports_filed_or_not_required: "Reports have been filed or are not required" } },
];

export const MODERATION_BASIS_FIELDS: AdminActionField[] = [
	{ name: "basis_type", label: "Reason for this action", type: "select", options: ["enforcement", "holder_request", "housekeeping"], required: true },
	...ENFORCEMENT_DECISION_FIELDS.map((field) => {
		const conditions = !field.visibleWhen ? [] : "all" in field.visibleWhen ? field.visibleWhen.all : [field.visibleWhen];
		return { ...field, visibleWhen: { all: [{ field: "basis_type", value: "enforcement" }, ...conditions] } };
	}),
];

export function splitFormList(value: string) {
	return value.split(/[\n,]/).map((entry) => entry.trim()).filter(Boolean);
}

export function buildEnforcementDecision(values: Record<string, string>) {
	const decision: Record<string, unknown> = {
		reason_code: Number(values.reason_code),
		source: values.source,
		automation: values.automation,
	};
	if (values.statement) decision.statement = values.statement;
	if (values.reason_code === "31" && !values.rights_holder?.trim()) throw new Error("Enter the rights holder for a copyright decision.");
	if (values.rights_holder) decision.rights_holder = values.rights_holder;
	if (values.source === "report") {
		const reportIds = splitFormList(values.report_ids ?? "");
		if (!reportIds.length) throw new Error("Add at least one report ID for a report based decision.");
		decision.report_ids = reportIds;
	}
	const channelIds = splitFormList(values.channel_ids ?? "");
	const messageIds = splitFormList(values.message_ids ?? "");
	if (channelIds.length !== messageIds.length) throw new Error("Add one evidence message ID for every evidence channel ID.");
	if (channelIds.length) decision.evidence = channelIds.map((channel_id, index) => ({ channel_id, message_id: messageIds[index] }));
	const confirmations = splitFormList(values.confirmations ?? "");
	if (["13", "24"].includes(values.reason_code) && !["evidence_preserved", "reports_filed_or_not_required"].every((value) => confirmations.includes(value))) {
		throw new Error("Confirm evidence preservation and report filing for this decision.");
	}
	if (confirmations.length) decision.confirmations = confirmations;
	return decision;
}

export function buildModerationBasis(values: Record<string, string>) {
	if (values.basis_type !== "enforcement") return { type: values.basis_type };
	const decision = buildEnforcementDecision(values);
	return { type: values.basis_type, decision };
}
