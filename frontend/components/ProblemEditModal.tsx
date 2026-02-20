import { useState, useEffect } from 'react';
import { useI18n } from './I18nProvider';

interface ProblemEditModalProps {
    isOpen: boolean;
    title: string;
    description: string;
    onSave: (title: string, description: string) => void;
    onClose: () => void;
}

export default function ProblemEditModal({
    isOpen,
    title: initialTitle,
    description: initialDescription,
    onSave,
    onClose
}: ProblemEditModalProps) {
    const { t } = useI18n();
    const [title, setTitle] = useState(initialTitle);
    const [description, setDescription] = useState(initialDescription);

    // Sync with props when modal opens
    useEffect(() => {
        if (isOpen) {
            setTitle(initialTitle);
            setDescription(initialDescription);
        }
    }, [isOpen, initialTitle, initialDescription]);

    const handleSave = () => {
        onSave(title, description);
        onClose();
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-md">
            <div className="bg-white/95 backdrop-blur-xl rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden border border-white/20 animate-in zoom-in-95 duration-200">
                {/* Header */}
                <div className="bg-[#1f1f1f] px-4 py-3">
                    <h2 className="text-[#e5e5e5] font-bold text-lg">{t('history.editTitle')}</h2>
                </div>

                {/* Body */}
                <div className="p-4 space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">
                            {t('history.problemTitle')}
                        </label>
                        <input
                            type="text"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition bg-white/80"
                            placeholder="Enter problem title..."
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">
                            {t('history.description')}
                        </label>
                        <textarea
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            rows={4}
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition resize-none bg-white/80"
                            placeholder="Enter problem description (题干)..."
                        />
                    </div>
                </div>

                {/* Footer */}
                <div className="px-4 py-3 flex justify-end gap-2 border-t border-slate-100">
                    <button
                        onClick={onClose}
                        className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                    >
                        {t('history.cancel')}
                    </button>
                    <button
                        onClick={handleSave}
                        className="px-4 py-2 text-sm bg-[#1f1f1f] text-white rounded-lg hover:bg-[#2d2d2d] hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 active:scale-[0.97] transition-all"
                    >
                        {t('history.save')}
                    </button>
                </div>
            </div>
        </div>
    );
}
