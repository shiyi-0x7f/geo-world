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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-md animate-in fade-in duration-200">
            <div className="bg-white/95 backdrop-blur-xl rounded-2xl shadow-2xl max-w-2xl w-full mx-auto overflow-hidden animate-in zoom-in-95 duration-200 relative border border-white/20">
                {/* Header */}
                <div className="bg-[#1f1f1f] px-6 py-4 flex items-center justify-between">
                    <h2 className="text-xl font-bold text-[#e5e5e5] flex items-center gap-2">
                        <span>❓</span> {t('help.title')}
                    </h2>
                    <button
                        onClick={onClose}
                        className="text-slate-400 hover:text-white transition-colors text-2xl leading-none w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/10"
                    >
                        &times;
                    </button>
                </div>

                {/* Body */}
                <div className="p-6 md:p-8 space-y-6 max-h-[70vh] overflow-y-auto">

                    {/* Step 1 */}
                    <div className="flex gap-4">
                        <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold text-lg shadow-sm">1</div>
                        <div>
                            <h3 className="font-bold text-lg text-slate-800 mb-1">{t('help.step1.title')}</h3>
                            <p className="text-slate-600">{t('help.step1.desc')}</p>
                        </div>
                    </div>

                    {/* Step 2 */}
                    <div className="flex gap-4">
                        <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center font-bold text-lg shadow-sm">2</div>
                        <div>
                            <h3 className="font-bold text-lg text-slate-800 mb-1">{t('help.step2.title')}</h3>
                            <p className="text-slate-600">{t('help.step2.desc')}</p>
                        </div>
                    </div>

                    {/* Step 3 */}
                    <div className="flex gap-4">
                        <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold text-lg shadow-sm">3</div>
                        <div>
                            <h3 className="font-bold text-lg text-slate-800 mb-1">{t('help.step3.title')}</h3>
                            <p className="text-slate-600">{t('help.step3.desc')}</p>
                        </div>
                    </div>

                    {/* Step 4 */}
                    <div className="flex gap-4">
                        <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold text-lg shadow-sm">4</div>
                        <div>
                            <h3 className="font-bold text-lg text-slate-800 mb-1">{t('help.step4.title')}</h3>
                            <p className="text-slate-600">{t('help.step4.desc')}</p>
                        </div>
                    </div>

                </div>

                {/* Footer */}
                <div className="px-6 py-4 flex justify-end border-t border-slate-100">
                    <button
                        onClick={onClose}
                        className="px-5 py-2 bg-[#1f1f1f] text-white font-medium rounded-lg hover:bg-[#2d2d2d] hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 active:scale-[0.97] transition-all"
                    >
                        {t('app.iKnow')}
                    </button>
                </div>
            </div>
        </div>
    );
}
