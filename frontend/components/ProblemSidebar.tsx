import { useState } from 'react';
import { useI18n } from './I18nProvider';

export interface Problem {
    id: string;
    title: string;
    timestamp: string;
    summary: string;
    description?: string;
    imageData?: string;
}

interface ProblemSidebarProps {
    problems: Problem[];
    currentProblemId: string | null;
    onSelectProblem: (id: string) => void;
    onNewProblem: () => void;
    onDeleteProblem: (id: string) => void;
    onEditProblem: (id: string) => void;
}

export default function ProblemSidebar({
    problems,
    currentProblemId,
    onSelectProblem,
    onNewProblem,
    onDeleteProblem,
    onEditProblem
}: ProblemSidebarProps) {
    const { t } = useI18n();
    const [isOpen, setIsOpen] = useState(true);

    return (
        <>
            {/* Mobile Toggle */}
            <button
                onClick={() => setIsOpen(!isOpen)}
                className={`fixed left-0 top-24 z-30 bg-white shadow-md rounded-r-xl p-2.5 transition-all duration-300 hover:bg-slate-50 ${isOpen ? 'translate-x-64' : 'translate-x-0'}`}
                title={isOpen ? "Close Sidebar" : "Open History"}
            >
                {isOpen ? '◀' : '▶'}
            </button>

            {/* Sidebar Container */}
            <div
                className={`fixed left-0 top-0 h-full bg-white border-r border-slate-100 z-20 transition-transform duration-300 w-64 flex flex-col pt-20 ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}
            >
                {/* Header */}
                <div className="px-4 pb-3 flex justify-between items-center">
                    <span className="text-[11px] font-bold tracking-widest text-slate-400 uppercase">{t('history.title')}</span>
                    <button
                        onClick={onNewProblem}
                        className="text-xs bg-gradient-to-r from-blue-500 to-indigo-600 text-white px-3 py-1.5 rounded-lg hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 active:scale-[0.97] transition-all shadow-sm"
                    >
                        + {t('history.new')}
                    </button>
                </div>

                {/* Problem List */}
                <div className="flex-1 overflow-y-auto px-3 space-y-3">
                    {problems.length === 0 && (
                        <p className="text-center text-slate-400 text-sm mt-10">{t('history.empty')}</p>
                    )}

                    {problems.map(problem => {
                        const isActive = currentProblemId === problem.id;
                        const hasLogs = problem.summary && problem.summary.length > 0;
                        const statusLabel = hasLogs ? 'Finished' : 'Draft';
                        const statusColor = hasLogs ? 'text-emerald-500' : 'text-slate-400';
                        const statusDot = hasLogs ? 'bg-emerald-400' : 'bg-slate-300';

                        return (
                            <div
                                key={problem.id}
                                onClick={() => onSelectProblem(problem.id)}
                                className={`group relative rounded-xl cursor-pointer transition-all overflow-hidden
                                    border bg-slate-50/60
                                    ${isActive
                                        ? 'border-blue-400 shadow-md shadow-blue-100/50 ring-1 ring-blue-100 bg-blue-50/40'
                                        : 'border-slate-200/80 hover:border-slate-300 hover:shadow-sm hover:bg-slate-50/80'
                                    }`}
                            >
                                {/* Large Thumbnail */}
                                <div className="w-full aspect-[4/3] bg-slate-100/80 overflow-hidden m-2 mb-0 rounded-lg">
                                    {problem.imageData ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img
                                            src={problem.imageData}
                                            alt="preview"
                                            className="w-full h-full object-contain"
                                        />
                                    ) : (
                                        <div className="w-full h-full flex items-center justify-center">
                                            <svg className="w-10 h-10 text-slate-200" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
                                                <path d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                            </svg>
                                        </div>
                                    )}
                                </div>

                                {/* Info below thumbnail — separated lines */}
                                <div className="px-3 pt-2.5 pb-3">
                                    <h3 className="text-[13px] font-semibold text-slate-700 truncate leading-snug">
                                        {problem.title || "Untitled Problem"}
                                    </h3>
                                    <p className="text-[10px] text-slate-400 font-mono mt-1">{problem.timestamp}</p>
                                    <div className="flex items-center gap-1 mt-1">
                                        <span className={`w-1.5 h-1.5 rounded-full ${statusDot}`}></span>
                                        <span className={`text-[10px] font-medium ${statusColor}`}>{statusLabel}</span>
                                    </div>
                                </div>

                                {/* Hover action buttons */}
                                <div className="absolute top-3.5 right-3.5 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                    <button
                                        onClick={(e) => { e.stopPropagation(); onEditProblem(problem.id); }}
                                        className="w-6 h-6 rounded-md bg-white/80 backdrop-blur-sm flex items-center justify-center text-slate-500 hover:text-blue-600 hover:bg-white shadow-sm text-[10px] transition-colors"
                                        title={t('history.edit')}
                                    >✏️</button>
                                    <button
                                        onClick={(e) => { e.stopPropagation(); if (confirm(t('history.confirmDelete'))) onDeleteProblem(problem.id); }}
                                        className="w-6 h-6 rounded-md bg-white/80 backdrop-blur-sm flex items-center justify-center text-slate-500 hover:text-red-600 hover:bg-white shadow-sm text-[10px] transition-colors"
                                    >✕</button>
                                </div>
                            </div>
                        );
                    })}
                </div>

                {/* Footer */}
                <div className="p-3 border-t border-slate-100 text-xs text-slate-400 text-center">
                    {t('app.title')}
                </div>
            </div>
        </>
    );
}
