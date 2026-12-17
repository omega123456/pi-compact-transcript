import type { Theme } from "@earendil-works/pi-coding-agent";
import { stripTerminalSequences, truncateToWidth } from "@earendil-works/pi-tui";

const colors = {
	"USAGE LIMIT": "error",
	"RATE LIMITED": "warning",
	DENIED: "warning",
	BLOCKED: "warning",
	CANCELLED: "muted",
	FAILED: "error",
} as const;

type Label = keyof typeof colors;
export type Failure = {
	label: Label;
	reason: string;
	blocked: boolean;
	key?: string;
};

const autoMode = /^(?:Error:\s*)?\[pi-automode\]\s+Action (blocked|denied)\b[;:.]?\s*(?:the tool did not run\.\s*)?/i;
const instructions = /\s*Do not claim success, rely on effects from this call[\s\S]*$/i;
const exhausted = /usage limit (?:has been |was )?reached|(?:hit|reached|exceeded) (?:your |the )?usage limit|insufficient_quota|quota (?:exceeded|exhausted)|usage_limit_reached/i;
const rateLimited = /rate[ _-]limit(?:ed| exceeded|_exceeded)?\b|\bHTTP(?:\/\d\.\d)?\s+429\b|429 too many requests/i;
const denied = /\bdenied\b|\bpolicy (?:blocks|prohibits|forbids)|\bnot allowed by policy/i;

function diagnostic(result: any): string {
	const parts = Array.isArray(result?.content) ? result.content : [];
	const messages = parts.map((part: any) => part?.text);
	const error = result?.details?.error ?? result?.error;
	const structured = error?.message ?? error;
	const sources = [structured, ...messages].filter(value => typeof value === "string");
	return stripTerminalSequences(sources.join("\n")).trim();
}

function labelFor(message: string, result: any, action?: string): Label {
	const details = result?.details;
	const status = details?.status ?? result?.status;
	const code = details?.error?.code ?? details?.code ?? result?.error?.code;
	const evidence = `${code ?? ""} ${message}`;
	if (exhausted.test(evidence)) return "USAGE LIMIT";
	const throttled = status === 429 || details?.statusCode === 429 || rateLimited.test(evidence);
	if (throttled) return "RATE LIMITED";
	const policyDenial = action && (action === "denied" || denied.test(message));
	if (policyDenial) return "DENIED";
	if (action) return "BLOCKED";
	const cancelled = status === "cancelled" || /^(?:Error: )?(?:Operation |Tool call )?cancelled\.?$/i.test(message);
	if (cancelled) return "CANCELLED";
	return "FAILED";
}

function reasonFor(label: Label, message: string): string {
	if (label === "USAGE LIMIT") return /\bCodex\b/i.test(message) ? "Codex usage limit reached." : "Usage limit reached.";
	if (label === "RATE LIMITED") return "Provider rate limit reached.";
	if (label === "CANCELLED") return message || "Call cancelled.";
	return message.split("\n")[0].trim() || "";
}

export function classifyFailure(result: any): Failure {
	const text = diagnostic(result);
	const action = autoMode.exec(text)?.[1].toLowerCase();
	const blocked = Boolean(action);
	const message = blocked ? text.replace(autoMode, "").replace(instructions, "").trim() : text;
	const label = labelFor(message, result, action);
	const reason = reasonFor(label, message).replace(/\s+/g, " ");
	const normalized = message.replace(/\s+/g, " ");
	const key = normalized ? JSON.stringify([label, blocked, normalized]) : undefined;
	return { label, reason, blocked, key };
}

function explanation(failure: Failure, count: number): string {
	const { reason, blocked } = failure;
	if (count > 1) return `${count} calls${blocked ? " blocked" : ""}. ${reason}`;
	if (!blocked) return reason || "No error details available.";
	const notice = "Auto Mode blocked the call before it ran.";
	const limit = failure.label === "USAGE LIMIT" || failure.label === "RATE LIMITED";
	if (limit) return `${reason} ${notice}`;
	return `${notice} ${reason}`.trim();
}

export function failureLine(failure: Failure, count: number, theme: Theme) {
	const label = theme.bold(theme.fg(colors[failure.label], failure.label));
	const badge = theme.inverse?.(label) ?? label;
	const connector = "  └─ ";
	const text = `${badge}  ${explanation(failure, count)}`;
	return (width: number) => {
		const fits = width > connector.length + failure.label.length;
		const prefix = fits ? theme.fg("dim", connector) : "";
		const ellipsis = width <= failure.label.length ? "" : "…";
		return truncateToWidth(prefix + text, Math.max(0, width), ellipsis);
	};
}
