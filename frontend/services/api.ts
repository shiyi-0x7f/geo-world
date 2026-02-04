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
    | { type: 'done'; summary: string };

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
}

export interface CreateTaskResponse {
    taskId: string;
    status: TaskStatus;
    createdAt: string;
}

/**
 * 创建分析任务
 */
export async function createTask(file: File, locale: string = "en"): Promise<CreateTaskResponse> {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("locale", locale);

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
    onProgress?: (progress: number) => void
): Promise<void> {
    try {
        // 1. 创建任务
        onEvent({ type: 'status', message: 'Creating analysis task...' });
        onProgress?.(0);
        const { taskId } = await createTask(file, locale);

        // 2. 轮询任务状态 - 只更新进度条，不写日志
        const result = await pollTaskUntilDone(taskId, (task) => {
            onProgress?.(task.progress);
        });

        // 3. 任务完成后处理结果 - 不再发送额外请求
        if (result.status === 'completed' && result.result) {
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
// SSE 流式 API (旧, 向后兼容)
// ============================================

/**
 * [Legacy] 使用 SSE 流式分析图片
 * 保留用于向后兼容
 */
export async function uploadAndAnalyzeImage(
    file: File,
    onEvent: EventHandler,
    locale: string = "en"
): Promise<void> {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("locale", locale);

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
                            case 'done':
                                onEvent({ type: 'done', summary: data.summary });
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
