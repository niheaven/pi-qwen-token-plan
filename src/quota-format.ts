import type { QuotaReport, QuotaSeat, QuotaWindow } from "./quota.ts";

export function windowLabel(window: QuotaWindow): string {
    if (window.count === 1 && window.unit === "Month") return "1mo";
    if (window.count === 1 && window.unit === "Week") return "1w";
    return `${window.count}${window.unit.charAt(0).toLowerCase()}`;
}

export function countdown(
    resetsAt: number | undefined,
    now = Date.now(),
): string | undefined {
    if (resetsAt === undefined) return undefined;
    const ms = resetsAt - now;
    if (ms <= 0) return "now";
    const minutes = Math.floor(ms / 60_000);
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h${minutes % 60 ? `${minutes % 60}m` : ""}`;
    const days = Math.floor(hours / 24);
    return `${days}d${hours % 24 ? `${hours % 24}h` : ""}`;
}

const BAR_WIDTH = 10;
/** A terminal that takes no colours still gets the cells, just uncoloured. */
const COLOR = !(process.env.NO_COLOR || process.env.TERM === "dumb");

/** Filled circle follows the lowest remaining percentage in the footer. */
function gauge(percent: number | undefined): string {
    if (percent === undefined) return "◔";
    if (percent >= 75) return "●";
    if (percent >= 50) return "◕";
    if (percent >= 25) return "◑";
    if (percent > 0) return "◔";
    return "○";
}

/**
 * Ten cells: green at 50%+ remaining, yellow at 20%+, red below. Colours are
 * SGR escapes, which `visibleWidth` measures as zero width; a terminal that
 * takes none (`NO_COLOR`, `TERM=dumb`) gets the same cells uncoloured.
 */
function bar(percent: number | undefined): string {
    const filled =
        percent === undefined
            ? 0
            : Math.round(
                  (Math.min(100, Math.max(0, percent)) / 100) * BAR_WIDTH,
              );
    const empty = "░".repeat(BAR_WIDTH - filled);
    if (!COLOR) return `${"█".repeat(filled)}${empty}`;
    let sgr = 31;
    if (percent !== undefined && percent >= 50) sgr = 32;
    else if (percent !== undefined && percent >= 20) sgr = 33;
    return `\x1b[${sgr}m${"█".repeat(filled)}\x1b[39m${empty}`;
}

/** A colored (or monochrome) bar followed by the percentage, everywhere. */
export function usage(percent: number): string {
    const rounded = `${Math.round(percent)}%`;
    return `${bar(percent)} ${rounded}`;
}

export type StatusOptions = {
    now?: number;
    windows?: number;
    seatFilter?: string;
};

function lowestRemaining(values: (number | undefined)[]): number | undefined {
    const numbers = values.filter(
        (value): value is number => value !== undefined,
    );
    return numbers.length > 0 ? Math.min(...numbers) : undefined;
}

function nearestReset(
    values: (number | undefined)[],
    now: number,
): string | undefined {
    const sorted = values
        .filter((value): value is number => value !== undefined)
        .sort((left, right) => left - right);
    return countdown(sorted[0], now);
}

function footerLine(
    icon: string,
    parts: string[],
    reset: string | undefined,
): string {
    return [icon, ...parts, ...(reset ? [`· ${reset}`] : [])].join(" ");
}

function windowsFooter(
    report: QuotaReport,
    options: StatusOptions,
): string | undefined {
    if (report.windows.length === 0) return undefined;
    const { now = Date.now(), windows = 2 } = options;
    const shown = report.windows.slice(0, Math.max(1, Math.min(3, windows)));
    const parts = shown.map(
        (window) => `${windowLabel(window)} ${usage(window.percentRemaining)}`,
    );
    const reset = countdown(report.windows[0]?.resetsAt, now);
    const icon = gauge(
        lowestRemaining(shown.map((window) => window.percentRemaining)),
    );
    return footerLine(icon, parts, reset);
}

/** A stale seat name must not blank the footer, so an unmatched filter falls back to all. */
function matchingSeats(seats: QuotaSeat[], filter: string): QuotaSeat[] {
    const filters = filter
        .split(",")
        .map((entry) => entry.trim().toLowerCase())
        .filter(Boolean);
    if (filters.length === 0) return seats;
    const matched = seats.filter((seat) =>
        filters.some((entry) => seat.name.toLowerCase().includes(entry)),
    );
    return matched.length > 0 ? matched : seats;
}

function seatsFooter(
    report: QuotaReport,
    options: StatusOptions,
): string | undefined {
    if (report.seats.length === 0) return undefined;
    const { now = Date.now(), seatFilter = "" } = options;
    const seats = matchingSeats(report.seats, seatFilter);
    const reset = nearestReset(
        seats.map((seat) => seat.resetsAt),
        now,
    );
    const parts = seats.map((seat) =>
        [
            seat.name,
            ...(seat.percentRemaining === undefined
                ? []
                : [usage(seat.percentRemaining)]),
        ].join(" "),
    );
    const icon = gauge(
        lowestRemaining(seats.map((seat) => seat.percentRemaining)),
    );
    return footerLine(icon, [parts.join(" · ")], reset);
}

/**
 * Compact footer text. `seatFilter` is a comma-separated list of seat names
 * (case-insensitive substring); empty shows every seat. Each figure carries a
 * colored bar, which falls back to plain cells without terminal colours.
 */
export function statusText(
    report: QuotaReport,
    options: StatusOptions = {},
): string | undefined {
    return windowsFooter(report, options) ?? seatsFooter(report, options);
}

function credits(value: number | undefined): string {
    if (value === undefined) return "?";
    return value.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

export function quotaTitle(report: QuotaReport): string {
    const base =
        report.source === "seats"
            ? "Qwen Token Plan seats"
            : "Qwen Token Plan quota";
    const plans = report.plans ?? [];
    return plans.length > 1 ? `${base} (${plans.join(", ")})` : base;
}

/** Monochrome bar: the token report's context row, which has no colour coding. */
export function plainBar(percent: number | undefined): string {
    const share =
        percent === undefined
            ? 0
            : Math.round(
                  (Math.min(100, Math.max(0, percent)) / 100) * BAR_WIDTH,
              );
    return `${"█".repeat(share)}${"░".repeat(BAR_WIDTH - share)}`;
}

function row(
    icon: string,
    label: string,
    percent: number | undefined,
    detail: string,
    reset: string | undefined,
): string {
    const pct =
        percent === undefined ? " --" : `${Math.round(percent)}%`.padStart(3);
    const tail = reset ? ` · ${reset}` : "";
    return `${icon} ${label.padEnd(16)} ${bar(percent)} ${pct}${detail}${tail}`.trimEnd();
}

/**
 * The report as rows of `gauge label bar percent left detail`, shared by the
 * panel and the plain-text fallback so both show the same numbers.
 */
export function reportRows(report: QuotaReport, now = Date.now()): string[] {
    const rows = report.windows.map((window) =>
        row(
            gauge(window.percentRemaining),
            windowLabel(window),
            window.percentRemaining,
            "",
            countdown(window.resetsAt, now),
        ),
    );
    for (const seat of report.seats) {
        const amount =
            seat.surplus !== undefined && seat.total !== undefined
                ? ` · ${credits(seat.surplus)}/${credits(seat.total)}`
                : "";
        rows.push(
            row(
                gauge(seat.percentRemaining),
                `${seat.name}${seat.spec ? ` (${seat.spec})` : ""}`,
                seat.percentRemaining,
                amount,
                countdown(seat.resetsAt, now),
            ),
        );
    }
    return rows;
}

/** Detailed report for `/qwen-quota`. */
export function formatQuota(report: QuotaReport, now = Date.now()): string {
    const lines = [quotaTitle(report), ...reportRows(report, now)];
    if (report.windows.length === 0 && report.seats.length === 0)
        lines.push(
            "  No plan answered for this key. Check the Bailian console subscription.",
        );
    if (report.errors.length > 0)
        lines.push("", ...report.errors.map((error) => `  ! ${error}`));
    return lines.join("\n");
}
