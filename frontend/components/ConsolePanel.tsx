"use client";

import { useEffect, useRef } from "react";

interface LogEntry {
    type: 'status' | 'thought' | 'command' | 'error' | 'success';
    content: string;
    timestamp: string;
}

interface ConsolePanelProps {
    logs: LogEntry[];
    isAnalyzing: boolean;
}

export default function ConsolePanel({ logs, isAnalyzing }: ConsolePanelProps) {
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [logs]);

    return (
        <div className="bg-slate-900 rounded-xl overflow-hidden shadow-lg flex flex-col h-[500px]">
            <div className="bg-slate-800 px-4 py-3 flex justify-between items-center border-b border-slate-700">
                <h3 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
                    AI Analysis Log
                </h3>
                {isAnalyzing && (
                    <span className="text-xs text-blue-400 animate-pulse">Processing...</span>
                )}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 font-mono text-sm" ref={scrollRef}>
                {logs.length === 0 && (
                    <p className="text-slate-500 italic text-center mt-10">Waiting for input...</p>
                )}

                {logs.map((log, i) => (
                    <div key={i} className="flex gap-2 items-start animate-fade-in">
                        <span className="text-slate-500 text-xs mt-0.5 shrink-0 select-none">[{log.timestamp}]</span>
                        <div className="break-all">
                            {log.type === 'status' && <span className="text-blue-400">ℹ️ {log.content}</span>}
                            {log.type === 'thought' && <span className="text-slate-300">🤔 {log.content}</span>}
                            {log.type === 'command' && (
                                <span className="text-green-400">
                                    ⚡ <span className="font-bold">{log.content}</span>
                                </span>
                            )}
                            {log.type === 'error' && <span className="text-red-400 font-bold">❌ {log.content}</span>}
                            {log.type === 'success' && <span className="text-green-500 font-bold">✅ {log.content}</span>}
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}
