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
import WaveLoader from "@/components/WaveLoader";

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
type SubjectType = "geometry" | "physics" | "solid_geometry";

interface ExtendedProblem extends Problem {
  logs: LogEntry[];
  ggbXML?: string;       // Stores GeoGebra canvas state
  description?: string;  // User-editable problem statement
  imageData?: string;    // Base64 image data
  subject?: SubjectType; // Subject associated with this problem
}

const SUBJECT_CONFIG: Record<SubjectType, { icon: string; gradient: string; appName: string }> = {
  geometry: { icon: "📐", gradient: "from-blue-500 to-indigo-500", appName: "geometry" },
  physics: { icon: "⚡", gradient: "from-amber-500 to-orange-500", appName: "geometry" },
  solid_geometry: { icon: "🧊", gradient: "from-emerald-500 to-teal-500", appName: "3d" },
};

export default function Home() {
  const { t, locale } = useI18n();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const [currentSubject, setCurrentSubject] = useState<SubjectType>("geometry");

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

    try {
      if (window.ggbApplet) window.ggbApplet.reset();
    } catch { }
  }, [t]);

  const restoreGGBState = useCallback((problem: ExtendedProblem) => {
    if (!window.ggbApplet) return;
    setIsRestoring(true);

    try {
      window.ggbApplet.reset();
      if (problem.ggbXML) {
        window.ggbApplet.setXML(problem.ggbXML);
      } else if (problem.logs.length > 0) {
        const commands = problem.logs
          .filter(log => log.type === 'command')
          .map(log => log.content);
        commands.forEach(cmd => {
          try { window.ggbApplet.evalCommand(cmd); } catch (e) { console.warn("Failed:", cmd, e); }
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
      setTimeout(() => restoreGGBState(problem), 100);
    }
  }, [problems, currentProblemId, restoreGGBState]);

  const deleteProblem = useCallback((id: string) => {
    setProblems(prev => {
      const newProblems = prev.filter(p => p.id !== id);
      storage.saveProblems(newProblems);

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
      setProblems(prev => prev.map(p =>
        p.id === currentProblemId && p.title.startsWith(t("history.new"))
          ? { ...p, title: file.name }
          : p
      ));
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const base64 = e.target?.result as string;
      if (currentProblemId) {
        setProblems(prev => prev.map(p => {
          if (p.id === currentProblemId) return { ...p, imageData: base64 };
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
      if (window.ggbApplet) window.ggbApplet.reset();
    } catch { console.warn("Could not reset applet"); }

    await analyzeImageWithTask(selectedFile, (event: SSEEvent) => {
      switch (event.type) {
        case 'status':
          addLog('status', event.message);
          break;
        case 'thought':
          addLog('thought', event.content);
          break;
        case 'viewport':
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const applet = window.ggbApplet as any;
            if (applet && typeof applet.setCoordSystem === 'function') {
              const { xmin, xmax, ymin, ymax } = event.data;
              applet.setCoordSystem(xmin, xmax, ymin, ymax);
            }
          } catch (err) { console.error("Error setting viewport:", err); }
          break;
        case 'command':
          addLog('command', event.data.command);
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const applet = window.ggbApplet as any;
            if (applet && typeof applet.evalCommand === 'function') {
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
    }, currentSubject);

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
    } catch (e) { console.error("Export failed", e); }
  };

  const clearLogs = () => { setLogs([]); };

  return (
    <div className="flex min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/30 to-indigo-50/20">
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

      <main className="flex-1 p-4 md:p-6 ml-0 md:ml-64 transition-all w-full max-w-[1600px] mx-auto space-y-5">
        {/* Header */}
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-md shadow-blue-200/50">
              <svg className="w-4.5 h-4.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
              </svg>
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-800 leading-tight">{t("app.title")}</h1>
              <p className="text-[10px] font-semibold tracking-widest text-slate-400 uppercase">{t("app.subtitle")}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <button
              onClick={exportGGB}
              className="flex items-center gap-1.5 px-4 py-2 bg-gradient-to-r from-blue-500 to-indigo-600 text-white text-sm font-semibold rounded-lg shadow-md shadow-blue-200/50 hover:shadow-lg hover:-translate-y-px active:translate-y-0 active:scale-[0.97] transition-all"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              {t("export.ggb")}
            </button>
          </div>
        </header>

        {/* Subject Selector Tab Bar */}
        <div className="flex items-center justify-center">
          <div className="inline-flex items-center bg-white rounded-xl shadow-md border border-gray-200/80 p-1 gap-1">
            {(Object.keys(SUBJECT_CONFIG) as SubjectType[]).map((key) => {
              const cfg = SUBJECT_CONFIG[key];
              const isActive = currentSubject === key;
              return (
                <button
                  key={key}
                  onClick={() => setCurrentSubject(key)}
                  disabled={isAnalyzing}
                  className={`relative flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-semibold transition-all duration-200
                    ${isActive
                      ? `bg-gradient-to-r ${cfg.gradient} text-white shadow-lg scale-[1.02]`
                      : "text-gray-500 hover:text-gray-800 hover:bg-gray-100"
                    }
                    ${isAnalyzing ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}
                  `}
                >
                  <span className="text-base">{cfg.icon}</span>
                  <span>{t(`subject.${key}`)}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Restoring indicator */}
        {isRestoring && (
          <div className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center">
            <div className="bg-white rounded-xl px-6 py-4 shadow-2xl flex items-center gap-3">
              <div className="animate-spin h-5 w-5 border-2 border-blue-600 border-t-transparent rounded-full"></div>
              <span className="text-gray-700">{t("history.restoring")}</span>
            </div>
          </div>
        )}

        {/* Announcement Modal */}
        {showAnnouncement && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-md animate-in fade-in duration-300">
            <div className="bg-white/95 backdrop-blur-xl rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden transform transition-all scale-100 animate-in zoom-in-95 duration-300 border border-white/20">
              <div className="bg-gradient-to-r from-orange-100 to-amber-50 px-6 py-4 flex items-center gap-3 border-b border-orange-100">
                <span className="text-3xl">📢</span>
                <div><h3 className="font-bold text-gray-800 text-lg">公告 / Announcement</h3></div>
                <button onClick={handleCloseAnnouncement} className="ml-auto text-gray-400 hover:text-gray-600 transition-colors p-2 hover:bg-white/50 rounded-full">✕</button>
              </div>
              <div className="p-6 space-y-4">
                <div className="bg-orange-50 text-orange-800 p-4 rounded-xl border border-orange-100">
                  <p className="font-medium text-lg mb-1">如果生成失败，请重新尝试，使用问题或建议请加QQ群：686750489</p>
                  <p className="text-sm opacity-80">If generation fails, please try again.</p>
                </div>
                <div className="flex items-center gap-2 pt-2 cursor-pointer group" onClick={() => setDontShowAgain(!dontShowAgain)}>
                  <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${dontShowAgain ? 'bg-blue-600 border-blue-600' : 'border-gray-300 group-hover:border-blue-400'}`}>
                    {dontShowAgain && <svg className="w-3.5 h-3.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>}
                  </div>
                  <span className="text-sm text-gray-600 select-none group-hover:text-gray-900 transition-colors">{t('app.dontShowToday')}</span>
                </div>
                <button onClick={handleCloseAnnouncement} className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl shadow-lg shadow-blue-200 transition-all transform hover:scale-[1.02] active:scale-95">
                  {t('app.iKnow')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Canvas Area */}
        <section className="bg-white rounded-2xl shadow-lg border border-gray-200/80 overflow-hidden">
          <div className={`bg-gradient-to-r ${SUBJECT_CONFIG[currentSubject].gradient} px-4 py-2.5 flex items-center gap-2 transition-colors duration-300`}>
            <span className="w-3 h-3 rounded-full bg-white/30"></span>
            <span className="w-3 h-3 rounded-full bg-white/30"></span>
            <span className="w-3 h-3 rounded-full bg-white/30"></span>
            <span className="text-white text-sm font-medium ml-2 tracking-wide">{t("diagram.title")} — {t(`subject.${currentSubject}`)}</span>
          </div>
          <div className="p-2 bg-gray-50">
            <GeoGebraBoard
              width={1200}
              height={650}
              appName={SUBJECT_CONFIG[currentSubject].appName}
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
          <div className="bg-white rounded-xl shadow-md border border-gray-200/80 p-4">
            <h2 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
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
                  className={`relative w-full py-2.5 px-4 text-white text-sm font-semibold rounded-lg shadow-md transition-all overflow-hidden
                    ${isAnalyzing
                      ? 'bg-gray-400 cursor-wait'
                      : 'bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.97]'
                    }`}
                  onClick={startAnalysis}
                  disabled={isAnalyzing}
                >
                  {isAnalyzing && (
                    <div
                      className="absolute left-0 top-0 bottom-0 bg-blue-500 transition-all duration-300 ease-out"
                      style={{ width: `${analysisProgress}%` }}
                    ></div>
                  )}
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

          {/* Console / AI Reasoning Log Panel */}
          <div className="md:col-span-1 lg:col-span-2 rounded-xl shadow-md overflow-hidden border border-slate-800/10">
            {/* Log Header — macOS traffic lights + title */}
            <div className="bg-[#161b22] px-4 py-2.5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#ff5f57]"></span>
                  <span className="w-2.5 h-2.5 rounded-full bg-[#ffbd2e]"></span>
                  <span className="w-2.5 h-2.5 rounded-full bg-[#28c840]"></span>
                </div>
                <span className="text-slate-400 text-[11px] font-semibold tracking-widest uppercase font-[family-name:var(--font-mono)]">
                  AI Reasoning Log
                </span>
              </div>
              <div className="flex items-center gap-2">
                {isAnalyzing && <WaveLoader label={t("log.processing")} />}
                {!isAnalyzing && logs.length > 0 && (
                  <span className="text-[10px] text-emerald-400 font-semibold tracking-wide uppercase font-[family-name:var(--font-mono)]">
                    Auto-Run Active
                  </span>
                )}
                <button
                  onClick={clearLogs}
                  className="text-slate-600 hover:text-slate-300 p-1 hover:bg-white/[0.06] rounded-md transition-colors"
                  title="Settings"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Log Body */}
            <div className="h-[280px] overflow-y-auto p-3 bg-[#0d1117] font-[family-name:var(--font-mono)] text-[13px] space-y-0.5">
              {logs.length === 0 && (
                <p className="text-slate-600 italic text-center mt-8">{t("log.waiting")}</p>
              )}
              {logs.map((log, i) => (
                <div
                  key={i}
                  className="flex gap-2 items-start px-3 py-1 rounded transition-colors hover:bg-white/[0.02] animate-fade-in"
                >
                  <span className="text-slate-600 shrink-0 select-none text-xs mt-0.5">[{log.timestamp}]</span>
                  <div className="break-all">
                    {log.type === 'status' && <span className="text-slate-400">{log.content}</span>}
                    {log.type === 'thought' && <span className="text-slate-300">🤔 {log.content}</span>}
                    {log.type === 'command' && (
                      <span className="text-emerald-400">
                        ⚡ <code className="font-semibold text-[#7ee787]">{log.content}</code>
                      </span>
                    )}
                    {log.type === 'error' && <span className="text-red-400 font-semibold">❌ {log.content}</span>}
                    {log.type === 'success' && <span className="text-blue-400 font-semibold">✔ {log.content}</span>}
                    {log.type === 'cache' && <span className="text-amber-400 font-semibold">🚀 {log.content}</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>

      {/* Floating AI Bot Button */}
      <div className="fixed bottom-5 right-5 flex flex-col gap-3 z-40">
        {/* QQ Group */}
        <div className="group relative">
          <button className="w-12 h-12 bg-white/90 backdrop-blur-sm rounded-full shadow-lg border border-slate-200/80 flex items-center justify-center hover:shadow-xl hover:scale-110 active:scale-95 transition-all">
            <span className="text-xl">🐧</span>
          </button>
          <div className="absolute bottom-full right-0 mb-2 w-max opacity-0 group-hover:opacity-100 transition-all pointer-events-none group-hover:pointer-events-auto translate-y-1 group-hover:translate-y-0">
            <div className="bg-[#1f1f1f] text-white text-xs px-3 py-2 rounded-lg shadow-xl whitespace-nowrap">
              {t('help.joinGroup')}<br />
              <span className="font-mono font-bold select-all text-blue-400">686750489</span>
            </div>
          </div>
        </div>

        {/* Help/AI Bot Button */}
        <button
          onClick={() => setHelpModalOpen(true)}
          className="w-12 h-12 bg-gradient-to-br from-blue-500 to-indigo-600 text-white rounded-full shadow-lg shadow-blue-300/40 hover:shadow-xl hover:shadow-blue-300/50 hover:scale-110 active:scale-95 transition-all flex items-center justify-center"
          title={t('help.btn')}
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9.75 3.104v5.714a2.25 2.25 0 01-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 014.5 0m0 0v5.714c0 .597.237 1.17.659 1.591L19.8 15.3M14.25 3.104c.251.023.501.05.75.082M19.8 15.3l-1.57.393A9.065 9.065 0 0112 15a9.065 9.065 0 00-6.23.693L5 14.5m14.8.8l1.402 1.402c1.232 1.232.65 3.318-1.067 3.611A48.309 48.309 0 0112 21c-2.773 0-5.491-.235-8.135-.687-1.718-.293-2.3-2.379-1.067-3.61L5 14.5" />
          </svg>
        </button>
      </div>

      <HelpModal
        isOpen={helpModalOpen}
        onClose={() => setHelpModalOpen(false)}
      />
    </div>
  );
}
