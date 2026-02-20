"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useI18n } from "./I18nProvider";

interface ImageInputProps {
    onImageSelected: (file: File) => void;
    initialPreview?: string | null;
    onImageCleared?: () => void;
}

export default function ImageInput({ onImageSelected, initialPreview, onImageCleared }: ImageInputProps) {
    const { t } = useI18n();
    // Use initialPreview directly as the displayed preview - component is controlled by parent
    const preview = initialPreview ?? null;
    const [isDragging, setIsDragging] = useState(false);
    const [showSuccess, setShowSuccess] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleFile = useCallback((file: File) => {
        if (!file.type.startsWith("image/")) {
            alert("Please upload an image file.");
            return;
        }
        // Just call the parent callback - parent will update the preview via props
        onImageSelected(file);
        // Trigger success flash
        setShowSuccess(true);
        setTimeout(() => setShowSuccess(false), 600);
    }, [onImageSelected]);

    const onPaste = useCallback((e: ClipboardEvent) => {
        const items = e.clipboardData?.items;
        if (!items) return;

        for (const item of items) {
            if (item.type.startsWith("image/")) {
                const file = item.getAsFile();
                if (file) handleFile(file);
                return;
            }
        }
    }, [handleFile]);

    useEffect(() => {
        document.addEventListener("paste", onPaste);
        return () => document.removeEventListener("paste", onPaste);
    }, [onPaste]);

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files?.[0]) {
            handleFile(e.dataTransfer.files[0]);
        }
    };

    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault();
        setIsDragging(true);
    };

    const handleDragLeave = () => {
        setIsDragging(false);
    };

    return (
        <div className="w-full max-w-md mx-auto">
            <div
                className={`relative border-2 border-dashed rounded-xl p-6 text-center cursor-pointer
                    transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)]
                    ${isDragging
                        ? 'border-blue-500 border-[3px] bg-blue-500/[0.04] scale-[0.98] shadow-[0_0_0_4px_rgba(59,130,246,0.1)]'
                        : showSuccess
                            ? 'border-green-500 bg-green-500/[0.04]'
                            : 'border-slate-300 hover:border-slate-400 bg-white'
                    }
                    ${isDragging ? 'animate-[pulse-border_1.5s_ease-in-out_infinite]' : ''}
                    ${showSuccess ? 'animate-[success-flash_0.6s_ease-out]' : ''}
                `}
                onDrop={handleDrop}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onClick={() => fileInputRef.current?.click()}
            >
                <input
                    type="file"
                    ref={fileInputRef}
                    className="hidden"
                    accept="image/*"
                    onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
                />

                {preview ? (
                    <div className="relative aspect-video w-full rounded-lg overflow-hidden bg-slate-100 mb-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={preview} alt="Preview" className="object-contain w-full h-full" />
                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                // Just notify parent - parent will clear the preview via props
                                onImageCleared?.();
                            }}
                            className="absolute top-2 right-2 bg-black/40 backdrop-blur-sm text-white rounded-full w-7 h-7 flex items-center justify-center hover:bg-black/60 transition-colors shadow-lg text-sm"
                        >
                            ×
                        </button>
                    </div>
                ) : (
                    <div className="py-4">
                        <div className={`mx-auto w-10 h-10 mb-3 transition-colors duration-300 ${isDragging ? 'text-blue-500' : 'text-slate-400'}`}>
                            <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                            </svg>
                        </div>
                        <h3 className="text-sm font-medium text-slate-800 mb-1">
                            {t("upload.dragDrop")}
                        </h3>
                        <p className="text-xs text-slate-500 mb-3">
                            {t("upload.paste")}
                        </p>
                        <div className="inline-flex items-center px-4 py-2 bg-[#1f1f1f] text-xs font-semibold rounded-lg text-white hover:bg-[#2d2d2d] hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 active:scale-[0.97] transition-all">
                            {t("upload.browse")}
                        </div>
                    </div>
                )}
            </div>

            {preview && (
                <div className="mt-2 text-center">
                    <p className="text-xs text-emerald-600 font-medium">✓ {t("upload.supportedFormats")}</p>
                </div>
            )}
        </div>
    );
}
