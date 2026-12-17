import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Users2,
  Settings,
  ChevronRight,
  Building2,
  LogOut,
  X,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { useProfile } from '@/hooks/useProfile';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

const navigation = [
  { name: 'Dashboard', href: '/', icon: LayoutDashboard },
  { name: 'Clientes', href: '/clientes', icon: Building2 },
  { name: 'Equipe', href: '/equipe', icon: Users2 },
  { name: 'Configurações', href: '/configuracoes', icon: Settings },
];

const iniciais = (nome: string) =>
  nome
    .split(' ')
    .map((parte) => parte[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

interface AppSidebarProps {
  /** Janela estreita: a barra vira gaveta, aberta pelo botão de menu do topo. */
  aberta?: boolean;
  onFechar?: () => void;
}

export const AppSidebar = ({ aberta = false, onFechar }: AppSidebarProps) => {
  const location = useLocation();
  const { user, signOut } = useAuth();
  // Nome e papel vinham escritos no código — "Jean Carlo / Administrador" para
  // quem quer que estivesse logado. Agora vêm do perfil de quem está logado.
  const { perfil, isAdmin } = useProfile();

  return (
    <div
      data-testid="barra-lateral"
      className={`fixed left-0 top-0 h-full w-72 bg-sidebar flex-col z-40 border-r border-sidebar-border md:flex ${
        aberta ? 'flex shadow-xl' : 'hidden'
      }`}
    >
      {/* A marca da barra lateral. Ela aparece em toda tela logada, então é
          aqui que o nome se estabelece — trocar só o título do Dashboard
          deixava "AprovaArte" visível em Equipe e Configurações. */}
      <div className="relative p-6 border-b border-sidebar-border">
        {onFechar && (
          <button
            type="button"
            onClick={onFechar}
            aria-label="Fechar menu"
            className="absolute right-4 top-4 p-1 rounded-md text-sidebar-foreground hover:bg-sidebar-accent md:hidden"
          >
            <X className="w-5 h-5" />
          </button>
        )}
        <img src="/miracheck.svg" alt="MiraCheck" className="h-7 w-auto" />
        <p className="text-sidebar-foreground text-xs font-medium mt-2">Aprovação de conteúdo</p>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-4 py-6 space-y-1.5 overflow-y-auto">
        <p className="text-sidebar-foreground text-xs font-semibold uppercase tracking-wider px-3 mb-4">
          Menu Principal
        </p>
        {navigation.map((item) => {
          const isActive = location.pathname === item.href;
          const Icon = item.icon;

          return (
            <Link
              key={item.name}
              to={item.href}
              onClick={onFechar}
              className={`group relative flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-200 ${
                isActive
                  ? 'bg-sidebar-primary/10 text-sidebar-primary font-medium before:absolute before:left-0 before:top-1 before:bottom-1 before:w-0.5 before:rounded-sm before:bg-sidebar-primary'
                  : 'text-sidebar-foreground hover:text-sidebar-accent-foreground hover:bg-sidebar-accent'
              }`}
            >
              <div
                className={`p-1.5 rounded-lg transition-colors ${
                  isActive
                    ? 'text-sidebar-primary'
                    : 'text-sidebar-foreground group-hover:text-sidebar-primary'
                }`}
              >
                <Icon className="h-4.5 w-4.5" />
              </div>
              <span className="text-sm font-medium flex-1">{item.name}</span>
              {isActive && <ChevronRight className="w-4 h-4 text-sidebar-primary" />}
            </Link>
          );
        })}
      </nav>

      {/* Quem está logado e o Sair, sempre à vista no rodapé da barra. */}
      <div className="p-4 border-t border-sidebar-border space-y-2">
        <div className="flex items-center gap-3 p-3 rounded-xl bg-sidebar-accent/50">
          <Avatar className="w-10 h-10 rounded-xl shadow-md">
            <AvatarImage src={perfil?.avatar_url || undefined} alt="" className="rounded-xl" />
            <AvatarFallback className="rounded-xl bg-sidebar-primary text-sm font-bold text-sidebar-primary-foreground">
              {perfil ? iniciais(perfil.nome) : '—'}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-sidebar-accent-foreground truncate">
              {perfil?.nome ?? 'Carregando...'}
            </p>
            <p
              className="text-xs text-sidebar-foreground truncate"
              title={user?.email ?? undefined}
            >
              {user?.email ?? ''}
            </p>
            <p className="text-xs text-sidebar-foreground">
              {perfil ? (isAdmin ? 'Administrador' : 'Membro') : ''}
            </p>
          </div>
        </div>
        <Button
          variant="outline"
          className="w-full justify-start gap-2"
          onClick={() => void signOut()}
        >
          <LogOut className="w-4 h-4" />
          Sair
        </Button>
      </div>
    </div>
  );
};
