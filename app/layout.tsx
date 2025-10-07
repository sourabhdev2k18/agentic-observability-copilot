// file: app/layout.tsx
import "../styles/globals.css";
import { Inter } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import clsx from "clsx";

const inter = Inter({ subsets: ["latin"] });

export const metadata = {
  title: "Observability-Copilot",
  icons: {
    icon: "/favicon.ico",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // FIX: ensure full viewport and no scroll at root
    <html lang="en" className="h-full w-full bg-gray-900">
      <body className={clsx(inter.className, "h-full w-full overflow-hidden")}>
        {/* logo stays fixed */}
        <div className="fixed top-4 right-4 z-50">
          <Link href="/dashboard">
            <Image
              src="/Intelliswift-1.png"
              alt="Intelliswift Logo"
              width={120}
              height={30}
              className="opacity-80 hover:opacity-100 transition-opacity"
            />
          </Link>
        </div>

        {children}
      </body>
    </html>

  );
}
