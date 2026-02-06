
import axios from 'axios';

const API_BASE_URL = 'http://localhost:8000'; // Adjust as needed

// 调试分析结果类型
export interface DebugGenerateResult {
    summary: string;
    thoughts: string[];
    commands: Array<{
        command: string;
        label?: string;
        description?: string;
    }>;
    cacheId?: string;
    rawResponse?: string;
}

export const promptApi = {
    listVersions: async () => {
        const response = await axios.get(`${API_BASE_URL}/api/debug/prompts`);
        return response.data;
    },

    getPromptContent: async (versionId: string) => {
        const response = await axios.get(`${API_BASE_URL}/api/debug/prompts/${versionId}`);
        return response.data;
    },

    createVersion: async (data: { name: string; content: string; user_content?: string; description?: string }) => {
        const response = await axios.post(`${API_BASE_URL}/api/debug/prompts`, data);
        return response.data;
    },

    updateVersion: async (versionId: string, data: { content: string; name?: string; user_content?: string }) => {
        const response = await axios.put(`${API_BASE_URL}/api/debug/prompts/${versionId}`, data);
        return response.data;
    },

    setActiveVersion: async (versionId: string) => {
        const response = await axios.post(`${API_BASE_URL}/api/debug/prompts/active`, { version_id: versionId });
        return response.data;
    },

    /**
     * Delete a specific cache entry
     */
    clearCacheEntry: async (cacheId: string) => {
        const response = await axios.delete(`${API_BASE_URL}/v1/cache/${cacheId}`);
        return response.data;
    },

    /**
     * Clear all cache entries
     */
    clearAllCache: async () => {
        const response = await axios.delete(`${API_BASE_URL}/v1/cache`);
        return response.data;
    },

    /**
     * 使用自定义 prompt 分析图片（通过统一的 /v1/analyze 接口）
     * 使用 SSE 流式返回并收集结果
     * @param imageFile 图片文件
     * @param systemPrompt 自定义 system prompt
     * @param userPrompt 自定义 user prompt
     * @param apiMode API 模式 (direct/gateway)
     */
    debugGenerate: async (imageFile: File, systemPrompt?: string, userPrompt?: string, apiMode?: string): Promise<DebugGenerateResult> => {
        const formData = new FormData();
        formData.append('file', imageFile);
        formData.append('locale', 'en');
        if (systemPrompt) {
            formData.append('prompt_override', systemPrompt);
        }
        if (userPrompt) {
            formData.append('user_prompt', userPrompt);
        }
        if (apiMode) {
            formData.append('api_mode', apiMode);
        }

        const response = await fetch(`${API_BASE_URL}/v1/analyze`, {
            method: 'POST',
            body: formData,
        });

        if (!response.ok) {
            throw new Error(`Server error: ${response.status} ${response.statusText}`);
        }

        if (!response.body) {
            throw new Error('No response body received from server');
        }

        // 收集 SSE 事件结果
        const result: DebugGenerateResult = {
            summary: '',
            thoughts: [],
            commands: [],
            cacheId: undefined,
            rawResponse: undefined
        };

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const chunk = decoder.decode(value, { stream: true });
            buffer += chunk;

            const lines = buffer.split('\n\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
                if (!line.trim()) continue;

                const match = line.match(/event: (.*)\ndata: ([\s\S]*)/);
                if (match) {
                    const type = match[1].trim();
                    const dataStr = match[2].trim();

                    try {
                        const data = JSON.parse(dataStr);

                        switch (type) {
                            case 'thought':
                                result.thoughts.push(data.content);
                                break;
                            case 'command':
                                result.commands.push({
                                    command: data.command,
                                    label: data.label,
                                    description: data.description
                                });
                                break;
                            case 'done':
                                result.summary = data.summary || `Generated ${data.count} commands`;
                                if (data.cacheId) {
                                    result.cacheId = data.cacheId;
                                }
                                break;
                            case 'cache_hit':
                                result.cacheId = data.cacheId;
                                console.log('[Playground] Cache Hit:', data.cacheId);
                                break;
                            case 'error':
                                throw new Error(data.message);
                            case 'debug_raw':
                                result.rawResponse = data.content;
                                console.log('[Playground] Received raw response, length:', data.content?.length);
                                break;
                        }
                    } catch (e) {
                        // 如果是显式抛出的 API 错误，直接向上抛出中断流读取
                        if (e instanceof Error && (e.message.startsWith('Server error') || type === 'error')) {
                            throw e;
                        }
                        console.error('Failed to parse SSE data:', e, dataStr);
                    }
                }
            }
        }

        return result;
    }
};

