import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { LanguageProvider } from "@/lib/client/hooks";

export const metadata: Metadata = {
  title: "QuizSchool — Inter-School Quiz Competitions",
  description:
    "Premium competition management for inter-school quiz events in Nepal: host cockpits, school lobbies, public displays and results.",
  // Batch 06: simplified icon from the QuizSchool 3D mark (transparent PNG)
  icons: {
    icon: [
      { url: "/brand/favicon.png", sizes: "64x64", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning className="antialiased bg-background text-foreground">
        <LanguageProvider>{children}</LanguageProvider>
        <Toaster />
      </body>
    </html>
  );
}
