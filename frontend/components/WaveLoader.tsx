"use client";

interface WaveLoaderProps {
    label?: string;
}

export default function WaveLoader({ label }: WaveLoaderProps) {
    return (
        <div className="flex items-center gap-3 px-4 py-2">
            <div className="flex items-center gap-[3px]">
                {[0, 1, 2, 3, 4].map(i => (
                    <span
                        key={i}
                        className="w-[3px] h-4 bg-blue-400 rounded-sm"
                        style={{
                            animation: 'wave 1.2s ease-in-out infinite',
                            animationDelay: `${i * 0.1}s`,
                        }}
                    />
                ))}
            </div>
            {label && <span className="text-xs text-blue-400">{label}</span>}
        </div>
    );
}
