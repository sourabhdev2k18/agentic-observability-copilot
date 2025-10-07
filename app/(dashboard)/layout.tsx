// file: app/(dashboard)/layout.tsx
'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
import clsx from 'clsx';
import ConsoleLogViewer from '@/components/ConsoleLogViewer';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  const handleLogout = () => router.push('/');

  const isLinkActive = (path: string) =>
    path.startsWith('/settings') ? pathname.startsWith(path) : pathname === path;

  // 🔹 Titles & subtitles for each route
  const pageMeta: Record<
    string,
    { title: string; subtitle?: string }
  > = {
    '/dashboard': {
      title: 'Observability Tools',
      subtitle: 'Explore integrated observability and monitoring solutions.',
    },
    '/copilot-chat': {
      title: 'Copilot Chat',
      subtitle: 'Chat with your observability copilot using AI.',
    },
    '/vulnerability-scanner': {
      title: 'Vulnerability Scanner',
      subtitle: 'Run on-demand vulnerability scans using AI agents.',
    },
    '/settings': {
      title: 'Settings',
      subtitle: 'Manage your preferences and configurations.',
    },
  };

  // Pick meta dynamically
  const meta = pageMeta[pathname] || { title: '', subtitle: '' };

  return (
    // Full height, sidebar fixed, only main scrolls
    <div className="flex h-screen bg-gray-900 text-gray-100 font-sans overflow-hidden">
      {/* Sidebar */}
      <aside className="w-64 hidden md:flex flex-col bg-gray-800 border-r border-gray-700 p-4 space-y-6">
        <div className="flex items-center gap-3 px-2">
          <Image
            src="/intell_logo_1.png"
            alt="Logo"
            width={40}
            height={40}
            className="rounded-full"
          />
          <span className="text-xl font-bold">Observability Copilot</span>
        </div>

        <nav className="flex flex-col space-y-2 text-sm pt-4 flex-grow">
          <Link
            href="/dashboard"
            className={clsx(
              'px-3 py-2 rounded-md',
              isLinkActive('/dashboard')
                ? 'font-semibold text-white bg-indigo-600/30'
                : 'text-gray-400 hover:bg-gray-700/50 hover:text-white'
            )}
          >
            Observability Tools
          </Link>
          <Link
            href="/copilot-chat"
            className={clsx(
              'px-3 py-2 rounded-md',
              isLinkActive('/copilot-chat')
                ? 'font-semibold text-white bg-indigo-600/30'
                : 'text-gray-400 hover:bg-gray-700/50 hover:text-white'
            )}
          >
            Copilot Chat
          </Link>
          <Link
            href="/vulnerability-scanner"
            className={clsx(
              'px-3 py-2 rounded-md',
              isLinkActive('/vulnerability-scanner')
                ? 'font-semibold text-white bg-indigo-600/30'
                : 'text-gray-400 hover:bg-gray-700/50 hover:text-white'
            )}
          >
            Vulnerability Scanner
          </Link>
          <Link
            href="/settings"
            className={clsx(
              'px-3 py-2 rounded-md',
              isLinkActive('/settings')
                ? 'font-semibold text-white bg-indigo-600/30'
                : 'text-gray-400 hover:bg-gray-700/50 hover:text-white'
            )}
          >
            Settings
          </Link>
        </nav>

        <button
          onClick={handleLogout}
          className="w-full text-sm flex items-center space-x-2 text-gray-400 hover:bg-red-500/20 hover:text-red-400 px-3 py-2 rounded-md"
        >
          <LogOut size={16} />
          <span>Logout</span>
        </button>
      </aside>

      {/* Main content area with sticky header + scrollable body */}
      <main className="flex-1 h-full overflow-hidden flex flex-col">
        {/* Sticky header bar inside main */}
        <header className="shrink-0 sticky top-0 z-40 bg-gray-900 border-b border-gray-800 p-5">
          <h1 className="text-2xl font-bold">{meta.title}</h1>
          {meta.subtitle && (
            <p className="text-gray-400 text-sm">{meta.subtitle}</p>
          )}
        </header>

        {/* Scrollable content */}
        <section className="flex-1 overflow-y-auto p-2">
          {children}
        </section>
      </main>

      <ConsoleLogViewer />
    </div>
  );
}
