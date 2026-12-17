import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Outfit } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { ToastProvider } from "@/components/providers/toast-provider";
import { DensityInit } from "@/components/providers/density-init";
import { PwaRegister } from "@/components/providers/pwa-register";
import { StaleBundleRecovery } from "@/components/providers/stale-bundle-recovery";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Headings (see --font-display in globals.css): geometric with even strokes,
// close to the logo's wordmark.
const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Aina CRM",
  description: "Internal operations platform for AinaTech",
  icons: {
    icon: "/favicon.ico",
    shortcut: "/favicon.ico",
    apple: "/icons/apple-touch-icon.png",
  },
  // Installable app metadata (the manifest itself lives in app/manifest.ts).
  applicationName: "Aina CRM",
  appleWebApp: { capable: true, title: "Aina CRM", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  // Browser/OS chrome matches the canvas of whichever theme is showing.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f7f7" },
    { media: "(prefers-color-scheme: dark)", color: "#061212" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${outfit.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider
          attribute="data-theme"
          defaultTheme="dark"
          enableSystem
          disableTransitionOnChange
        >
          <ToastProvider>
            <DensityInit />
            <PwaRegister />
            <StaleBundleRecovery />
            {children}
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
