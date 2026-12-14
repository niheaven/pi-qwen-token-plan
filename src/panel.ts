import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import {
    type Component,
    matchesKey,
    visibleWidth,
} from "@earendil-works/pi-tui";

const HINT = "Esc or Enter closes";

/** The few theme methods this panel uses; ui.custom's theme widens to TUI's own. */
type ThemeLike = {
    bold(text: string): string;
    fg(color: "accent" | "dim", text: string): string;
};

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
 * A read-only overlay: a titled box around a few lines of text. Scrollback is not
 * needed for what the commands show, so there is no viewport to drive.
 */
export class Panel implements Component {
    readonly capturesViewportInput = true;

    private readonly title: string;
    private readonly lines: readonly string[];
    private readonly theme: ThemeLike;
    private readonly close: () => void;

    constructor(
        title: string,
        lines: readonly string[],
        theme: ThemeLike,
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
        return [top, ...body, hint, rule(width, "╰", "╯")];
    }
}

export async function showPanel(
    ctx: ExtensionCommandContext,
    input: { title: string; lines: readonly string[] },
): Promise<void> {
    if (!ctx.hasUI) {
        // No terminal to draw over: print the same lines as a notice.
        ctx.ui.notify([input.title, ...input.lines].join("\n"), "info");
        return;
    }
    await ctx.ui.custom<void>((_tui, theme, _keybindings, done) => {
        const panel = new Panel(input.title, input.lines, theme, () =>
            done(undefined),
        );
        return panel;
    });
}
