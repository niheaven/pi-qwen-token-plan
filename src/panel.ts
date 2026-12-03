import type {
    ExtensionCommandContext,
    Theme,
} from "@earendil-works/pi-coding-agent";
import {
    type Component,
    matchesKey,
    visibleWidth,
} from "@earendil-works/pi-tui";

const HINT = "Esc or Enter closes";

function clip(text: string, width: number): string {
    if (visibleWidth(text) <= width) return text;
    let out = "";
    let used = 0;
    for (const char of text) {
        const cell = visibleWidth(char);
        if (used + cell > width - 1) break;
        out += char;
        used += cell;
    }
    return `${out}…`;
}

function pad(text: string, width: number): string {
    const clipped = clip(text, width);
    return clipped + " ".repeat(Math.max(0, width - visibleWidth(clipped)));
}

function rule(width: number, lead: string, corner: string): string {
    return `${lead}${"─".repeat(Math.max(0, width - 2))}${corner}`;
}

/**
 * A read-only overlay: a titled box around a few lines of text. Scrollback is
 * not needed for what the commands show, so there is no viewport to drive.
 */
export class Panel implements Component {
    readonly capturesViewportInput = true;

    private readonly title: string;
    private readonly lines: readonly string[];
    private readonly theme: Theme;
    private readonly close: () => void;

    constructor(
        title: string,
        lines: readonly string[],
        theme: Theme,
        close: () => void,
    ) {
        this.title = title;
        this.lines = lines;
        this.theme = theme;
        this.close = close;
    }

    invalidate(): void {}

    handleInput(data: string): void {
        if (
            matchesKey(data, "escape") ||
            matchesKey(data, "enter") ||
            matchesKey(data, "ctrl+c") ||
            data === "q"
        )
            this.close();
    }

    render(width: number): string[] {
        const inner = Math.max(24, width - 2);
        const labelWidth = visibleWidth(this.title);
        const top = `╭─ ${this.theme.bold(this.theme.fg("accent", this.title))} ${"─".repeat(Math.max(0, width - 5 - labelWidth))}╮`;
        const body = this.lines.map((line) => `│ ${pad(line, inner - 2)} │`);
        const hint = `│ ${pad(this.theme.fg("dim", HINT), inner - 2)} │`;
        return [
            top,
            `│ ${" ".repeat(Math.max(0, inner - 2))} │`,
            ...body,
            `│ ${" ".repeat(Math.max(0, inner - 2))} │`,
            hint,
            rule(width, "╰", "╯"),
        ];
    }
}

export type PanelContent = { title: string; lines: readonly string[] };

/** Content width plus the frame, clamped so a short report stays a short box. */
function panelWidth(content: PanelContent): number {
    const widest = content.lines.reduce(
        (max, line) => Math.max(max, visibleWidth(line)),
        visibleWidth(content.title),
    );
    return Math.min(78, Math.max(30, widest + 4));
}

/**
 * Show a read-only panel, or fall back to a notification outside the TUI
 * (`--print`, RPC): an overlay needs a terminal it can draw over.
 */
export async function showPanel(
    ctx: ExtensionCommandContext,
    content: PanelContent,
): Promise<void> {
    const mode = (ctx as { mode?: string }).mode;
    if (typeof ctx.ui?.custom !== "function" || (mode && mode !== "tui")) {
        ctx.ui.notify([content.title, ...content.lines].join("\n"), "info");
        return;
    }
    await ctx.ui.custom<void>(
        (_tui, theme, _keys, done) =>
            new Panel(content.title, content.lines, theme, () =>
                done(undefined),
            ),
        {
            overlay: true,
            overlayOptions: {
                anchor: "center",
                width: panelWidth(content),
                maxHeight: "80%",
                margin: 1,
            },
        },
    );
}
