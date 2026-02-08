import { useState } from 'react';
import { useI18n } from './I18nProvider';

export interface Problem {
    id: string;
    title: string;
    timestamp: string;
    summary: string;
    description?: string;  // User-editable problem statement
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
                className={`fixed left-0 top-24 z-30 bg-white shadow-md rounded-r-lg p-2 transition-transform duration-300 ${isOpen ? 'translate-x-64' : 'translate-x-0'}`}
                title={isOpen ? "Close Sidebar" : "Open History"}
            >
                {isOpen ? '◀' : '▶'}
            </button>

            {/* Sidebar Container */}
            <div
                className={`fixed left-0 top-0 h-full bg-white shadow-xl z-20 transition-transform duration-300 w-64 flex flex-col pt-20 border-r border-gray-100 ${isOpen ? 'translate-x-0' : '-translate-x-full'
                    }`}
            >
                <div className="p-4 border-b border-gray-100 flex justify-between items-center bg-blue-50/50">
                    <h2 className="font-bold text-gray-800">{t('history.title')}</h2>
                    <button
                        onClick={onNewProblem}
                        className="text-xs bg-blue-600 text-white px-2 py-1 rounded hover:bg-blue-700 transition"
                    >
                        + {t('history.new')}
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-2 space-y-2">
                    {problems.length === 0 && (
                        <p className="text-center text-gray-400 text-sm mt-10">{t('history.empty')}</p>
                    )}

                    {problems.map(problem => (
                        <div
                            key={problem.id}
                            onClick={() => onSelectProblem(problem.id)}
                            className={`group relative p-3 rounded-lg cursor-pointer transition-all border ${currentProblemId === problem.id
                                ? 'bg-blue-50 border-blue-200 shadow-sm'
                                : 'hover:bg-gray-50 border-transparent hover:border-gray-100'
                                }`}
                        >
                            <div className="flex justify-between items-start mb-1">
                                <span className="text-xs text-gray-400 font-mono">{problem.timestamp}</span>
                                <div className="flex items-center gap-1">
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onEditProblem(problem.id);
                                        }}
                                        className="hidden group-hover:block text-slate-400 hover:text-blue-500 text-xs px-1"
                                        title={t('history.edit')}
                                    >
                                        ✏️
                                    </button>
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            if (confirm(t('history.confirmDelete'))) {
                                                onDeleteProblem(problem.id);
                                            }
                                        }}
                                        className="hidden group-hover:block text-slate-400 hover:text-red-500 text-xs px-1"
                                    >
                                        ✕
                                    </button>
                                </div>
                            </div>
                            <h3 className="text-sm font-semibold text-gray-700 bg-clip-text truncate">
                                {problem.title || "Untitled Problem"}
                            </h3>
                            {problem.description && (
                                <p className="text-xs text-blue-600 truncate mt-0.5 italic">
                                    {problem.description}
                                </p>
                            )}
                            <p className="text-xs text-gray-500 truncate mt-1">
                                {problem.summary}
                            </p>
                        </div>
                    ))}
                </div>

                {/* Footer/Info */}
                <div className="p-3 border-t border-gray-100 text-xs text-gray-400 text-center bg-gray-50">
                    {t('app.title')}
                </div>
            </div>
        </>
    );
}
