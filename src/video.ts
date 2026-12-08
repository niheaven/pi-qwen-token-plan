// The video tool's body, kept out of the registration so the tool entry stays a
// declaration plus a call.

import type { QwenSettings } from "./config.ts";
import {
    generateVideoWithFallback,
    imageFromFile,
    saveMedia,
    type VideoRequest,
} from "./media.ts";
import {
    resolveVideoSelection,
    VIDEO_DURATION,
    VIDEO_TASK_TYPES,
    type VideoTaskType,
    videoCandidates,
} from "./media-models.ts";

export type VideoToolHost = {
    getSettings(): QwenSettings;
    activeKey(): string | undefined;
    mediaRoot(): string;
    videoModels(): string[];
};

export type VideoToolParams = {
    prompt: string;
    model?: string;
    image?: string;
    lastFrame?: string;
    references?: string[];
    referenceVideos?: string[];
    referenceAudios?: string[];
    taskType?: string;
    audio?: boolean;
    returnLastFrame?: boolean;
    outputFormat?: string;
    duration?: number;
    resolution?: string;
    ratio?: string;
    seed?: number;
    watermark?: boolean;
};

export type VideoToolResult =
    | { error: string }
    | {
          path: string;
          lastFramePath?: string;
          url: string;
          taskId: string;
          model: string;
          mode: string;
          references: number;
      };

const MAX_REFERENCES = { images: 50, videos: 10, audios: 10 } as const;

/** `auto` is the default; anything else must name a documented task type. */
function readTaskType(value: string | undefined): VideoTaskType | undefined {
    const asked = value?.trim() || "auto";
    return (VIDEO_TASK_TYPES as readonly string[]).includes(asked)
        ? (asked as VideoTaskType)
        : undefined;
}

/** `undefined` means "not asked", `null` means "out of range". */
function readDuration(value: number | undefined): number | undefined | null {
    if (value === undefined) return undefined;
    if (value === -1) return -1;
    return value >= VIDEO_DURATION.min && value <= VIDEO_DURATION.max
        ? value
        : null;
}

function readResolution(
    asked: string | undefined,
    settings: QwenSettings,
): string | undefined {
    if (asked && asked !== "auto") return asked;
    if (settings.videoResolution === "auto") return undefined;
    return settings.videoResolution;
}

/** Reference media decides the mode; edit and extend constrain the framing. */
function readFraming(
    taskType: VideoTaskType,
    params: VideoToolParams,
    hasVideos: boolean,
): { ratio: string | undefined } | { error: string } {
    if (taskType === "edit" && !hasVideos)
        return { error: "taskType edit needs at least one reference video." };
    if (
        taskType === "extend" &&
        (!hasVideos ||
            (params.references ?? []).length > 0 ||
            (params.referenceAudios ?? []).length > 0)
    )
        return { error: "taskType extend takes reference videos only." };
    // The endpoint requires adaptive framing for both edit and extend.
    const forced = taskType === "edit" || taskType === "extend";
    return { ratio: forced ? "adaptive" : params.ratio };
}

function readOutputFormat(
    value: string | undefined,
): VideoRequest["outputFormat"] {
    return value === "mov" || value === "mp4" ? value : undefined;
}

/** The model list, the requested id and the fallback candidates. */
function readTarget(
    host: VideoToolHost,
    asked: string | undefined,
): { videoIds: string[]; candidates: string[] } | { error: string } {
    const videoIds = host.videoModels();
    if (asked && videoIds.length > 0 && !videoIds.includes(asked))
        return {
            error: `${asked} is not a video model here; the catalog has ${videoIds.join(", ")}.`,
        };
    return { videoIds, candidates: videoCandidates(asked, videoIds) };
}

/** Reference media counts, rejected before any file is read. */
function readCounts(params: VideoToolParams): { error: string } | undefined {
    const counts = [
        [params.references?.length ?? 0, MAX_REFERENCES.images, "images"],
        [params.referenceVideos?.length ?? 0, MAX_REFERENCES.videos, "videos"],
        [params.referenceAudios?.length ?? 0, MAX_REFERENCES.audios, "audios"],
    ] as const;
    for (const [count, limit, name] of counts) {
        if (count > limit)
            return {
                error: `At most ${limit} reference ${name} are supported.`,
            };
    }
    return undefined;
}

export async function runVideoTool(
    host: VideoToolHost,
    params: VideoToolParams,
    signal: AbortSignal | undefined,
    onUpdate?: (update: { content: { type: "text"; text: string }[] }) => void,
): Promise<VideoToolResult> {
    if (!host.getSettings().videoGeneration)
        return { error: "Video generation is disabled in /qwen-settings." };
    const apiKey = host.activeKey();
    if (!apiKey)
        return { error: "No Qwen credential. Run /login qwen-token-plan." };

    const counts = readCounts(params);
    if (counts) return counts;
    const references = (params.references ?? []).map(
        (path) => imageFromFile(path).block,
    );
    const referenceVideos = params.referenceVideos ?? [];
    const referenceAudios = params.referenceAudios ?? [];

    const asked = params.model?.trim() || host.getSettings().videoModel;
    const target = readTarget(host, asked);
    if ("error" in target) return target;
    const { videoIds, candidates } = target;

    const taskType = readTaskType(params.taskType);
    if (!taskType)
        return {
            error: `taskType must be one of ${VIDEO_TASK_TYPES.join(", ")}.`,
        };
    const duration = readDuration(params.duration);
    if (duration === null)
        return {
            error: `happywan takes ${VIDEO_DURATION.min}-${VIDEO_DURATION.max} second clips, or -1.`,
        };
    const framing = readFraming(taskType, params, referenceVideos.length > 0);
    if ("error" in framing) return framing;

    const selection = resolveVideoSelection({
        hasImage: Boolean(params.image),
        referenceCount:
            references.length + referenceVideos.length + referenceAudios.length,
    });
    onUpdate?.({
        content: [
            {
                type: "text",
                text: `Submitting ${candidates[0]} (${selection.mode})…`,
            },
        ],
    });

    const settings = host.getSettings();
    const request: Omit<VideoRequest, "model"> = {
        root: host.mediaRoot(),
        apiKey,
        prompt: params.prompt,
        mode: selection.mode,
        taskType,
        duration: taskType === "edit" ? -1 : duration,
        seed: params.seed,
        watermark: params.watermark,
        signal,
    };
    if (params.image) request.image = imageFromFile(params.image).block;
    if (params.lastFrame)
        request.lastFrame = imageFromFile(params.lastFrame).block;
    if (references.length > 0) request.references = references;
    if (referenceVideos.length > 0) request.referenceVideos = referenceVideos;
    if (referenceAudios.length > 0) request.referenceAudios = referenceAudios;
    if (params.audio !== undefined) request.audio = params.audio;
    if (params.returnLastFrame) request.returnLastFrame = true;
    const outputFormat = readOutputFormat(params.outputFormat);
    if (outputFormat) request.outputFormat = outputFormat;
    const resolution = readResolution(params.resolution, settings);
    if (resolution) request.resolution = resolution;
    if (framing.ratio) request.ratio = framing.ratio;

    let submitted: Awaited<ReturnType<typeof generateVideoWithFallback>>;
    try {
        submitted = await generateVideoWithFallback(request, candidates);
    } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        const available = videoIds.length > 0 ? videoIds : candidates;
        return {
            error: `No video model accepted the request: ${reason}. Available: ${available.join(", ")}.`,
        };
    }

    const result: VideoToolResult = {
        path: saveMedia(
            submitted.video.data,
            submitted.video.mimeType,
            "video",
        ),
        url: submitted.video.url,
        taskId: submitted.video.taskId,
        model: submitted.model,
        mode: selection.mode,
        references: references.length,
    };
    if (submitted.video.lastFrame)
        result.lastFramePath = saveMedia(
            submitted.video.lastFrame.data,
            "image/jpeg",
            "frame",
        );
    return result;
}
