import React from 'react';
import { useI18n } from './I18nProvider';

interface HelpModalProps {
    isOpen: boolean;
    onClose: () => void;
}

export default function HelpModal({ isOpen, onClose }: HelpModalProps) {
    const { t } = useI18n();

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-white rounded-2xl shadow-xl max-w-2xl w-full mx-auto overflow-hidden animate-in zoom-in-95 duration-200 relative">
                {/* Header */}
                <div className="bg-blue-600 px-6 py-4 flex items-center justify-between">
                    <h2 className="text-xl font-bold text-white flex items-center gap-2">
                        <span>❓</span> {t('help.title')}
                    </h2>
                    <button
                        onClick={onClose}
                        className="text-blue-100 hover:text-white transition-colors text-2xl leading-none"
                    >
                        &times;
                    </button>
                </div>

                {/* Body */}
                <div className="p-6 md:p-8 space-y-6 max-h-[70vh] overflow-y-auto">

                    {/* Step 1 */}
                    <div className="flex gap-4">
                        <div className="flex-shrink-0 w-10 h-10 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center font-bold text-lg">1</div>
                        <div>
                            <h3 className="font-bold text-lg text-gray-800 mb-1">{t('help.step1.title')}</h3>
                            <p className="text-gray-600">{t('help.step1.desc')}</p>
                        </div>
                    </div>

                    {/* Step 2 */}
                    <div className="flex gap-4">
                        <div className="flex-shrink-0 w-10 h-10 rounded-full bg-purple-100 text-purple-600 flex items-center justify-center font-bold text-lg">2</div>
                        <div>
                            <h3 className="font-bold text-lg text-gray-800 mb-1">{t('help.step2.title')}</h3>
                            <p className="text-gray-600">{t('help.step2.desc')}</p>
                        </div>
                    </div>

                    {/* Step 3 */}
                    <div className="flex gap-4">
                        <div className="flex-shrink-0 w-10 h-10 rounded-full bg-green-100 text-green-600 flex items-center justify-center font-bold text-lg">3</div>
                        <div>
                            <h3 className="font-bold text-lg text-gray-800 mb-1">{t('help.step3.title')}</h3>
                            <p className="text-gray-600">{t('help.step3.desc')}</p>
                        </div>
                    </div>

                    {/* Step 4 */}
                    <div className="flex gap-4">
                        <div className="flex-shrink-0 w-10 h-10 rounded-full bg-orange-100 text-orange-600 flex items-center justify-center font-bold text-lg">4</div>
                        <div>
                            <h3 className="font-bold text-lg text-gray-800 mb-1">{t('help.step4.title')}</h3>
                            <p className="text-gray-600">{t('help.step4.desc')}</p>
                        </div>
                    </div>

                </div>

                {/* Footer */}
                <div className="bg-gray-50 px-6 py-4 flex justify-end">
                    <button
                        onClick={onClose}
                        className="px-5 py-2 bg-gray-200 hover:bg-gray-300 text-gray-800 font-medium rounded-lg transition-colors"
                    >
                        {t('app.iKnow')}
                    </button>
                </div>
            </div>
        </div>
    );
}
