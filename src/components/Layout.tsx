import React, { useState } from 'react';
import { LogOut, Menu } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useLocation } from 'react-router-dom';
import { AppSidebar } from './AppSidebar';

interface LayoutProps {
  children: React.ReactNode;
}

export const Layout = ({ children }: LayoutProps) => {
  const location = useLocation();
  const isClientView = location.pathname.startsWith('/pauta/');
  const [menuAberto, setMenuAberto] = useState(false);
  const { signOut } = useAuth();

  if (isClientView) {
    return <div className="min-h-screen bg-background">{children}</div>;
  }

  return (
    <div className="min-h-screen bg-background flex">
      <AppSidebar aberta={menuAberto} onFechar={() => setMenuAberto(false)} />
      {menuAberto && (
        <div
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          onClick={() => setMenuAberto(false)}
          aria-hidden="true"
        />
      )}
      <div className="flex-1 min-w-0 md:ml-72">
        {/* Janela estreita: a barra lateral some e o topo fica com menu e Sair. */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b bg-background/95 px-4 py-3 backdrop-blur md:hidden">
          <button
            type="button"
            onClick={() => setMenuAberto(true)}
            aria-label="Abrir menu"
            className="p-2 -ml-2 rounded-md hover:bg-secondary"
          >
            <Menu className="w-5 h-5" />
          </button>
          <img src="/miracheck.svg" alt="MiraCheck" className="h-6 w-auto" />
          <button
            type="button"
            onClick={() => void signOut()}
            className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium hover:bg-secondary"
          >
            <LogOut className="w-4 h-4" />
            Sair
          </button>
        </header>
        <main className="p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
};
