import type { Metadata } from "next";

import "./globals.css";
import { I18nProvider } from "@/components/I18nProvider";
export const metadata: Metadata = {
  title: "几何世界 - Geometry Problem Solver",
  description: "Upload geometry problems and let AI generate interactive diagrams automatically.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh">
      <body
        className={`antialiased`}
      >
        <I18nProvider>
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
