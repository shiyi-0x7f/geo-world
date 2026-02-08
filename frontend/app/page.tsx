"use client";

import ImageInput from "@/components/ImageInput";
import dynamic from "next/dynamic";
import { useState, useEffect, useCallback, useRef } from "react";
import { analyzeImageWithTask, SSEEvent } from "@/services/api";
import { useI18n, LanguageSwitcher } from "@/components/I18nProvider";
import ProblemSidebar, { Problem } from "@/components/ProblemSidebar";
import ProblemEditModal from "@/components/ProblemEditModal";
import { storage } from "@/services/storage";
import HelpModal from "@/components/HelpModal";

declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ggbApplet: any;
  }
}

// Dynamically import GeoGebraBoard
const GeoGebraBoard = dynamic(() => import("@/components/GeoGebraBoard"), {
  ssr: false,
  loading: () => <p className="text-center p-10 text-gray-400">Loading...</p>,
});

interface LogEntry {
  type: 'status' | 'thought' | 'command' | 'error' | 'success' | 'cache';
  content: string;
  timestamp: string;
}

// Extended Problem interface to include logs, GGB state, description, and image data
interface ExtendedProblem extends Problem {
  logs: LogEntry[];
  ggbXML?: string;       // Stores GeoGebra canvas state
  description?: string;  // User-editable problem statement
  imageData?: string;    // Base64 image data
}

export default function Home() {
  const { t, locale } = useI18n();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState(0);

  // Problem Management State
  const [problems, setProblems] = useState<ExtendedProblem[]>([]);
  const [currentProblemId, setCurrentProblemId] = useState<string | null>(null);
  const isInitialized = useRef(false);

  // Edit Modal State
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingProblemId, setEditingProblemId] = useState<string | null>(null);

  // Announcement State
  const [showAnnouncement, setShowAnnouncement] = useState(false);
  const [dontShowAgain, setDontShowAgain] = useState(false);

  // Help Modal State
  const [helpModalOpen, setHelpModalOpen] = useState(false);

  useEffect(() => {
    // Check localStorage only on client side
    const today = new Date().toDateString();
    const closedDate = localStorage.getItem('announcement_closed_date');
    if (closedDate !== today) {
      setShowAnnouncement(true);
    }
  }, []);

  const handleCloseAnnouncement = () => {
    if (dontShowAgain) {
      const today = new Date().toDateString();
      localStorage.setItem('announcement_closed_date', today);
    }
    setShowAnnouncement(false);
  };

  // Derive logs from current problem
  const currentProblem = problems.find(p => p.id === currentProblemId);
  const logs = currentProblem?.logs ?? [];
  const currentImagePreview = currentProblem?.imageData || null;

  // Set logs by updating the current problem
  const setLogs = useCallback((updater: LogEntry[] | ((prev: LogEntry[]) => LogEntry[])) => {
    setProblems(prev => prev.map(p => {
      if (p.id === currentProblemId) {
        const newLogs = typeof updater === 'function' ? updater(p.logs) : updater;
        return { ...p, logs: newLogs };
      }
      return p;
    }));
  }, [currentProblemId]);

  // Initialize on mount
  useEffect(() => {
    if (isInitialized.current) return;
    isInitialized.current = true;

    const initProblems = async () => {
      // Try migrating first (safe to call multiple times as it checks for existence)
      await storage.migrateFromLocalStorage();

      const loaded = await storage.getProblems();

      if (loaded.length > 0) {
        setProblems(loaded);
        setCurrentProblemId(loaded[0].id);
      } else {
        const newProblem: ExtendedProblem = {
          id: Date.now().toString(),
          title: `${t("history.new")} ${new Date().toLocaleTimeString()}`,
          timestamp: new Date().toLocaleDateString(),
          summary: "",
          logs: []
        };
        setProblems([newProblem]);
        setCurrentProblemId(newProblem.id);
      }
    };

    initProblems();
  }, [t]);

  // Save to IndexedDB whenever problems change
  useEffect(() => {
    // Only save if initialized to avoid overwriting with empty array on first render
    if (isInitialized.current && problems.length > 0) {
      storage.saveProblems(problems);
    }
  }, [problems]);

  const createNewProblem = useCallback(() => {
    const newProblem: ExtendedProblem = {
      id: Date.now().toString(),
      title: `${t("history.new")} ${new Date().toLocaleTimeString()}`,
      timestamp: new Date().toLocaleDateString(),
      summary: "",
      logs: []
    };

    setProblems(prev => [newProblem, ...prev]);
    setCurrentProblemId(newProblem.id);
    setSelectedFile(null);

    // Reset Applet
    try {
      if (window.ggbApplet) window.ggbApplet.reset();
    } catch { }
  }, [t]);

  // Restore GGB state when switching problems
  const restoreGGBState = useCallback((problem: ExtendedProblem) => {
    if (!window.ggbApplet) return;

    setIsRestoring(true);

    try {
      window.ggbApplet.reset();

      if (problem.ggbXML) {
        // Restore from saved XML
        window.ggbApplet.setXML(problem.ggbXML);
      } else if (problem.logs.length > 0) {
        // Fallback: replay commands from logs
        const commands = problem.logs
          .filter(log => log.type === 'command')
          .map(log => log.content);

        commands.forEach(cmd => {
          try {
            window.ggbApplet.evalCommand(cmd);
          } catch (e) {
            console.warn("Failed to replay command:", cmd, e);
          }
        });
      }
    } catch (e) {
      console.error("Failed to restore GGB state:", e);
    }

    setIsRestoring(false);
  }, []);

  const selectProblem = useCallback((id: string) => {
    const problem = problems.find(p => p.id === id);
    if (problem && id !== currentProblemId) {
      setCurrentProblemId(id);
      // Restore GGB state after a short delay to ensure applet is ready
      setTimeout(() => restoreGGBState(problem), 100);
    }
  }, [problems, currentProblemId, restoreGGBState]);

  const deleteProblem = useCallback((id: string) => {
    setProblems(prev => {
      const newProblems = prev.filter(p => p.id !== id);
      storage.saveProblems(newProblems); // Immediate save for deletion

      if (currentProblemId === id) {
        if (newProblems.length > 0) {
          setCurrentProblemId(newProblems[0].id);
          setTimeout(() => restoreGGBState(newProblems[0]), 100);
        } else {
          createNewProblem();
        }
      }

      return newProblems;
    });
  }, [currentProblemId, createNewProblem, restoreGGBState]);

  // Save GGB XML state after analysis completes
  const saveGGBState = useCallback(() => {
    if (!window.ggbApplet || !currentProblemId) return;

    try {
      const xml = window.ggbApplet.getXML();
      setProblems(prev => prev.map(p =>
        p.id === currentProblemId ? { ...p, ggbXML: xml } : p
      ));
    } catch (e) {
      console.error("Failed to save GGB state:", e);
    }
  }, [currentProblemId]);

  // Edit problem handlers
  const openEditModal = (id: string) => {
    setEditingProblemId(id);
    setEditModalOpen(true);
  };

  const handleSaveEdit = (title: string, description: string) => {
    if (!editingProblemId) return;
    setProblems(prev => prev.map(p =>
      p.id === editingProblemId ? { ...p, title, description } : p
    ));
  };

  const editingProblem = problems.find(p => p.id === editingProblemId);

  // Helper to add log and optionally update problem title/summary
  const addLog = useCallback((type: LogEntry['type'], content: string) => {
    const timestamp = new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const newLog = { type, content, timestamp };

    setProblems(prev => prev.map(p => {
      if (p.id === currentProblemId) {
        const updatedLogs = [...p.logs, newLog];
        if (type === 'success') {
          const safeContent = content || "";
          return {
            ...p,
            logs: updatedLogs,
            summary: safeContent,
            title: p.description ? p.title : (safeContent.length < 30 ? safeContent : safeContent.substring(0, 30) + "...")
          };
        }
        return { ...p, logs: updatedLogs };
      }
      return p;
    }));
  }, [currentProblemId]);

  const handleImageSelected = (file: File) => {
    setSelectedFile(file);

    if (currentProblemId) {
      // Use filename as temporary title if it's a new problem
      setProblems(prev => prev.map(p =>
        p.id === currentProblemId && p.title.startsWith(t("history.new"))
          ? { ...p, title: file.name }
          : p
      ));
    }

    // Convert to base64 for persistence
    const reader = new FileReader();
    reader.onload = (e) => {
      const base64 = e.target?.result as string;

      // Update current problem with new image
      if (currentProblemId) {
        setProblems(prev => prev.map(p => {
          if (p.id === currentProblemId) {
            return {
              ...p,
              imageData: base64
            };
          }
          return p;
        }));
      }
    };
    reader.readAsDataURL(file);

    addLog('status', `${t("status.fileSelected")} ${file.name}`);
  };

  const startAnalysis = async () => {
    if (!selectedFile) return;

    setIsAnalyzing(true);
    setAnalysisProgress(0);
    addLog('status', t("status.startingAnalysis"));

    try {
      if (window.ggbApplet) {
        window.ggbApplet.reset();
      }
    } catch {
      console.warn("Could not reset applet");
    }

    await analyzeImageWithTask(selectedFile, (event: SSEEvent) => {
      switch (event.type) {
        case 'status':
          addLog('status', event.message);
          break;
        case 'thought':
          addLog('thought', event.content);
          break;
        case 'viewport':
          // Set GeoGebra coordinate system before drawing
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const applet = window.ggbApplet as any;
            if (applet && typeof applet.setCoordSystem === 'function') {
              const { xmin, xmax, ymin, ymax } = event.data;
              console.log("Setting viewport:", event.data);
              applet.setCoordSystem(xmin, xmax, ymin, ymax);
            }
          } catch (err) {
            console.error("Error setting viewport:", err);
          }
          break;
        case 'command':
          addLog('command', event.data.command);
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const applet = window.ggbApplet as any;
            if (applet && typeof applet.evalCommand === 'function') {
              console.log("Executing GGB Command:", event.data.command);
              applet.evalCommand(event.data.command);
            }
          } catch (err) {
            console.error("Error executing command:", err);
            addLog('error', `${t("status.commandFailed")} ${event.data.command}`);
          }
          break;
        case 'done':
          addLog('success', event.summary);
          setIsAnalyzing(false);
          // Save GGB state after analysis completes
          setTimeout(saveGGBState, 500);
          break;
        case 'cache_hit':
          addLog('cache', `缓存命中 (ID: ${event.cacheId.substring(0, 8)}...)`);
          break;
        case 'error':
          addLog('error', event.message);
          setIsAnalyzing(false);
          break;
      }
    }, locale, (progress) => {
      setAnalysisProgress(progress);
    });

    setIsAnalyzing(false);
  };

  const exportGGB = () => {
    try {
      if (window.ggbApplet && typeof window.ggbApplet.getBase64 === 'function') {
        window.ggbApplet.getBase64((base64: string) => {
          const link = document.createElement('a');
          link.href = 'data:application/vnd.geogebra.file;base64,' + base64;
          link.download = `geogebra-export-${Date.now()}.ggb`;
          link.click();
        });
      } else {
        alert("GeoGebra applet not ready");
      }
    } catch (e) {
      console.error("Export failed", e);
    }
  };

  const clearLogs = () => {
    setLogs([]);
  };

  return (
    <div className="flex min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      <ProblemSidebar
        problems={problems}
        currentProblemId={currentProblemId}
        onSelectProblem={selectProblem}
        onNewProblem={createNewProblem}
        onDeleteProblem={deleteProblem}
        onEditProblem={openEditModal}
      />

      <ProblemEditModal
        isOpen={editModalOpen}
        title={editingProblem?.title || ""}
        description={editingProblem?.description || ""}
        onSave={handleSaveEdit}
        onClose={() => setEditModalOpen(false)}
      />

      <main className="flex-1 p-4 md:p-6 ml-0 md:ml-64 transition-all w-full max-w-[1600px] mx-auto space-y-6">
        {/* Header */}
        <header className="flex items-center justify-between">
          <div className="flex-1" />
          <div className="text-center flex-1">
            <h1 className="text-3xl md:text-4xl font-extrabold text-blue-900 tracking-tight">
              {t("app.title")}
            </h1>
            <p className="text-gray-500 text-sm">{t("app.subtitle")}</p>
          </div>
          <div className="flex-1 flex justify-end gap-2">
            <button
              onClick={exportGGB}
              className="px-3 py-1 bg-green-600 text-white text-sm rounded shadow hover:bg-green-700 transition"
            >
              {t("export.ggb")}
            </button>
            <LanguageSwitcher />
          </div>
        </header>

        {/* Restoring indicator */}
        {isRestoring && (
          <div className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center">
            <div className="bg-white rounded-lg px-6 py-4 shadow-xl flex items-center gap-3">
              <div className="animate-spin h-5 w-5 border-2 border-blue-600 border-t-transparent rounded-full"></div>
              <span className="text-gray-700">{t("history.restoring")}</span>
            </div>
          </div>
        )}


        {showAnnouncement && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-in fade-in duration-300">
            <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden transform transition-all scale-100 animate-in zoom-in-95 duration-300 border border-gray-100">
              {/* Header */}
              <div className="bg-gradient-to-r from-orange-100 to-amber-50 px-6 py-4 flex items-center gap-3 border-b border-orange-100">
                <span className="text-3xl">📢</span>
                <div>
                  <h3 className="font-bold text-gray-800 text-lg">公告 / Announcement</h3>
                </div>
                <button
                  onClick={handleCloseAnnouncement}
                  className="ml-auto text-gray-400 hover:text-gray-600 transition-colors p-2 hover:bg-white/50 rounded-full"
                >
                  ✕
                </button>
              </div>

              {/* Body */}
              <div className="p-6 space-y-4">
                <div className="bg-orange-50 text-orange-800 p-4 rounded-xl border border-orange-100">
                  <p className="font-medium text-lg mb-1">
                    如果生成失败，请重新尝试
                  </p>
                  <p className="text-sm opacity-80">
                    If generation fails, please try again.
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-2 cursor-pointer group" onClick={() => setDontShowAgain(!dontShowAgain)}>
                  <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${dontShowAgain ? 'bg-blue-600 border-blue-600' : 'border-gray-300 group-hover:border-blue-400'}`}>
                    {dontShowAgain && <svg className="w-3.5 h-3.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>}
                  </div>
                  <span className="text-sm text-gray-600 select-none group-hover:text-gray-900 transition-colors">
                    {t('app.dontShowToday')}
                  </span>
                </div>

                <button
                  onClick={handleCloseAnnouncement}
                  className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl shadow-lg shadow-blue-200 transition-all transform hover:scale-[1.02] active:scale-95"
                >
                  {t('app.iKnow')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Canvas Area */}
        <section className="bg-white rounded-2xl shadow-lg border border-gray-200 overflow-hidden">
          <div className="bg-gradient-to-r from-green-500 to-emerald-500 px-4 py-2 flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-white/30"></span>
            <span className="w-3 h-3 rounded-full bg-white/30"></span>
            <span className="w-3 h-3 rounded-full bg-white/30"></span>
            <span className="text-white text-sm font-medium ml-2">{t("diagram.title")}</span>
          </div>
          <div className="p-2 bg-gray-50">
            <GeoGebraBoard
              width={1200}
              height={650}
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              onAppletReady={(applet: any) => {
                console.log("Applet ready for commands", applet);
                window.ggbApplet = applet;
              }}
            />
          </div>
        </section>

        {/* Bottom Row: Input + Logs */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* Image Input */}
          <div className="bg-white rounded-xl shadow-md border border-gray-200 p-4">
            <h2 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
              <span className="flex items-center justify-center w-5 h-5 rounded-full bg-blue-100 text-blue-600 text-xs font-bold">1</span>
              {t("upload.title")}
            </h2>
            <ImageInput
              onImageSelected={handleImageSelected}
              initialPreview={currentImagePreview}
              onImageCleared={() => {
                setSelectedFile(null);
                if (currentProblemId) {
                  setProblems(prev => prev.map(p =>
                    p.id === currentProblemId ? { ...p, imageData: undefined } : p
                  ));
                }
              }}
            />

            {selectedFile && (
              <div className="relative mt-4">
                <button
                  className={`relative w-full py-2.5 px-4 text-white text-sm font-semibold rounded-lg shadow transition-all overflow-hidden
                    ${isAnalyzing
                      ? 'bg-gray-300 cursor-wait'
                      : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 transform hover:scale-[1.02] active:scale-95'
                    }`}
                  onClick={startAnalysis}
                  disabled={isAnalyzing}
                >
                  {/* 进度条背景 - 仅在分析时显示 */}
                  {isAnalyzing && (
                    <div
                      className="absolute left-0 top-0 bottom-0 bg-blue-500 transition-all duration-300 ease-out"
                      style={{ width: `${analysisProgress}%` }}
                    ></div>
                  )}

                  {/* 按钮文字内容 - 确保位于进度条上方 */}
                  <div className="relative z-10 flex items-center justify-center gap-2">
                    {isAnalyzing && (
                      <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full"></div>
                    )}
                    <span>
                      {isAnalyzing
                        ? `${t("analyze.analyzing")} (${analysisProgress}%)`
                        : t("analyze.button")}
                    </span>
                  </div>
                </button>
              </div>
            )}
          </div>

          {/* Console Panel */}
          <div className="md:col-span-1 lg:col-span-2 bg-white rounded-xl shadow-md border border-gray-200 overflow-hidden">
            <div className="bg-slate-800 px-4 py-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex items-center justify-center w-5 h-5 rounded-full bg-purple-500/20 text-purple-300 text-xs font-bold">2</span>
                <span className="text-slate-200 text-sm font-medium">{t("log.title")}</span>
              </div>
              <div className="flex items-center gap-2">
                {isAnalyzing && <span className="text-xs text-blue-400 animate-pulse">{t("log.processing")}</span>}
                <button
                  onClick={clearLogs}
                  className="text-xs text-slate-400 hover:text-white px-2 py-1 hover:bg-slate-700 rounded transition-colors"
                  title="Clear Logs"
                >
                  🗑️
                </button>
              </div>
            </div>
            <div className="h-[280px] overflow-y-auto p-3 bg-slate-900 font-mono text-xs space-y-2">
              {logs.length === 0 && (
                <p className="text-slate-500 italic text-center mt-8">{t("log.waiting")}</p>
              )}
              {logs.map((log, i) => (
                <div key={i} className="flex gap-2 items-start">
                  <span className="text-slate-600 shrink-0 select-none">[{log.timestamp}]</span>
                  <div className="break-all">
                    {log.type === 'status' && <span className="text-blue-400">ℹ️ {log.content}</span>}
                    {log.type === 'thought' && <span className="text-slate-300">🤔 {log.content}</span>}
                    {log.type === 'command' && <span className="text-green-400">⚡ <span className="font-bold">{log.content}</span></span>}
                    {log.type === 'error' && <span className="text-red-400 font-bold">❌ {log.content}</span>}
                    {log.type === 'success' && <span className="text-green-500 font-bold">✅ {log.content}</span>}
                    {log.type === 'cache' && <span className="text-yellow-400 font-bold">🚀 {log.content}</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>


      {/* Floating Action Buttons */}
      <div className="fixed bottom-6 right-6 flex flex-col gap-3 z-40">

        {/* QQ Group Button */}
        <div className="group relative">
          <button className="w-12 h-12 bg-white rounded-full shadow-lg border border-gray-100 flex items-center justify-center hover:bg-gray-50 transition-colors">
            <span className="text-xl">🐧</span>
          </button>

          {/* Tooltip for QQ Group - appears on left/top */}
          <div className="absolute bottom-full right-0 mb-2 w-max opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none group-hover:pointer-events-auto">
            <div className="bg-slate-800 text-white text-xs px-3 py-2 rounded shadow-lg whitespace-nowrap">
              {t('help.joinGroup')}<br />
              <span className="font-mono font-bold select-all">686750489</span>
            </div>
          </div>
        </div>

        {/* Help Button */}
        <button
          onClick={() => setHelpModalOpen(true)}
          className="w-12 h-12 bg-blue-600 text-white rounded-full shadow-lg hover:bg-blue-700 transition-transform hover:scale-105 active:scale-95 flex items-center justify-center font-bold text-xl"
          title={t('help.btn')}
        >
          ?
        </button>
      </div>

      <HelpModal
        isOpen={helpModalOpen}
        onClose={() => setHelpModalOpen(false)}
      />
    </div>
  );
}
