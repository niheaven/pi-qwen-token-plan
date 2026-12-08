import assert from "node:assert/strict";
import { test } from "node:test";
import {
    DEFAULT_IMAGE_MODEL,
    normalizeImageModel,
    normalizeImageSize,
    normalizeVideoResolution,
    resolveVideoSelection,
    VIDEO_DURATION,
    VIDEO_MODEL,
    videoCandidates,
} from "../src/media-models.ts";

test("media defaults follow the plan's verified models", () => {
    assert.equal(DEFAULT_IMAGE_MODEL, "qwen-image-3.0-pro");
    assert.equal(normalizeImageModel("wan2.7-image-pro"), "wan2.7-image-pro");
    assert.equal(normalizeImageModel("unknown"), "qwen-image-3.0-pro");
    assert.equal(VIDEO_MODEL, "happywan");
    assert.deepEqual(VIDEO_DURATION, { min: 2, max: 45 });
});

test("video mode is inferred from image and reference inputs", () => {
    assert.deepEqual(resolveVideoSelection({}), {
        model: "happywan",
        mode: "t2v",
    });
    assert.deepEqual(resolveVideoSelection({ hasImage: true }), {
        model: "happywan",
        mode: "i2v",
    });
    assert.deepEqual(
        resolveVideoSelection({ hasImage: true, referenceCount: 2 }),
        { model: "happywan", mode: "r2v" },
    );
    assert.deepEqual(resolveVideoSelection({ referenceCount: 1 }), {
        model: "happywan",
        mode: "r2v",
    });
});

test("image size and video resolution normalize to the documented sets", () => {
    assert.equal(normalizeImageSize("1328*1328"), "1328*1328");
    assert.equal(normalizeImageSize("huge"), "auto");
    assert.equal(normalizeVideoResolution("720P"), "720P");
    assert.equal(normalizeVideoResolution("4K"), "auto");
});

test("the default video candidates follow the preference order", () => {
    // Catalog order does not matter: happywan is always tried first.
    assert.deepEqual(videoCandidates(undefined, ["wan3.0-video", "happywan"]), [
        "happywan",
        "wan3.0-video",
    ]);
    // Only ids from the preference list survive, whatever else the catalog has.
    assert.deepEqual(videoCandidates(undefined, ["happywan", "kling-v3"]), [
        "happywan",
    ]);
    // Without a scan both are tried.
    assert.deepEqual(videoCandidates(undefined, []), [
        "happywan",
        "wan3.0-video",
    ]);
    // An explicit request is honoured alone.
    assert.deepEqual(videoCandidates("wan3.0-video", ["happywan"]), [
        "wan3.0-video",
    ]);
});
