import type { Metadata } from "next";
import { Suspense } from "react";
import { Plus_Jakarta_Sans } from "next/font/google";
import AuthProvider from "./AuthProvider";
import AuthProfileSync from "@/components/AuthProfileSync";
import ThemeProvider from "@/components/ThemeProvider";
import AppShell from "@/components/AppShell";
import UploadModal from "@/components/UploadModal";
import PresenceProvider from "@/components/PresenceProvider";
import "./globals.css";
import PresenceDebug from "@/components/PresenceDebug";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Senako — Share Your Life Experience",
  description:
    "Share your life experiences, stories, moments, and connect with mutual friends on Senako.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plusJakarta.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col font-sans bg-[#F3F1FC] text-slate-900 transition-colors duration-200 dark:bg-slate-950 dark:text-slate-100">
        <ThemeProvider>
          <AuthProvider>
            <AuthProfileSync />
            <PresenceProvider>
              <AppShell>{children}</AppShell>
              <PresenceDebug />
              <Suspense fallback={null}>
                <UploadModal />
              </Suspense>
            </PresenceProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}