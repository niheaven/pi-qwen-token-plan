// Selectable media families. The plan catalog is dynamic, but these ids are the
// verified defaults; unknown ids still pass through so a new model works before
// the next catalog sync.

export const IMAGE_MODELS = [
    "qwen-image-3.0-pro",
    "qwen-image-2.0-pro",
    "qwen-image-2.0",
    "wan2.7-image-pro",
    "wan2.7-image",
] as const;

export const DEFAULT_IMAGE_MODEL = "qwen-image-3.0-pro";

/** happywan is the plan's one video model: text, first frame, references, extension. */
export const VIDEO_MODEL = "happywan";

/** Its documented clip range; the endpoint rejects anything outside it. */
export const VIDEO_DURATION = { min: 2, max: 45 } as const;

/** happywan's task types: `auto` picks one from the supplied media. */
export const VIDEO_TASK_TYPES = [
    "auto",
    "reference",
    "edit",
    "extend",
] as const;
export type VideoTaskType = (typeof VIDEO_TASK_TYPES)[number];

/**
 * Tried in this order when the caller names no model: happywan first, then the
 * older wan id, so a plan that dropped one still generates.
 */
export const VIDEO_MODEL_PREFERENCE = ["happywan", "wan3.0-video"] as const;

/** A stored model id; anything blank falls back to the default. */
export function normalizeVideoModel(value: unknown): string {
    return typeof value === "string" && value.trim()
        ? value.trim()
        : VIDEO_MODEL;
}

/** Explicit request wins; otherwise the preference list, narrowed to the catalog. */
export function videoCandidates(
    requested: string | undefined,
    available: readonly string[],
): string[] {
    const asked = requested?.trim();
    if (asked) return [asked];
    const listed = new Set(available);
    const preferred = VIDEO_MODEL_PREFERENCE.filter((id) => listed.has(id));
    return preferred.length > 0 ? [...preferred] : [...VIDEO_MODEL_PREFERENCE];
}

export function normalizeImageModel(value: unknown): string {
    return typeof value === "string" &&
        (IMAGE_MODELS as readonly string[]).includes(value)
        ? value
        : DEFAULT_IMAGE_MODEL;
}

export type VideoMode = "t2v" | "i2v" | "r2v";

export type VideoSelection = {
    model: string;
    mode: VideoMode;
};

/**
 * Pick t2v/i2v/r2v from the supplied media. Reference images win over a first
 * frame because r2v is the more specific intent.
 */
export function resolveVideoSelection({
    hasImage = false,
    referenceCount = 0,
}: {
    hasImage?: boolean;
    referenceCount?: number;
}): VideoSelection {
    let mode: VideoMode = "t2v";
    if (referenceCount > 0) mode = "r2v";
    else if (hasImage) mode = "i2v";
    return { model: VIDEO_MODEL, mode };
}

/** Image sizes offered by the plan docs; `auto` lets the model choose. */
export const IMAGE_SIZES = [
    "auto",
    "1024*1024",
    "1328*1328",
    "1664*928",
    "928*1664",
] as const;

export const VIDEO_RESOLUTIONS = ["auto", "480P", "720P", "1080P"] as const;

export function normalizeImageSize(value: unknown): string {
    return typeof value === "string" &&
        (IMAGE_SIZES as readonly string[]).includes(value)
        ? value
        : "auto";
}

export function normalizeVideoResolution(value: unknown): string {
    return typeof value === "string" &&
        (VIDEO_RESOLUTIONS as readonly string[]).includes(value)
        ? value
        : "auto";
}
