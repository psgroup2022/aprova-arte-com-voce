import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase as defaultSupabase } from '@/integrations/supabase/client';
import type { PortalDoCliente } from '@/types/portal';

type Cliente = typeof defaultSupabase;
type Rpc = (
  fn: string,
  args?: Record<string, unknown>,
) => Promise<{ data: unknown; error: unknown }>;

const RENOVAR_MS = 45 * 60 * 1000;

/**
 * O portal do cliente: aprova.../<slug>#<chave>.
 *
 * Sem chave válida a função devolve nulo — a tela não distingue "cliente não
 * existe" de "chave errada", e não deve: quem tenta adivinhar não aprende nada.
 */
export const usePortalCliente = (
  slug: string,
  chave: string,
  client: Cliente = defaultSupabase,
) => {
  const habilitado = Boolean(slug) && chave.length >= 32;

  const consulta = useQuery({
    queryKey: ['portal-cliente', slug, chave],
    enabled: habilitado,
    retry: false,
    queryFn: async (): Promise<PortalDoCliente | null> => {
      const { data, error } = await (client.rpc as unknown as Rpc)('portal_cliente', {
        p_slug: slug,
        p_chave: chave,
      });
      if (error) throw error as Error;
      return (data as PortalDoCliente | null) ?? null;
    },
  });

  // Capas assinadas: mesma Edge Function das artes, pelo slug + chave.
  const temCapas = Boolean(consulta.data?.pautas.some((p) => p.capa_caminho));
  const capas = useQuery({
    queryKey: ['portal-capas', slug, chave],
    enabled: habilitado && temCapas,
    retry: false,
    staleTime: RENOVAR_MS,
    refetchInterval: RENOVAR_MS,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<Record<string, string>> => {
      const functions = (client as { functions?: Cliente['functions'] }).functions;
      if (!functions) return {};
      const r: { data: { urls?: Record<string, string> } | null; error: unknown } =
        await functions.invoke<{ urls?: Record<string, string> }>('artes-assinadas', {
          body: { slug, chave },
        });
      return r.error || !r.data ? {} : (r.data.urls ?? {});
    },
  });

  const portal = consulta.data ?? null;
  const urls = capas.data;
  const pautas = useMemo(
    () => (portal?.pautas ?? []).map((p) => ({ ...p, capa: (urls && urls[p.token]) || p.capa })),
    [portal, urls],
  );

  return {
    semChave: !habilitado,
    carregando: habilitado && consulta.isLoading,
    erro: consulta.error,
    /** Chave errada, revogada ou cliente inexistente — indistinguíveis de propósito. */
    negado: habilitado && !consulta.isLoading && !consulta.isError && portal === null,
    cliente: portal?.cliente ?? null,
    pautas,
  };
};
