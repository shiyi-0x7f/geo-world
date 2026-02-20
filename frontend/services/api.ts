/**
 * API 客户端 - 支持 SSE 流式和任务队列两种模式
 */

// ============================================
// 通用类型定义
// ============================================
export interface GGBCommand {
    command: string;      // The actual script, e.g., "A = (0, 0)"
    label?: string;       // "A"
    description?: string; // "Top vertex of the triangle"
}

export interface Viewport {
    xmin: number;
    xmax: number;
    ymin: number;
    ymax: number;
}

export type SSEEvent =
    | { type: 'status'; message: string }
    | { type: 'thought'; content: string }
    | { type: 'command'; data: GGBCommand }
    | { type: 'viewport'; data: Viewport }
    | { type: 'error'; message: string }
    | { type: 'done'; summary: string }
    | { type: 'cache_hit'; cacheId: string };

type EventHandler = (event: SSEEvent) => void;


// ============================================
// 任务队列 API (新)
// ============================================
export type TaskStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';

export interface TaskResult {
    summary: string;
    thoughts: string[];
    commands: GGBCommand[];
    viewport?: Viewport;
}

export interface TaskResponse {
    taskId: string;
    status: TaskStatus;
    progress: number;
    result?: TaskResult;
    error?: string;
    createdAt: string;
    updatedAt: string;
    cacheHit?: boolean;
    cacheId?: string;
}

export interface CreateTaskResponse {
    taskId: string;
    status: TaskStatus;
    createdAt: string;
}

/**
 * 创建分析任务
 */
export async function createTask(file: File, locale: string = "en", subject: string = "geometry"): Promise<CreateTaskResponse> {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("locale", locale);
    formData.append("subject", subject);

    const response = await fetch("/api/v1/tasks", {
        method: "POST",
        body: formData,
    });

    if (!response.ok) {
        throw new Error(`Failed to create task: ${response.status} ${response.statusText}`);
    }

    return response.json();
}

/**
 * 查询任务状态
 */
export async function getTaskStatus(taskId: string): Promise<TaskResponse> {
    const response = await fetch(`/api/v1/tasks/${taskId}`);

    if (!response.ok) {
        if (response.status === 404) {
            throw new Error(`Task not found: ${taskId}`);
        }
        throw new Error(`Failed to get task status: ${response.status}`);
    }

    return response.json();
}

/**
 * 删除/取消任务
 */
export async function deleteTask(taskId: string): Promise<void> {
    const response = await fetch(`/api/v1/tasks/${taskId}`, {
        method: "DELETE",
    });

    if (!response.ok && response.status !== 404) {
        throw new Error(`Failed to delete task: ${response.status}`);
    }
}

/**
 * 轮询任务直到完成
 */
export async function pollTaskUntilDone(
    taskId: string,
    onProgress: (task: TaskResponse) => void,
    intervalMs: number = 1000,
    maxWaitMs: number = 180000 // 3 minutes timeout
): Promise<TaskResponse> {
    const startTime = Date.now();

    while (true) {
        const task = await getTaskStatus(taskId);
        onProgress(task);

        // 终端状态
        if (task.status === 'completed' || task.status === 'failed' || task.status === 'cancelled') {
            return task;
        }

        // 超时检查
        if (Date.now() - startTime > maxWaitMs) {
            throw new Error('Task polling timeout');
        }

        // 等待下一次轮询
        await new Promise(r => setTimeout(r, intervalMs));
    }
}

/**
 * 使用任务队列模式分析图片
 * @param onProgress 进度回调 (0-100)，独立于日志事件
 */
export async function analyzeImageWithTask(
    file: File,
    onEvent: EventHandler,
    locale: string = "en",
    onProgress?: (progress: number) => void,
    subject: string = "geometry"
): Promise<void> {
    try {
        // 1. 创建任务
        onEvent({ type: 'status', message: 'Creating analysis task...' });
        onProgress?.(0);
        const { taskId } = await createTask(file, locale, subject);

        // 2. 轮询任务状态 - 只更新进度条，不写日志
        const result = await pollTaskUntilDone(taskId, (task) => {
            onProgress?.(task.progress);
        });

        // 3. 任务完成后处理结果 - 不再发送额外请求
        if (result.status === 'completed' && result.result) {
            // 发送缓存命中事件（如果有）
            if (result.cacheHit && result.cacheId) {
                onEvent({ type: 'cache_hit', cacheId: result.cacheId });
            }

            for (const thought of result.result.thoughts) {
                onEvent({ type: 'thought', content: thought });
            }

            // Send viewport event first (if available) before commands
            if (result.result.viewport) {
                onEvent({ type: 'viewport', data: result.result.viewport });
            }

            for (const cmd of result.result.commands) {
                onEvent({ type: 'command', data: cmd });
            }

            onEvent({ type: 'done', summary: result.result.summary });
        } else if (result.status === 'failed') {
            onEvent({ type: 'error', message: result.error || 'Task failed' });
        } else if (result.status === 'cancelled') {
            onEvent({ type: 'error', message: 'Task was cancelled' });
        }

    } catch (error) {
        onEvent({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    }
}


// ============================================
// SSE 流式 API
// ============================================

export interface AnalyzeOptions {
    /** 语言设置 */
    locale?: string;
    /** [仅开发模式] 自定义 system prompt */
    promptOverride?: string;
}

/**
 * 使用 SSE 流式分析图片
 * @param file 图片文件
 * @param onEvent 事件回调
 * @param options 可选配置 (locale, promptOverride)
 */
export async function uploadAndAnalyzeImage(
    file: File,
    onEvent: EventHandler,
    options: AnalyzeOptions = {}
): Promise<void> {
    const { locale = "en", promptOverride } = options;

    const formData = new FormData();
    formData.append("file", file);
    formData.append("locale", locale);

    // 仅在开发模式下生效，后端会验证
    if (promptOverride) {
        formData.append("prompt_override", promptOverride);
    }

    try {
        const response = await fetch("/api/v1/analyze", {
            method: "POST",
            body: formData,
        });

        if (!response.ok) {
            throw new Error(`Server error: ${response.status} ${response.statusText}`);
        }

        if (!response.body) {
            throw new Error("No response body received from server");
        }

        // Read the stream
        const reader = response.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let buffer = "";

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const chunk = decoder.decode(value, { stream: true });
            buffer += chunk;

            // Process lines from buffer
            const lines = buffer.split("\n\n");
            buffer = lines.pop() || "";

            for (const line of lines) {
                if (!line.trim()) continue;

                const match = line.match(/event: (.*)\ndata: ([\s\S]*)/);
                if (match) {
                    const type = match[1].trim();
                    const dataStr = match[2].trim();

                    try {
                        const data = JSON.parse(dataStr);

                        switch (type) {
                            case 'status':
                                onEvent({ type: 'status', message: data.message });
                                break;
                            case 'thought':
                                onEvent({ type: 'thought', content: data.content });
                                break;
                            case 'command':
                                onEvent({ type: 'command', data: data });
                                break;
                            case 'viewport':
                                onEvent({ type: 'viewport', data: data });
                                break;
                            case 'cache_hit':
                                onEvent({ type: 'cache_hit', cacheId: data.cacheId });
                                break;
                            case 'done':
                                onEvent({ type: 'done', summary: data.summary || `Generated ${data.count} commands` });
                                break;
                            case 'error':
                                onEvent({ type: 'error', message: data.message });
                                break;
                            default:
                                console.warn("Unknown event type:", type, data);
                        }
                    } catch (e) {
                        console.error("Failed to parse SSE data JSON:", e, dataStr);
                    }
                }
            }
        }

    } catch (error) {
        onEvent({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    }
}

// ============================================
// Image Comparison API
// ============================================

export interface ComparisonResult {
    score: number;
    is_similar: boolean;
    threshold_used: number;
}

/**
 * 压缩图片到指定大小以下
 * @param file 原始文件
 * @param maxSizeBytes 最大文件大小（字节），默认 2MB
 * @param maxDimension 最大边长，默认 1920px
 * @returns 压缩后的 File 对象
 */
async function compressImage(
    file: File,
    maxSizeBytes: number = 2 * 1024 * 1024,
    maxDimension: number = 1920
): Promise<File> {
    // 如果文件已经足够小，直接返回
    if (file.size <= maxSizeBytes) {
        console.log(`[Compress] File already small enough: ${(file.size / 1024).toFixed(1)}KB`);
        return file;
    }

    console.log(`[Compress] Compressing image: ${file.name} (${(file.size / 1024 / 1024).toFixed(2)}MB)`);

    return new Promise((resolve, reject) => {
        const img = new Image();
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');

        img.onload = () => {
            // 计算缩放后的尺寸
            let { width, height } = img;

            if (width > maxDimension || height > maxDimension) {
                const ratio = Math.min(maxDimension / width, maxDimension / height);
                width = Math.round(width * ratio);
                height = Math.round(height * ratio);
            }

            canvas.width = width;
            canvas.height = height;

            if (!ctx) {
                reject(new Error('Failed to get canvas context'));
                return;
            }

            // 绘制图片
            ctx.drawImage(img, 0, 0, width, height);

            // 尝试不同质量级别进行压缩
            const tryCompress = (quality: number): void => {
                canvas.toBlob(
                    (blob) => {
                        if (!blob) {
                            reject(new Error('Failed to compress image'));
                            return;
                        }

                        console.log(`[Compress] Quality ${(quality * 100).toFixed(0)}%: ${(blob.size / 1024).toFixed(1)}KB`);

                        if (blob.size <= maxSizeBytes || quality <= 0.1) {
                            // 压缩完成或已达最低质量
                            const compressedFile = new File(
                                [blob],
                                file.name.replace(/\.[^/.]+$/, '.jpg'),
                                { type: 'image/jpeg' }
                            );
                            console.log(`[Compress] Final size: ${(compressedFile.size / 1024).toFixed(1)}KB`);
                            resolve(compressedFile);
                        } else {
                            // 继续降低质量
                            tryCompress(quality - 0.1);
                        }
                    },
                    'image/jpeg',
                    quality
                );
            };

            tryCompress(0.8);
        };

        img.onerror = () => reject(new Error('Failed to load image'));
        img.src = URL.createObjectURL(file);
    });
}

export async function compareShapeSimilarity(file1: File, file2: File): Promise<ComparisonResult> {
    // 压缩图片以避免超出上传限制
    const [compressedFile1, compressedFile2] = await Promise.all([
        compressImage(file1),
        compressImage(file2)
    ]);

    const formData = new FormData();
    formData.append("file1", compressedFile1);
    formData.append("file2", compressedFile2);

    const response = await fetch("/api/compare/shapes", {
        method: "POST",
        body: formData,
    });

    if (!response.ok) {
        throw new Error(`Comparison failed: ${response.status} ${response.statusText}`);
    }

    return response.json();
}
