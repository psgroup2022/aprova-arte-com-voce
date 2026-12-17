import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useMontarPauta } from '../useMontarPauta';
import { ErroDoLote, type PecaDoLote } from '@/lib/lotePauta';
import type { Cliente } from '@/lib/montarPauta';

// O canvas não existe no jsdom: a arte "redimensionada" é a mesma.
vi.mock('@/lib/redimensionarImagem', () => ({
  redimensionarImagem: (b: Blob) => Promise.resolve(b),
  nomeEmJpeg: (n: string) => n.replace(/\.[^.]+$/, '.jpg'),
}));

/** Banco de mentira: pauta vazia, registra o que o lote grava. */
const bancoFalso = ({ falharNaPeca }: { falharNaPeca?: number } = {}) => {
  const gravado: Array<{ tabela: string; op: string; valor: unknown }> = [];
  const rpcs: string[] = [];
  let blocos = 0;
  const resolver = (tabela: string, op: string) => {
    if (tabela === 'pautas' && op === 'select')
      return {
        data: {
          id: 'p1',
          titulo: 'Janeiro',
          cliente: 'Cliente',
          origem_run_id: null,
          data_prazo: null,
          status: 'rascunho',
        },
        error: null,
      };
    if (op === 'select') return { data: [], error: null };
    if (tabela === 'blocos_material' && op === 'insert') {
      blocos++;
      if (blocos === falharNaPeca) return { data: null, error: { message: 'RLS recusou' } };
      return { data: { id: `b${blocos}` }, error: null };
    }
    if (tabela === 'bloco_itens' && op === 'insert')
      return { data: { id: `i${blocos}` }, error: null };
    return { data: null, error: null };
  };
  const from = (tabela: string) => {
    let op = 'select';
    const b: Record<string, unknown> = {};
    const registrar = (o: string) => (valor?: unknown) => {
      op = o;
      gravado.push({ tabela, op: o, valor });
      return b;
    };
    Object.assign(b, {
      select: () => b,
      insert: registrar('insert'),
      update: registrar('update'),
      delete: registrar('delete'),
      eq: () => b,
      in: () => b,
      order: () => b,
      maybeSingle: () => Promise.resolve(resolver(tabela, op)),
      single: () => Promise.resolve(resolver(tabela, op)),
      then: (ok: (v: unknown) => unknown, erro: (e: unknown) => unknown) =>
        Promise.resolve(resolver(tabela, op)).then(ok, erro),
    });
    return b;
  };
  const client = {
    from,
    rpc: (nome: string) => {
      rpcs.push(nome);
      return Promise.resolve({ data: 'v1', error: null });
    },
    storage: {
      from: () => ({
        upload: () => Promise.resolve({ error: null }),
        getPublicUrl: (c: string) => ({ data: { publicUrl: `https://x/${c}` } }),
      }),
    },
  } as unknown as Cliente;
  return { client, gravado, rpcs };
};

const embrulho = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
};

const peca = (data: string, artes: string[] = []): PecaDoLote => ({
  dados: {
    tipo: artes.length > 1 ? 'carrossel' : 'estatico',
    data,
    legenda: `Legenda ${data}`,
    hashtags: '#x',
  },
  artes: artes.map((nome) => ({ nome, blob: new Blob(['x'], { type: 'image/png' }) })),
});

describe('useMontarPauta · criarLote', () => {
  it('cria o rascunho uma vez e as peças em ordem, com P01, P02… e as artes', async () => {
    const banco = bancoFalso();
    const { result } = renderHook(() => useMontarPauta('p1', banco.client), {
      wrapper: embrulho(),
    });
    await waitFor(() => expect(result.current.dados).not.toBeNull());

    await act(() =>
      result.current.criarLote.mutateAsync([
        peca('2027-01-04', ['a.png']),
        peca('2027-01-06', ['b1.png', 'b2.png']),
        peca('2027-01-08'),
      ]),
    );

    expect(banco.rpcs).toEqual(['nova_versao']);
    const blocos = banco.gravado.filter((g) => g.tabela === 'blocos_material' && g.op === 'insert');
    expect(blocos.map((b) => b.valor)).toMatchObject([
      {
        versao_id: 'v1',
        ordem: 0,
        origem_peca_id: 'P01',
        data_postagem: '2027-01-04',
        tipo_material: 'estatico',
      },
      {
        versao_id: 'v1',
        ordem: 1,
        origem_peca_id: 'P02',
        data_postagem: '2027-01-06',
        tipo_material: 'carrossel',
      },
      { versao_id: 'v1', ordem: 2, origem_peca_id: 'P03', data_postagem: '2027-01-08' },
    ]);
    const artes = banco.gravado.filter((g) => g.tabela === 'bloco_arquivos' && g.op === 'insert');
    expect(artes.map((a) => a.valor)).toMatchObject([
      { item_id: 'i1', nome_arquivo: 'a.jpg', ordem: 0 },
      { item_id: 'i2', nome_arquivo: 'b1.jpg', ordem: 0 },
      { item_id: 'i2', nome_arquivo: 'b2.jpg', ordem: 1 },
    ]);
    expect(result.current.progressoLote).toBeNull();
  });

  it('falha no meio: diz quantas entraram', async () => {
    const banco = bancoFalso({ falharNaPeca: 2 });
    const { result } = renderHook(() => useMontarPauta('p1', banco.client), {
      wrapper: embrulho(),
    });
    await waitFor(() => expect(result.current.dados).not.toBeNull());

    let erro: unknown;
    await act(async () => {
      try {
        await result.current.criarLote.mutateAsync([
          peca('2027-01-04'),
          peca('2027-01-06'),
          peca('2027-01-08'),
        ]);
      } catch (e) {
        erro = e;
      }
    });
    expect(erro).toBeInstanceOf(ErroDoLote);
    expect((erro as ErroDoLote).feitas).toBe(1);
    expect((erro as Error).message).toMatch(/Parou na peça 2 de 3: RLS recusou/);
  });
});
