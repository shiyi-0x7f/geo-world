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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
                {/* Header */}
                <div className="bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-3">
                    <h2 className="text-white font-bold text-lg">{t('history.editTitle')}</h2>
                </div>

                {/* Body */}
                <div className="p-4 space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            {t('history.problemTitle')}
                        </label>
                        <input
                            type="text"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition"
                            placeholder="Enter problem title..."
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            {t('history.description')}
                        </label>
                        <textarea
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            rows={4}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition resize-none"
                            placeholder="Enter problem description (题干)..."
                        />
                    </div>
                </div>

                {/* Footer */}
                <div className="bg-gray-50 px-4 py-3 flex justify-end gap-2">
                    <button
                        onClick={onClose}
                        className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-200 rounded-lg transition"
                    >
                        {t('history.cancel')}
                    </button>
                    <button
                        onClick={handleSave}
                        className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
                    >
                        {t('history.save')}
                    </button>
                </div>
            </div>
        </div>
    );
}
