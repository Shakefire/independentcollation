import type { Metadata } from "next";
import { Public_Sans } from "next/font/google";
import { ToastProvider } from "@/components/ui/toast";
import "../styles/globals.css";

const sans = Public_Sans({
  subsets: ["latin"],
  variable: "--font-public-sans",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Election Management System",
  description: "Central administration for the election results system.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sans.variable}>
      <body className="min-h-screen bg-white antialiased">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
