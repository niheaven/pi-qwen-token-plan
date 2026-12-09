import assert from "node:assert/strict";
import { test } from "node:test";
import {
    buildDecisionModel,
    buildModels,
    isResponsesModel,
    isVideoModel,
} from "../src/models.ts";

test("responses capability follows the family, not the catalog size", () => {
    assert.equal(isResponsesModel("qwen3.8-flash"), true);
    assert.equal(isResponsesModel("deepseek-v4-pro"), true);
    assert.equal(isResponsesModel("glm-5"), false);
    assert.equal(isResponsesModel("glm-5.1"), false);
    assert.equal(isResponsesModel("glm-5.2"), true);
    assert.equal(isResponsesModel("glm-5.3"), true);
    assert.equal(isResponsesModel("glm-5.4"), true);
    assert.equal(isResponsesModel("kimi-k2.5"), false);
    assert.equal(isResponsesModel("kimi-k3.1-pro"), true);
    assert.equal(isResponsesModel("qwen-image-2.0"), false);
    assert.equal(isResponsesModel("auto"), true);
});

test("the decision model is a classifier and is opt-in", () => {
    const host = "https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1";
    assert.deepEqual(
        buildModels(["qwen3.8-flash"], host).map((model) => model.id),
        ["qwen3.8-flash"],
    );
    const models = buildModels(["qwen3.8-flash"], host, undefined, {
        decision: true,
    });
    const decision = models.find((model) => model.id === "decision-model");
    assert.deepEqual(decision, {
        type: "classifier",
        id: "decision-model",
        name: "Qwen Decision Model",
        api: "typesafe-system-one",
        baseUrl: host,
        input: ["text", "image"],
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        contextWindow: 268_288,
        compat: { imageInput: "assets", sendImageOptInHeader: false },
    });
    assert.equal(buildDecisionModel(host).contextWindow, 268_288);
});

test("video ids never become models", () => {
    const ids = ["happywan", "wan3.0-video", "wan2.7-image", "qwen3.8-flash"];
    const built = buildModels(ids).map((model) => model.id);
    assert.deepEqual(built, ["wan2.7-image", "qwen3.8-flash"]);
    assert.equal(isVideoModel("happywan"), true);
    assert.equal(isVideoModel("wan3.0-video"), true);
    // An image id must not be mistaken for a video because of its prefix.
    assert.equal(isVideoModel("wan2.7-image"), false);
    assert.equal(isVideoModel("qwen3.8-flash"), false);
});

test("kimi-k3.1-pro keeps its documented window and full effort scale", () => {
    const [model] = buildModels([
        "kimi-k3.1-pro",
    ]) as import("../src/models.ts").ModelConfig[];
    assert.equal(model.api, "openai-responses");
    assert.equal(model.contextWindow, 1_048_576);
    assert.equal(model.maxTokens, 1_048_576);
    assert.deepEqual(model.input, ["text", "image"]);
    // Probed: every effort answers, and `none` stops the model thinking.
    assert.equal(model.thinkingLevelMap?.high, "high");
    assert.equal(model.thinkingLevelMap?.off, null);
});

test("display names use the brand casing", () => {
    const names = buildModels([
        "glm-5.4",
        "kimi-k2.7-code",
        "MiniMax-M2.5",
        "deepseek-v4-pro",
    ]).map((model) => model.name);
    assert.deepEqual(names, [
        "GLM 5.4",
        "Kimi K2.7 Code",
        "MiniMax M2.5",
        "DeepSeek V4 Pro",
    ]);
});

test("known models keep their metadata and unknown ones get a fallback", () => {
    const models = buildModels([
        "qwen3.8-flash",
        "qwen4-max",
        "glm-5",
        "glm-5.3",
        "glm-5.4",
        "qwen3.8-flash",
    ]);
    assert.deepEqual(
        models.map((model) => model.id),
        ["qwen3.8-flash", "qwen4-max", "glm-5", "glm-5.3", "glm-5.4"],
    );
    const flash = models[0] as import("../src/models.ts").ModelConfig;
    assert.equal(flash.api, "openai-responses");
    assert.deepEqual(flash.input, ["text", "image"]);
    assert.equal(flash.maxTokens, 131_072);
    assert.equal(flash.thinkingLevelMap?.high, null);
    const max = models[1] as import("../src/models.ts").ModelConfig;
    assert.equal(max.maxTokens, 262_144);
    assert.equal(max.thinkingLevelMap?.high, "high");
    const glm5 = models[2] as import("../src/models.ts").ModelConfig;
    assert.equal(glm5.api, "anthropic-messages");
    assert.deepEqual(glm5.input, ["text"]);
    assert.equal(glm5.maxTokens, 16_384);
    assert.equal(glm5.contextWindow, 202_752);
    const glm = models[3] as import("../src/models.ts").ModelConfig;
    assert.deepEqual(glm.input, ["text"]);
    assert.equal(glm.maxTokens, 131_072);
    // glm-5.4 is the first glm that takes images; it still answers Responses.
    const glm54 = models[4] as import("../src/models.ts").ModelConfig;
    assert.equal(glm54.api, "openai-responses");
    assert.deepEqual(glm54.input, ["text", "image"]);
    assert.equal(glm54.contextWindow, 1_048_576);
    assert.equal(glm54.maxTokens, 131_072);
    assert.equal(glm54.thinkingLevelMap?.max, "max");
    assert.equal(glm54.thinkingLevelMap?.off, null);
});
test("Anthropic models derive the apps/anthropic base URL", async () => {
    const { buildMessagesModel } = await import("../src/models.ts");
    assert.equal(
        buildMessagesModel(
            "glm-5",
            "https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1",
        ).baseUrl,
        "https://token-plan.cn-beijing.maas.aliyuncs.com/apps/anthropic",
    );
    const custom = buildMessagesModel("glm-5", "https://proxy.example/v1");
    assert.equal(custom.baseUrl, "https://proxy.example/v1/apps/anthropic");
});
