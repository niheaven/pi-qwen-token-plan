import assert from "node:assert/strict";
import test from "node:test";
import type { Usage } from "@earendil-works/pi-ai";
import type { SessionEntry } from "@earendil-works/pi-coding-agent";
import { lastResponse, tokenRows } from "../src/tokens.ts";

const usage = (input: number, output: number): Usage => ({
    input,
    output,
    cacheRead: 0,
    cacheWrite: 0,
    totalTokens: input + output,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
});

function assistant(
    model: string,
    tokens: Usage,
    stopReason: "stop" | "aborted" | "error" = "stop",
): SessionEntry {
    return {
        type: "message",
        id: `e-${model}-${stopReason}`,
        parentId: null,
        timestamp: "2026-12-03T00:00:00.000Z",
        message: {
            role: "assistant",
            content: [],
            api: "openai-responses",
            provider: "qwen-token-plan-cn",
            model,
            usage: tokens,
            stopReason,
        },
    } as unknown as SessionEntry;
}

test("the last response names the model that answered", () => {
    const entries = [
        assistant("qwen3.8-flash", usage(100, 20)),
        assistant("deepseek-v4-pro", usage(200, 40)),
    ];
    const last = lastResponse(entries);
    assert.equal(last?.model, "deepseek-v4-pro");
    assert.equal(last?.usage.input, 200);
});

test("aborted, errored and zero-usage responses are skipped", () => {
    const entries = [
        assistant("qwen3.8-flash", usage(100, 20)),
        assistant("glm-5", usage(900, 900), "aborted"),
        assistant("glm-5", usage(900, 900), "error"),
        assistant("kimi-k2.5", usage(0, 0)),
    ];
    assert.equal(
        lastResponse(entries)?.model,
        "qwen3.8-flash",
        "a switch must not report a response that never completed",
    );
});

test("no assistant usage means nothing to show", () => {
    assert.equal(lastResponse([]), undefined);
    assert.equal(
        lastResponse([assistant("qwen3.8-flash", usage(0, 0))]),
        undefined,
    );
});

test("context follows the selected window and usage names the answering model", () => {
    const lines = tokenRows({
        context: { tokens: 270_642, contextWindow: 202_752, percent: 133.5 },
        last: {
            usage: usage(207, 867),
            model: "deepseek-v4.1-flash-1017",
        },
        current: "glm-5",
        tools: {
            model: "deepseek-v4.1-flash-1017",
            counts: { web_search: 2 },
        },
    });
    assert.match(lines[0] ?? "", /133\.5% · 270\.6K \/ 202\.8K/);
    assert.equal(
        lines[1],
        "last     deepseek-v4.1-flash-1017",
        "the usage block is labelled with the model that produced it",
    );
    assert.ok(
        !lines.some((line) => line.startsWith("tools")),
        "hosted tool counts from another model are dropped",
    );
});

test("the rows stay quiet when nothing changed", () => {
    const lines = tokenRows({
        context: { tokens: 500, contextWindow: 1_000_000, percent: 0.05 },
        last: { usage: usage(300, 20), model: "auto" },
        current: "auto",
        tools: {
            model: "auto",
            counts: { web_search: 1, code_interpreter: 2 },
        },
    });
    assert.ok(
        !(lines[1] ?? "").startsWith("last"),
        "no label when the answering model is the selected one",
    );
    assert.equal(lines.at(-1), "tools    web_search 1 · code_interpreter 2");
});

test("an unfinished session reports no usage", () => {
    assert.deepEqual(
        tokenRows({
            context: { tokens: null, contextWindow: 1_000_000 },
            last: undefined,
            current: "auto",
            tools: undefined,
        }),
        ["context  unavailable; window 1.0M", "no response usage yet"],
    );
});
