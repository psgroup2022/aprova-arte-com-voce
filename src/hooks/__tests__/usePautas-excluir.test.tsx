import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// Banco de mentira só com o que a exclusão toca: as URLs das artes da pauta,
// as linhas que o DELETE "apaga" (a RLS decide) e o que sobra em uso.
const estado = vi.hoisted(() => ({
  urlsDaPauta: [] as string[],
  apagadas: [] as { id: string }[],
  aindaUsadas: [] as { url: string }[],
  removidos: [] as string[][],
  toasts: [] as { title: string; description: string; variant?: string }[],
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (tabela: string) => ({
      select: () => {
        if (tabela === 'pautas') return { order: () => ({ data: [], error: null }) };
        if (tabela === 'pauta_versoes')
          return {
            eq: () => ({
              data: [
                {
                  blocos_material: [
                    {
                      bloco_itens: [{ bloco_arquivos: estado.urlsDaPauta.map((url) => ({ url })) }],
                    },
                  ],
                },
              ],
              error: null,
            }),
          };
        if (tabela === 'bloco_arquivos')
          return { in: () => ({ data: estado.aindaUsadas, error: null }) };
        throw new Error(`select inesperado em ${tabela}`);
      },
      delete: () => ({
        eq: () => ({ select: () => ({ data: estado.apagadas, error: null }) }),
      }),
    }),
    storage: {
      from: () => ({
        remove: (caminhos: string[]) => {
          estado.removidos.push(caminhos);
          return { data: [], error: null };
        },
      }),
    },
  },
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: (t: (typeof estado.toasts)[number]) => estado.toasts.push(t) }),
}));

import { usePautas, PAUTA_NAO_EXCLUIDA } from '../usePautas';

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
);

const pub = (c: string) => `https://x.supabase.co/storage/v1/object/public/pauta-arquivos/${c}`;

describe('usePautas - excluir pauta', () => {
  beforeEach(() => {
    estado.urlsDaPauta = [pub('run-1/P01.webp'), pub('run-1/P02.webp')];
    estado.apagadas = [{ id: 'p1' }];
    estado.aindaUsadas = [];
    estado.removidos = [];
    estado.toasts = [];
  });

  it('quando a RLS não deixa apagar (conta membro), avisa erro em vez de "excluída"', async () => {
    estado.apagadas = [];
    const { result } = renderHook(() => usePautas(), { wrapper });
    act(() => result.current.deletePauta('p1'));

    await waitFor(() => expect(estado.toasts).toHaveLength(1));
    expect(estado.toasts[0]).toMatchObject({
      title: 'Erro',
      description: PAUTA_NAO_EXCLUIDA,
      variant: 'destructive',
    });
    // e não mexe no storage: a pauta continua usando as artes
    expect(estado.removidos).toEqual([]);
  });

  it('apagou: remove do bucket as artes da pauta, pelo caminho', async () => {
    const { result } = renderHook(() => usePautas(), { wrapper });
    act(() => result.current.deletePauta('p1'));

    await waitFor(() => expect(estado.toasts).toHaveLength(1));
    expect(estado.toasts[0].title).toBe('Sucesso');
    expect(estado.removidos).toEqual([['run-1/P01.webp', 'run-1/P02.webp']]);
  });

  it('não apaga do bucket arte que outra pauta ainda usa', async () => {
    estado.aindaUsadas = [{ url: pub('run-1/P02.webp') }];
    const { result } = renderHook(() => usePautas(), { wrapper });
    act(() => result.current.deletePauta('p1'));

    await waitFor(() => expect(estado.toasts).toHaveLength(1));
    expect(estado.removidos).toEqual([['run-1/P01.webp']]);
  });

  it('URL assinada também vira caminho; repetida vai uma vez só', async () => {
    estado.urlsDaPauta = [
      'https://x.supabase.co/storage/v1/object/sign/pauta-arquivos/manual/a%20b.jpg?token=t',
      pub('manual/a b.jpg'),
    ];
    const { result } = renderHook(() => usePautas(), { wrapper });
    act(() => result.current.deletePauta('p1'));

    await waitFor(() => expect(estado.toasts).toHaveLength(1));
    expect(estado.removidos).toEqual([['manual/a b.jpg']]);
  });
});
