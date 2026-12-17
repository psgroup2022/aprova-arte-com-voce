import { Toaster } from '@/components/ui/toaster';
import { Toaster as Sonner } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import ProtectedRoute from '@/components/ProtectedRoute';
import ErrorBoundary from '@/components/ErrorBoundary';
import { lazy, Suspense } from 'react';
const Dashboard = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const VisualizarPauta = lazy(() =>
  import('./pages/VisualizarPauta').then((m) => ({ default: m.VisualizarPauta })),
);
const Auth = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Auth })));
const Equipe = lazy(() => import('./pages/Equipe').then((m) => ({ default: m.Equipe })));
const Configuracoes = lazy(() =>
  import('./pages/Configuracoes').then((m) => ({ default: m.Configuracoes })),
);
const TrocarSenha = lazy(() =>
  import('./pages/TrocarSenha').then((m) => ({ default: m.TrocarSenha })),
);
const AprovacaoPublica = lazy(() =>
  import('./pages/AprovacaoPublica').then((m) => ({ default: m.AprovacaoPublica })),
);
const CriarPauta = lazy(() =>
  import('./pages/CriarPauta').then((m) => ({ default: m.CriarPauta })),
);
const MontarPauta = lazy(() =>
  import('./pages/MontarPauta').then((m) => ({ default: m.MontarPauta })),
);
const Clientes = lazy(() => import('./pages/Clientes').then((m) => ({ default: m.Clientes })));
const PortalCliente = lazy(() =>
  import('./pages/PortalCliente').then((m) => ({ default: m.PortalCliente })),
);
import NotFound from './pages/NotFound';

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <ErrorBoundary>
          <Suspense fallback={<div className="p-6">Carregando...</div>}>
            <Routes>
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <Dashboard />
                  </ProtectedRoute>
                }
              />
              <Route path="/auth" element={<Auth />} />
              {/* Exige login, mas é a única tela que aceita a senha inicial —
                  senão o redirecionamento apontaria para ela mesma. */}
              <Route
                path="/trocar-senha"
                element={
                  <ProtectedRoute permiteSenhaProvisoria>
                    <TrocarSenha />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/equipe"
                element={
                  <ProtectedRoute>
                    <Equipe />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/configuracoes"
                element={
                  <ProtectedRoute>
                    <Configuracoes />
                  </ProtectedRoute>
                }
              />
              {/* A tela do cliente. Sem login: o token do link é a credencial, e
                  cada função do banco confere o token antes de devolver algo. */}
              <Route path="/aprovacao/:token" element={<AprovacaoPublica />} />

              {/* Interna, apesar do nome. Estava fora do ProtectedRoute, marcada
                  como "rota pública para clientes" — mas lê `pautas` direto, e o
                  anônimo recebe "permission denied for table pautas". Para quem
                  não tem login ela nunca abriu nada. Quem aprova é /aprovacao. */}
              <Route
                path="/pauta/:id"
                element={
                  <ProtectedRoute>
                    <VisualizarPauta />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/criar-pauta"
                element={
                  <ProtectedRoute>
                    <CriarPauta />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/montar/:id"
                element={
                  <ProtectedRoute>
                    <MontarPauta />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/clientes"
                element={
                  <ProtectedRoute>
                    <Clientes />
                  </ProtectedRoute>
                }
              />
              {/* O portal de cada cliente: /brb, /vwpp... Fica por último entre
                  as rotas com nome: o React Router prefere o caminho fixo, então
                  /equipe nunca cai aqui, e o banco recusa slug com nome de rota.
                  Sem a chave no `#`, não mostra nada. */}
              <Route path="/:slug" element={<PortalCliente />} />
              {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
