"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { promptApi } from "@/services/promptApi";
import GeoGebraBoard from "@/components/GeoGebraBoard";
import { executeCommands, CommandExecutionResult, generateExecutionSummary } from "@/utils/geogebraCommandHelper";
import { compareShapeSimilarity, ComparisonResult } from "@/services/api";

// Define types
interface PromptVersionInfo {
    id: string;
    name: string;
    description?: string;
}

interface PromptListData {
    active?: string;
    versions: PromptVersionInfo[];
}

interface GeoCommand {
    command: string;
    label?: string;
    description?: string;
}

interface GenerateResult {
    summary?: string;
    commands: GeoCommand[];
    cacheId?: string;
    rawResponse?: string;
    viewport?: {
        xmin: number;
        xmax: number;
        ymin: number;
        ymax: number;
    };
}

export default function PlaygroundPage() {
    const [prompts, setPrompts] = useState<PromptListData>({ versions: [] });
    const [currentPrompt, setCurrentPrompt] = useState("");
    const [userPrompt, setUserPrompt] = useState(""); // User Prompt
    const [selectedVersion, setSelectedVersion] = useState("default");

    const [imageFile, setImageFile] = useState<File | null>(null);
    const [imagePreview, setImagePreview] = useState<string | null>(null);

    const [isLoading, setIsLoading] = useState(false);
    const [result, setResult] = useState<GenerateResult | null>(null);
    const [logs, setLogs] = useState<string[]>([]);
    const [commandLogs, setCommandLogs] = useState<CommandExecutionResult[]>([]);
    const [useCache, setUseCache] = useState(true);  // 默认启用缓存
    const [apiMode, setApiMode] = useState<'auto' | 'direct' | 'gateway'>('auto'); // API 模式

    // NEW: Comparison capabilities
    const [mode, setMode] = useState<'generate' | 'compare'>('generate');
    const [compareFile1, setCompareFile1] = useState<File | null>(null);
    const [compareFile2, setCompareFile2] = useState<File | null>(null);
    const [comparePreview1, setComparePreview1] = useState<string | null>(null);
    const [comparePreview2, setComparePreview2] = useState<string | null>(null);
    const [compareResult, setCompareResult] = useState<ComparisonResult | null>(null);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ggbApiRef = useRef<any>(null);
    const uploadAreaRef = useRef<HTMLDivElement>(null);

    const addLog = useCallback((msg: string, type: 'info' | 'success' | 'error' = 'info') => {
        const prefix = type === 'success' ? '✅' : type === 'error' ? '❌' : 'ℹ️';
        setLogs(prev => [`[${new Date().toLocaleTimeString()}] ${prefix} ${msg}`, ...prev]);
    }, []);

    const loadPrompts = useCallback(async () => {
        try {
            const data = await promptApi.listVersions();
            setPrompts(data);
            if (data.active) {
                setSelectedVersion(data.active);
                const activeContent = await promptApi.getPromptContent(data.active);
                setCurrentPrompt(activeContent.content);
                setUserPrompt(activeContent.user_content || "Analyze geometric image. Return JSON.");
            } else {
                const defaultContent = await promptApi.getPromptContent("default");
                setCurrentPrompt(defaultContent.content);
                setUserPrompt(defaultContent.user_content || "Analyze geometric image. Return JSON.");
            }
        } catch (e) {
            console.error("加载 Prompts 失败", e);
            addLog("加载 Prompts 失败: " + String(e), 'error');
        }
    }, [addLog]);

    useEffect(() => {
        loadPrompts();
    }, [loadPrompts]);

    // Execute commands when result changes and GeoGebra is ready
    useEffect(() => {
        if (result && ggbApiRef.current) {
            const api = ggbApiRef.current;
            addLog("开始执行 GeoGebra 命令...", 'info');

            // Reset the view
            api.reset();
            setCommandLogs([]);

            // Set viewport if provided
            if (result.viewport) {
                const { xmin, xmax, ymin, ymax } = result.viewport;
                api.setCoordSystem(xmin, xmax, ymin, ymax);
                addLog(`设置视窗: (${xmin}, ${ymin}) 到 (${xmax}, ${ymax})`, 'info');
            }

            // Execute commands with auto-correction
            const executionResults = executeCommands(result.commands, api);
            setCommandLogs(executionResults);

            // Generate summary
            const summary = generateExecutionSummary(executionResults);

            // Show cache ID info if available
            const cacheMsg = result.cacheId ? ` [CacheID: ${result.cacheId.substring(0, 6)}...]` : '';
            const correctedMsg = summary.corrected > 0 ? `, ${summary.corrected} 已自动修正` : '';
            addLog(
                `执行完成: ${summary.success} 成功, ${summary.failed} 失败${correctedMsg}${cacheMsg}`,
                summary.failed > 0 ? 'error' : 'success'
            );
        }
    }, [result, addLog]);

    // Handle paste event for images
    useEffect(() => {
        const handlePaste = (e: ClipboardEvent) => {
            const items = e.clipboardData?.items;
            if (!items) return;

            for (const item of items) {
                if (item.type.startsWith('image/')) {
                    const file = item.getAsFile();
                    if (file) {
                        setImageFile(file);
                        const reader = new FileReader();
                        reader.onload = (ev) => setImagePreview(ev.target?.result as string);
                        reader.readAsDataURL(file);
                        addLog("已从剪贴板粘贴图片", 'success');
                        e.preventDefault();
                        break;
                    }
                }
            }
        };

        document.addEventListener('paste', handlePaste);
        return () => document.removeEventListener('paste', handlePaste);
    }, [addLog]);

    const handleVersionChange = async (versionId: string) => {
        setSelectedVersion(versionId);
        try {
            const data = await promptApi.getPromptContent(versionId);
            setCurrentPrompt(data.content);
            setUserPrompt(data.user_content || "Analyze geometric image. Return JSON.");
            addLog(`已加载版本: ${versionId}`, 'success');
        } catch (e) {
            addLog(`加载版本失败: ${String(e)}`, 'error');
        }
    };

    const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            setImageFile(file);

            const reader = new FileReader();
            reader.onload = (ev) => setImagePreview(ev.target?.result as string);
            reader.readAsDataURL(file);
            addLog("已上传图片: " + file.name, 'success');
        }
    };

    const handleCompareUpload = (e: React.ChangeEvent<HTMLInputElement>, index: 1 | 2) => {
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            const reader = new FileReader();
            reader.onload = (ev) => {
                if (index === 1) {
                    setCompareFile1(file);
                    setComparePreview1(ev.target?.result as string);
                } else {
                    setCompareFile2(file);
                    setComparePreview2(ev.target?.result as string);
                }
            };
            reader.readAsDataURL(file);
        }
    };

    const handleCompare = async () => {
        if (!compareFile1 || !compareFile2) {
            alert("请上传两张图片进行比较");
            return;
        }

        setIsLoading(true);
        setCompareResult(null);
        addLog("开始比较图形相似度...", 'info');

        try {
            const data = await compareShapeSimilarity(compareFile1, compareFile2);
            setCompareResult(data);
            const status = data.is_similar ? "✅ 相似" : "❌ 不相似";
            addLog(`比较完成: ${status} (得分: ${data.score.toFixed(4)})`, data.is_similar ? 'success' : 'info');
        } catch (e: unknown) {
            const errorMsg = e instanceof Error ? e.message : String(e);
            addLog(`比较失败: ${errorMsg}`, 'error');
        } finally {
            setIsLoading(false);
        }
    };

    const handleRun = async () => {
        if (!imageFile) {
            alert("请先上传或粘贴一张图片");
            return;
        }

        setIsLoading(true);
        setResult(null);
        setCommandLogs([]);
        addLog("正在生成...", 'info');

        try {
            // 仅当禁用缓存时传入自定义 prompt
            const systemPromptOverride = useCache ? undefined : currentPrompt;
            const userPromptOverride = useCache ? undefined : (userPrompt || undefined);
            const effectiveApiMode = apiMode === 'auto' ? undefined : apiMode;
            const data = await promptApi.debugGenerate(imageFile, systemPromptOverride, userPromptOverride, effectiveApiMode);
            setResult(data);
            const cacheNote = useCache ? ' (可能使用缓存)' : ' (跳过缓存)';
            const modeNote = apiMode !== 'auto' ? ` [${apiMode}]` : '';
            addLog(`生成完成，共 ${data.commands?.length || 0} 条命令${cacheNote}${modeNote}`, 'success');
        } catch (e: unknown) {
            const error = e as { response?: { data?: { detail?: string } }; message?: string };
            addLog(`生成失败: ${error.response?.data?.detail || error.message || '未知错误'}`, 'error');
        } finally {
            setIsLoading(false);
        }
    };

    const handleClearCache = async (cacheId?: string) => {
        try {
            if (cacheId) {
                await promptApi.clearCacheEntry(cacheId);
                addLog(`已清除此条缓存 (${cacheId.substring(0, 8)}...)`, 'success');
                // 清除后，如果结果中有 cacheId，去掉它以免重复点击
                if (result && result.cacheId === cacheId) {
                    setResult({ ...result, cacheId: undefined });
                }
            } else {
                if (!confirm("确定要删除所有缓存吗？这将影响所有用户。")) return;
                const stats = await promptApi.clearAllCache();
                addLog(`已清空所有缓存 (共 ${stats.deleted_count || 0} 条)`, 'success');
            }
        } catch (e: unknown) {
            const error = e as { message?: string };
            addLog(`清除缓存失败: ${error.message || '未知错误'}`, 'error');
        }
    };

    const handleSave = async () => {
        // 如果是默认 Prompt，总是另存为
        if (selectedVersion === "default") {
            const name = prompt("请输入新版本名称:", "My Prompt v1");
            if (!name) return;
            try {
                await promptApi.createVersion({ name, content: currentPrompt, user_content: userPrompt });
                addLog(`版本 "${name}" 已创建`, 'success');
                loadPrompts();
            } catch (e: unknown) {
                const error = e as { message?: string };
                addLog(`创建失败: ${error.message || String(e)}`, 'error');
            }
            return;
        }

        // 询问用户是更新还是另存为
        // 简单的 confirm 对话框逻辑: OK = 更新, Cancel = 另存为
        // 为了更好的体验，最好是自定义 Modal，但这里先用原生 confirm/prompt 快速实现
        if (confirm(`是否更新当前版本 "${prompts.versions.find(v => v.id === selectedVersion)?.name}"?\n\n点击 [确定] 更新当前版本\n点击 [取消] 保存为新版本`)) {
            // Update
            try {
                await promptApi.updateVersion(selectedVersion, { content: currentPrompt, user_content: userPrompt });
                addLog(`版本已更新`, 'success');
            } catch (e: unknown) {
                const error = e as { message?: string };
                addLog(`更新失败: ${error.message || String(e)}`, 'error');
            }
        } else {
            // Save As
            const name = prompt("请输入新版本名称:", "My Prompt v1");
            if (!name) return;
            try {
                await promptApi.createVersion({ name, content: currentPrompt, user_content: userPrompt });
                addLog(`新版本 "${name}" 已保存`, 'success');
                loadPrompts();
            } catch (e: unknown) {
                const error = e as { message?: string };
                addLog(`保存失败: ${error.message || String(e)}`, 'error');
            }
        }
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const handleAppletReady = (api: any) => {
        ggbApiRef.current = api;
        addLog("GeoGebra 已就绪", 'success');
    };

    return (
        <div className="flex h-screen bg-gray-50 text-gray-900 font-sans">
            {/* Mode Switcher */}
            <div className="absolute top-4 right-4 z-10 flex bg-white rounded-lg shadow-sm border p-1">
                <button
                    className={`px-3 py-1 text-xs font-medium rounded ${mode === 'generate' ? 'bg-blue-100 text-blue-700' : 'text-gray-500 hover:bg-gray-50'}`}
                    onClick={() => setMode('generate')}
                >
                    生成测试
                </button>
                <button
                    className={`px-3 py-1 text-xs font-medium rounded ${mode === 'compare' ? 'bg-blue-100 text-blue-700' : 'text-gray-500 hover:bg-gray-50'}`}
                    onClick={() => setMode('compare')}
                >
                    图形比较
                </button>
            </div>

            {mode === 'generate' ? (
                /* generate UI */
                <>
                    {/* 左侧面板: 输入区 */}
                    <div className="w-1/2 p-4 flex flex-col gap-4 border-r border-gray-200">
                        <h1 className="text-xl font-bold flex items-center gap-2">
                            🧪 Prompt 测试台
                        </h1>

                        {/* 工具栏 */}
                        <div className="flex items-center gap-2 bg-white p-2 rounded shadow-sm border">
                            <select
                                value={selectedVersion}
                                onChange={(e) => handleVersionChange(e.target.value)}
                                className="border p-1 rounded text-sm bg-transparent"
                            >
                                {prompts.versions.map((v) => (
                                    <option key={v.id} value={v.id}>{v.name} ({v.id})</option>
                                ))}
                            </select>
                            <button onClick={handleSave} className="p-1 hover:bg-gray-100 rounded" title="保存为新版本">
                                💾
                            </button>

                            <button
                                onClick={() => setUseCache(!useCache)}
                                className={`px-2 py-1 rounded text-xs font-medium transition-colors ${useCache
                                    ? 'bg-green-100 text-green-700 hover:bg-green-200'
                                    : 'bg-orange-100 text-orange-700 hover:bg-orange-200'
                                    }`}
                                title={useCache ? "点击禁用缓存（使用自定义Prompt）" : "点击启用缓存（使用默认Prompt）"}
                            >
                                {useCache ? '📦 缓存开' : '🔄 缓存关'}
                            </button>

                            <button
                                onClick={() => handleClearCache()}
                                className="p-1 hover:bg-red-50 text-red-400 hover:text-red-600 rounded"
                                title="清空所有服务端缓存"
                            >
                                🗑️
                            </button>

                            {/* API Mode Selector */}
                            <select
                                value={apiMode}
                                onChange={(e) => setApiMode(e.target.value as 'auto' | 'direct' | 'gateway')}
                                className="border p-1 rounded text-xs bg-transparent text-gray-600"
                                title="AI API 模式"
                            >
                                <option value="auto">Auto</option>
                                <option value="direct">Direct (Google)</option>
                                <option value="gateway">Gateway (CF)</option>
                            </select>

                            <div className="flex-1" />
                            <button
                                onClick={handleRun}
                                disabled={isLoading || !imageFile}
                                className={`flex items-center gap-2 px-4 py-1.5 rounded text-white font-medium transition-colors
                      ${isLoading || !imageFile ? 'bg-gray-400 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700'}
                    `}
                            >
                                {isLoading ? '⏳' : '▶️'} 运行测试
                            </button>
                        </div>

                        {/* 图片上传区 */}
                        <div
                            ref={uploadAreaRef}
                            className="h-48 border-2 border-dashed border-gray-300 rounded-lg flex items-center justify-center relative overflow-hidden bg-gray-100 hover:border-blue-400 transition-colors"
                        >
                            {imagePreview ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={imagePreview} className="h-full w-full object-contain" alt="预览" />
                            ) : (
                                <div className="text-center text-gray-500">
                                    <p className="text-2xl mb-2">📤</p>
                                    <p className="text-sm">点击上传或 <strong>Ctrl+V</strong> 粘贴图片</p>
                                </div>
                            )}
                            <input
                                type="file"
                                accept="image/*"
                                onChange={handleImageUpload}
                                className="absolute inset-0 opacity-0 cursor-pointer"
                            />
                        </div>

                        {/* Prompt 编辑器 */}
                        <div className="flex-1 flex flex-col min-h-0 gap-2">
                            <div className="flex-[2] flex flex-col min-h-0">
                                <label className="text-sm font-semibold mb-1 text-gray-700">系统提示词 (System Prompt)</label>
                                <textarea
                                    value={currentPrompt}
                                    onChange={(e) => setCurrentPrompt(e.target.value)}
                                    className="flex-1 p-3 border rounded-lg font-mono text-xs bg-white resize-none focus:ring-2 focus:ring-blue-500 outline-none leading-relaxed"
                                    spellCheck={false}
                                />
                            </div>
                            <div className="flex-1 flex flex-col min-h-0">
                                <label className="text-sm font-semibold mb-1 text-gray-700">用户提示词 (User Prompt) <span className="text-gray-400 font-normal">- 可选</span></label>
                                <textarea
                                    value={userPrompt}
                                    onChange={(e) => setUserPrompt(e.target.value)}
                                    placeholder="Analyze geometric image. Return JSON."
                                    className="flex-1 p-3 border rounded-lg font-mono text-xs bg-white resize-none focus:ring-2 focus:ring-blue-500 outline-none leading-relaxed"
                                    spellCheck={false}
                                />
                            </div>
                        </div>
                    </div>

                    {/* 右侧面板: 输出区 */}
                    <div className="w-1/2 p-4 flex flex-col gap-4 bg-gray-100">

                        {/* GeoGebra 预览 */}
                        <div className="flex-1 bg-white rounded-lg shadow-sm border overflow-hidden relative">
                            <GeoGebraBoard
                                width={800}
                                height={500}
                                onAppletReady={handleAppletReady}
                            />
                        </div>

                        {/* 命令执行日志 */}
                        <div className="h-1/3 bg-white rounded-lg shadow-sm border flex flex-col text-xs font-mono overflow-hidden">
                            <div className="border-b px-3 py-2 bg-gray-50 font-semibold text-gray-600 flex justify-between shrink-0">
                                <div className="flex items-center gap-2">
                                    <span>执行日志</span>
                                    {result?.cacheId && (
                                        <button
                                            onClick={() => handleClearCache(result.cacheId)}
                                            className="text-[10px] px-1.5 py-0.5 border border-red-200 text-red-400 hover:bg-red-50 hover:text-red-600 rounded"
                                            title="清除此结果的缓存"
                                        >
                                            🗑️ 清除缓存
                                        </button>
                                    )}
                                </div>
                                {result && commandLogs.length > 0 && (
                                    <span className={commandLogs.some(l => !l.success) ? "text-orange-500" : "text-green-600"}>
                                        {commandLogs.filter(l => l.success).length}/{commandLogs.length} 成功
                                        {commandLogs.some(l => l.corrected) && (
                                            <span className="text-yellow-600 ml-2">
                                                🔧 {commandLogs.filter(l => l.corrected && l.success).length} 已修正
                                            </span>
                                        )}
                                    </span>
                                )}
                            </div>
                            <div className="flex-1 overflow-auto p-3 space-y-1">
                                {/* Command execution details */}
                                {commandLogs.length > 0 && (
                                    <div className="mb-3 pb-3 border-b">
                                        <p className="font-semibold text-gray-700 mb-2">命令执行详情:</p>
                                        {commandLogs.map((log, i) => (
                                            <div key={i} className={`py-1 px-2 rounded mb-1 ${log.success ? (log.corrected ? 'bg-yellow-50 text-yellow-700' : 'bg-green-50 text-green-700') : 'bg-red-50 text-red-700'}`}>
                                                <span className="mr-2">{log.success ? (log.corrected ? '🔧' : '✅') : '❌'}</span>
                                                <code className="text-xs">{log.originalCommand}</code>
                                                {log.corrected && log.success && (
                                                    <span className="ml-2 text-yellow-600">→ {log.executedCommand}</span>
                                                )}
                                                {log.correctionNote && (
                                                    <span className="ml-2 text-gray-500 text-xs">({log.correctionNote})</span>
                                                )}
                                                {log.error && <span className="ml-2 text-red-500">({log.error})</span>}
                                            </div>
                                        ))}
                                    </div>
                                )}
                                {/* General logs */}
                                {logs.map((log, i) => (
                                    <div key={i} className="whitespace-pre-wrap break-all text-gray-600">{log}</div>
                                ))}
                                {/* JSON output */}
                                {result && (
                                    <details className="mt-4 pt-4 border-t">
                                        <summary className="cursor-pointer text-blue-600 font-semibold">查看完整 JSON 输出</summary>
                                        <pre className="text-blue-600 mt-2 text-xs overflow-auto">{JSON.stringify(result, null, 2)}</pre>
                                    </details>
                                )}
                                {/* Raw AI Response */}
                                {result?.rawResponse && (
                                    <details className="mt-4 pt-4 border-t">
                                        <summary className="cursor-pointer text-purple-600 font-semibold">📝 查看 AI 原始响应 ({result.rawResponse.length} chars)</summary>
                                        <pre className="text-purple-600 mt-2 text-xs overflow-auto whitespace-pre-wrap break-all bg-purple-50 p-2 rounded">{result.rawResponse}</pre>
                                    </details>
                                )}
                            </div>
                        </div>
                    </div>
                </>
            ) : (
                /* compare UI */
                <div className="w-full h-full flex flex-col p-8 gap-8 items-center bg-gray-50">
                    <h1 className="text-2xl font-bold flex items-center gap-2">
                        ⚖️ 图形相似度比较
                    </h1>

                    <div className="flex gap-8 w-full max-w-4xl justify-center items-start">
                        {/* Image 1 */}
                        <div className="flex-1 flex flex-col gap-2">
                            <div className="h-64 border-2 border-dashed border-gray-300 rounded-lg flex items-center justify-center relative overflow-hidden bg-white hover:border-blue-400 transition-colors shadow-sm">
                                {comparePreview1 ? (
                                    <img src={comparePreview1} className="h-full w-full object-contain" alt="图1" />
                                ) : (
                                    <div className="text-center text-gray-400">
                                        <div className="text-4xl mb-2">+</div>
                                        图片 1
                                    </div>
                                )}
                                <input type="file" onChange={(e) => handleCompareUpload(e, 1)} className="absolute inset-0 opacity-0 cursor-pointer" />
                            </div>
                        </div>

                        {/* Controls */}
                        <div className="flex flex-col gap-4 items-center justify-center pt-20">
                            <button
                                onClick={handleCompare}
                                disabled={isLoading || !compareFile1 || !compareFile2}
                                className={`px-6 py-2 rounded-full font-bold text-white shadow-md transition-all transform hover:scale-105
                                    ${isLoading || !compareFile1 || !compareFile2 ? 'bg-gray-400 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700'}
                                `}
                            >
                                {isLoading ? '计算中...' : '开始比较'}
                            </button>

                            {compareResult && (() => {
                                // 将 Hu-Moments 距离转换为相似度百分比 (使用指数衰减)
                                // score=0 → 100%, score=0.1 → ~90%, score=1 → ~37%
                                const similarity = Math.round(Math.exp(-compareResult.score * 5) * 100);

                                // 根据相似度获取描述文字
                                const getDescription = (sim: number) => {
                                    if (sim >= 99) return '完全一致';
                                    if (sim >= 95) return '极为相似';
                                    if (sim >= 85) return '高度相似';
                                    if (sim >= 70) return '较为相似';
                                    if (sim >= 50) return '部分相似';
                                    if (sim >= 30) return '差异明显';
                                    return '完全不同';
                                };

                                const description = getDescription(similarity);
                                const isGood = similarity >= 70;

                                return (
                                    <div className={`flex flex-col items-center p-4 rounded-xl shadow border animate-fade-in ${isGood ? 'bg-green-50 border-green-200' : 'bg-orange-50 border-orange-200'}`}>
                                        <div className={`text-4xl font-bold ${isGood ? 'text-green-600' : 'text-orange-600'}`}>
                                            {similarity}%
                                        </div>
                                        <div className={`text-lg font-semibold ${isGood ? 'text-green-500' : 'text-orange-500'}`}>
                                            {description}
                                        </div>
                                        <div className="text-xs text-gray-400 mt-2">
                                            原始得分: {compareResult.score.toFixed(5)}
                                        </div>
                                    </div>
                                );
                            })()}
                        </div>

                        {/* Image 2 */}
                        <div className="flex-1 flex flex-col gap-2">
                            <div className="h-64 border-2 border-dashed border-gray-300 rounded-lg flex items-center justify-center relative overflow-hidden bg-white hover:border-blue-400 transition-colors shadow-sm">
                                {comparePreview2 ? (
                                    <img src={comparePreview2} className="h-full w-full object-contain" alt="图2" />
                                ) : (
                                    <div className="text-center text-gray-400">
                                        <div className="text-4xl mb-2">+</div>
                                        图片 2
                                    </div>
                                )}
                                <input type="file" onChange={(e) => handleCompareUpload(e, 2)} className="absolute inset-0 opacity-0 cursor-pointer" />
                            </div>
                        </div>
                    </div>

                    <div className="w-full max-w-4xl bg-white p-4 rounded-lg shadow border mt-4">
                        <h3 className="font-bold text-gray-700 mb-2 text-sm">操作日志</h3>
                        <div className="h-32 overflow-auto text-xs font-mono text-gray-600 bg-gray-50 p-2 rounded">
                            {logs.map((log, i) => (
                                <div key={i}>{log}</div>
                            ))}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
