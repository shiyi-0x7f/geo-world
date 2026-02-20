"use client";

import { useEffect, useRef, useState } from "react";
import Script from "next/script";

interface GeoGebraBoardProps {
    width?: number;
    height?: number;
    appName?: string; // "geometry" | "3d" | "classic"
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    onAppletReady?: (applet: any) => void;
}

declare global {
    interface Window {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        GGBApplet: any;
    }
}

export default function GeoGebraBoard({
    width = 800,
    height = 500,
    appName = "geometry",
    onAppletReady,
}: GeoGebraBoardProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const [scriptLoaded, setScriptLoaded] = useState(false);
    const currentAppName = useRef<string>("");

    useEffect(() => {
        if (!scriptLoaded) return;
        if (!containerRef.current) return;

        // Re-initialize if appName changed or first load
        if (currentAppName.current === appName) return;
        currentAppName.current = appName;

        // Use a stable ID
        const containerId = "ggb-element-container";

        // Ensure container is empty (destroys previous applet)
        containerRef.current.innerHTML = "";

        // Create target div with explicit dimensions
        const targetDiv = document.createElement("div");
        targetDiv.id = containerId;
        targetDiv.style.width = `${width}px`;
        targetDiv.style.height = `${height}px`;
        containerRef.current.appendChild(targetDiv);

        const is3D = appName === "3d";

        const params = {
            appName: appName,
            width: width,
            height: height,
            showToolBar: true,
            showAlgebraInput: true,
            showMenuBar: true,
            allowStyleBar: true,
            borderColor: "#f3f4f6",
            enableRightClick: true,
            enableShiftDragZoom: true,
            showZoomButtons: true,
            showFullscreenButton: true,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            appletOnLoad: (api: any) => {
                console.log(`GeoGebra Applet API Ready (${appName})`, api);
                if (!is3D) {
                    // 2D mode: enable grid and axes
                    api.setGridVisible(true);
                    api.setAxesVisible(true, true);
                    api.setCoordSystem(-10, 10, -8, 8);
                }
                if (onAppletReady) {
                    onAppletReady(api);
                }
            },
        };

        try {
            console.log(`Creating GGBApplet (${appName})...`);
            const ggbApp = new window.GGBApplet(params, true);
            ggbApp.inject(containerId);
            console.log(`GGBApplet injected into ${containerId} (${appName})`);
        } catch (err) {
            console.error("Failed to initialize GeoGebra:", err);
        }
    }, [scriptLoaded, width, height, appName, onAppletReady]);

    return (
        <div
            className="w-full h-full flex items-center justify-center bg-white rounded-xl overflow-hidden"
            style={{ minHeight: `${height}px` }}
        >
            <Script
                src="https://www.geogebra.org/apps/deployggb.js"
                strategy="afterInteractive"
                onLoad={() => {
                    console.log("deployggb.js loaded");
                    setScriptLoaded(true);
                }}
                onError={(e) => {
                    console.error("Failed to load GeoGebra script:", e);
                }}
            />
            <div
                ref={containerRef}
                style={{ width: `${width}px`, height: `${height}px` }}
            />
        </div>
    );
}
