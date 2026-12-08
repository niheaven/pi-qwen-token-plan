import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";
import {
    buildImageBody,
    buildVideoBody,
    dashScopeRoot,
    generateVideoWithFallback,
    parseImageUrls,
    parseVideoUrl,
} from "../src/media.ts";

test("happywan reference media maps to the documented types", () => {
    const body = buildVideoBody({
        model: "happywan",
        prompt: "mix the references",
        mode: "r2v",
        references: [{ data: "AAAA", mimeType: "image/png" }],
        referenceVideos: ["https://example.com/a.mp4"],
    });
    const media = (body.input as { media: { type: string; url: string }[] })
        .media;
    assert.deepEqual(
        media.map((item) => item.type),
        ["reference_image", "reference_video"],
    );
    assert.equal(media[1]?.url, "https://example.com/a.mp4");
});

test("a first and a last frame both travel for i2v", () => {
    const body = buildVideoBody({
        model: "happywan",
        prompt: "frame to frame",
        mode: "i2v",
        image: { data: "AAAA", mimeType: "image/png" },
        lastFrame: { data: "BBBB", mimeType: "image/png" },
    });
    const media = (body.input as { media: { type: string }[] }).media;
    assert.deepEqual(
        media.map((item) => item.type),
        ["first_frame", "last_frame"],
    );
});

test("dashScopeRoot strips the compatible-mode suffix", () => {
    assert.equal(
        dashScopeRoot(
            "https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1",
        ),
        "https://token-plan.cn-beijing.maas.aliyuncs.com",
    );
    assert.equal(dashScopeRoot("https://host/"), "https://host");
});

test("image body carries text and input images", () => {
    const body = buildImageBody({
        model: "qwen-image-2.0",
        prompt: "a cube",
        size: "1024*1024",
        images: [{ data: "AAAA", mimeType: "image/png" }],
    });
    assert.equal(body.model, "qwen-image-2.0");
    assert.deepEqual(
        (body.input as { messages: { content: unknown[] }[] }).messages[0]
            .content,
        [{ text: "a cube" }, { image: "data:image/png;base64,AAAA" }],
    );
    assert.equal((body.parameters as { size: string }).size, "1024*1024");
});

test("negative prompt and agent extend are 3.0-only text-to-image options", () => {
    const three = buildImageBody({
        model: "qwen-image-3.0-pro",
        prompt: "a cube",
        negativePrompt: "blurry",
        seed: 7,
        promptExtendMode: "agent",
    });
    const parameters = three.parameters as Record<string, unknown>;
    assert.equal(parameters.negative_prompt, "blurry");
    assert.equal(parameters.seed, 7);
    assert.equal(parameters.prompt_extend_mode, "agent");

    const older = buildImageBody({
        model: "qwen-image-2.0",
        prompt: "a cube",
        negativePrompt: "blurry",
        promptExtendMode: "agent",
    });
    assert.equal(
        (older.parameters as Record<string, unknown>).negative_prompt,
        undefined,
    );

    // Agent extend is rejected for image editing, so it is dropped with inputs.
    const editing = buildImageBody({
        model: "qwen-image-3.0-pro",
        prompt: "a cube",
        images: [{ data: "AAAA", mimeType: "image/png" }],
        promptExtendMode: "agent",
    });
    assert.equal(
        (editing.parameters as Record<string, unknown>).prompt_extend_mode,
        undefined,
    );
});

test("image response URLs come from choices and results", () => {
    assert.deepEqual(
        parseImageUrls({
            output: {
                choices: [
                    {
                        message: {
                            content: [
                                { image: "https://a/1.png" },
                                { image: "https://a/2.png" },
                            ],
                        },
                    },
                ],
                results: [
                    { url: "https://a/1.png" },
                    { url: "https://a/3.png" },
                ],
            },
        }),
        ["https://a/1.png", "https://a/2.png", "https://a/3.png"],
    );
});

test("video body uses the media first frame", () => {
    const body = buildVideoBody({
        model: "wan3.0-video",
        prompt: "move",
        image: { data: "BBBB", mimeType: "image/jpeg" },
        resolution: "720P",
        duration: 5,
    });
    assert.deepEqual((body.input as { media: unknown[] }).media, [
        { type: "first_frame", url: "data:image/jpeg;base64,BBBB" },
    ]);
    assert.equal((body.parameters as { duration: number }).duration, 5);
});

test("video result URL accepts both shapes", () => {
    assert.equal(
        parseVideoUrl({ output: { video_url: "https://v/1.mp4" } }),
        "https://v/1.mp4",
    );
    assert.equal(
        parseVideoUrl({ output: { results: [{ url: "https://v/2.mp4" }] } }),
        "https://v/2.mp4",
    );
});

test("web_fetch reads the raw web_extractor output", async () => {
    const { webFetch } = await import("../src/webfetch.ts");
    let sent: Record<string, unknown> | undefined;
    let headers: Record<string, string> | undefined;
    const fakeFetch = (async (
        _url: string,
        init: { body?: string; headers?: Record<string, string> },
    ) => {
        headers = init.headers;
        sent = JSON.parse(init.body ?? "{}") as Record<string, unknown>;
        return Response.json({
            id: "resp_1",
            output: [
                {
                    type: "web_extractor_call",
                    output: "raw page text",
                    urls: ["https://example.com"],
                },
                { type: "message", content: [{ text: "model answer" }] },
            ],
        });
    }) as unknown as typeof fetch;
    const result = await webFetch({
        baseUrl: "https://host/compatible-mode/v1",
        apiKey: "k",
        url: "https://example.com",
        sessionId: "session-1",
        fetchImpl: fakeFetch,
    });
    assert.equal(result.text, "raw page text");
    assert.equal(headers?.["x-session-id"], "session-1");
    assert.equal(sent?.prompt_cache_key, "session-1");
    assert.deepEqual(
        ((sent as { tools?: { type: string }[] } | undefined)?.tools ?? []).map(
            (tool) => tool.type,
        ),
        ["web_search", "web_extractor"],
    );
});

test("taskType and the output switches reach the parameters", () => {
    const body = buildVideoBody({
        model: "happywan",
        prompt: "extend this clip",
        mode: "r2v",
        referenceVideos: ["https://example.com/a.mp4"],
        taskType: "extend",
        audio: false,
        returnLastFrame: true,
        outputFormat: "mov",
        ratio: "adaptive",
        duration: 6,
    });
    assert.deepEqual(body.parameters, {
        reference_task_type: "extend",
        audio: false,
        return_last_frame: true,
        output_format: "mov",
        ratio: "adaptive",
        duration: 6,
        watermark: false,
    });
});

test("a requested last frame is downloaded with the video", async () => {
    const fetchImpl = async (input: string | URL | Request) => {
        const url = String(input);
        if (url.endsWith("/video-synthesis"))
            return new Response(
                JSON.stringify({
                    output: { task_id: "task-1", task_status: "PENDING" },
                }),
                { status: 200 },
            );
        if (url.includes("/api/v1/tasks/"))
            return new Response(
                JSON.stringify({
                    output: {
                        task_status: "SUCCEEDED",
                        video_url: "https://example.com/v.mp4",
                        last_frame_url: "https://example.com/f.jpg",
                    },
                }),
                { status: 200 },
            );
        return new Response(Buffer.from(url.endsWith(".jpg") ? "jpg" : "mp4"), {
            status: 200,
        });
    };
    const result = await generateVideoWithFallback(
        {
            root: "https://host",
            apiKey: "k",
            prompt: "a ball",
            returnLastFrame: true,
            fetchImpl,
        },
        ["happywan"],
    );
    assert.equal(result.video.lastFrame?.url, "https://example.com/f.jpg");
    assert.equal(
        Buffer.from(result.video.lastFrame?.data ?? "", "base64").toString(),
        "jpg",
    );
});

function videoFetch(options: { reject: string; failPoll?: boolean }) {
    const submitted: string[] = [];
    const fetchImpl = async (
        input: string | URL | Request,
        init?: RequestInit,
    ) => {
        const url = String(input);
        if (url.endsWith("/video-synthesis")) {
            const body = JSON.parse(String(init?.body)) as { model: string };
            submitted.push(body.model);
            if (body.model === options.reject)
                return new Response(
                    JSON.stringify({ message: "no such model" }),
                    {
                        status: 400,
                    },
                );
            return new Response(
                JSON.stringify({
                    output: { task_id: "task-1", task_status: "PENDING" },
                }),
                { status: 200 },
            );
        }
        if (url.includes("/api/v1/tasks/"))
            return new Response(
                JSON.stringify({
                    output: options.failPoll
                        ? { task_status: "FAILED" }
                        : {
                              task_status: "SUCCEEDED",
                              video_url: "https://example.com/v.mp4",
                          },
                }),
                { status: 200 },
            );
        return new Response(Buffer.from("mp4"), { status: 200 });
    };
    return { submitted, fetchImpl };
}

test("a rejected video submission falls back to the next model", async () => {
    const { submitted, fetchImpl } = videoFetch({ reject: "happywan" });
    const result = await generateVideoWithFallback(
        { root: "https://host", apiKey: "k", prompt: "a ball", fetchImpl },
        ["happywan", "wan3.0-video"],
    );
    assert.equal(result.model, "wan3.0-video");
    assert.deepEqual(submitted, ["happywan", "wan3.0-video"]);
});

test("a failed poll is not retried on another model", async () => {
    const { submitted, fetchImpl } = videoFetch({
        reject: "none",
        failPoll: true,
    });
    await assert.rejects(() =>
        generateVideoWithFallback(
            { root: "https://host", apiKey: "k", prompt: "a ball", fetchImpl },
            ["happywan", "wan3.0-video"],
        ),
    );
    assert.deepEqual(submitted, ["happywan"]);
});
