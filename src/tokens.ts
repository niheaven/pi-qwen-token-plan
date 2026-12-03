import type { Usage } from "@earendil-works/pi-ai";
import {
    calculateContextTokens,
    type SessionEntry,
} from "@earendil-works/pi-coding-agent";
import { plainBar } from "./quota-format.ts";

export type LastResponse = {
    usage: Usage;
    /** The model id that answered, not the one selected now. */
    model: string;
};

/**
 * The last response pi can trust for usage, with the model that produced it.
 * pi's own `getLastAssistantUsage` gives the numbers but not the model, so a
 * mid-session switch would report the previous model's usage as if it were the
 * new one's. Same validity rule: an aborted or errored response carries usage
 * from a context that never completed.
 */
export function lastResponse(
    entries: readonly SessionEntry[],
): LastResponse | undefined {
    for (const entry of entries.toReversed()) {
        if (entry.type !== "message") continue;
        const message = entry.message;
        if (message.role !== "assistant") continue;
        if (message.stopReason === "aborted" || message.stopReason === "error")
            continue;
        const usage = message.usage;
        if (calculateContextTokens(usage) <= 0) continue;
        return { usage, model: message.model };
    }
    return undefined;
}

/** `270.6K` / `1.0M`, so a context row fits a narrow panel. */
function shortCount(value: number | undefined): string {
    if (value === undefined || !Number.isFinite(value)) return "?";
    if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
    if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
    return `${value}`;
}

const count = (value: number | null | undefined) =>
    typeof value === "number" ? value.toLocaleString("en-US") : "?";

export type TokenReport = {
    /** pi's estimate against the selected model's window. */
    context:
        | { tokens: number; contextWindow: number; percent: number | null }
        | { tokens: null; contextWindow: number }
        | undefined;
    /** The response that produced the usage, which a switch leaves behind. */
    last: LastResponse | undefined;
    /** The model selected now. */
    current: string;
    /** Hosted tool counts, tagged with the model that answered. */
    tools: { model: string; counts: Record<string, number> } | undefined;
};

/**
 * Panel rows. `context` follows the selected model, since pi estimates the
 * replayed transcript against that window; the usage rows follow the model
 * that answered, which after a switch is the previous one until it replies.
 */
export function tokenRows(report: TokenReport): string[] {
    const lines: string[] = [];
    const context = report.context;
    if (context && context.tokens != null) {
        const percent = context.percent ?? 0;
        lines.push(
            `context  ${plainBar(percent)} ${percent.toFixed(1).padStart(5)}% · ${shortCount(context.tokens)} / ${shortCount(context.contextWindow)}`,
        );
    } else {
        lines.push(
            `context  unavailable; window ${shortCount(context?.contextWindow)}`,
        );
    }
    const last = report.last;
    if (last) {
        if (last.model !== report.current) lines.push(`last     ${last.model}`);
        const rows: [string, number | null | undefined][] = [
            ["input", last.usage.input],
            ["cached", last.usage.cacheRead],
            ["output", last.usage.output],
        ];
        if (last.usage.reasoning) rows.push(["thinking", last.usage.reasoning]);
        for (const [label, value] of rows)
            lines.push(`${label.padEnd(8)} ${count(value).padStart(9)}`);
    } else {
        lines.push("no response usage yet");
    }
    const tools = report.tools;
    if (tools && tools.model === report.current)
        lines.push(
            `tools    ${Object.entries(tools.counts)
                .map(([name, value]) => `${name} ${value}`)
                .join(" · ")}`,
        );
    return lines;
}
