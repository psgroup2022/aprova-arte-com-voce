import { describe, it, expect } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { carregarCapas } from '../capasPautas';

const pub = (c: string) => `https://x.supabase.co/storage/v1/object/public/pauta-arquivos/${c}`;
const arte = (c: string, ordem = 0, tipo = 'imagem') => ({
  url: pub(c),
  tipo,
  ordem,
  created_at: '2026-12-01T00:00:00Z',
});
const peca = (ordem: number, artes: ReturnType<typeof arte>[]) => ({
  ordem,
  bloco_itens: [{ ordem: 0, bloco_arquivos: artes }],
});

const clienteFalso = (versoes: unknown[], assinadosPedidos: string[][]) =>
  ({
    from: () => ({ select: () => ({ in: () => ({ data: versoes, error: null }) }) }),
    storage: {
      from: () => ({
        createSignedUrls: (caminhos: string[]) => {
          assinadosPedidos.push(caminhos);
          return {
            data: caminhos.map((c) => ({
              path: c,
              signedUrl: `https://assinada/${c}`,
              error: null,
            })),
            error: null,
          };
        },
      }),
    },
  }) as unknown as SupabaseClient;

describe('carregarCapas', () => {
  it('primeira imagem de cada peça, na ordem, da versão ativa, assinada num pedido só', async () => {
    const pedidos: string[][] = [];
    const versoes = [
      {
        pauta_id: 'a',
        ativa: false,
        numero_versao: 1,
        blocos_material: [peca(0, [arte('velha.webp')])],
      },
      {
        pauta_id: 'a',
        ativa: true,
        numero_versao: 2,
        blocos_material: [
          peca(1, [arte('P02.webp')]),
          peca(0, [arte('P01-2.webp', 1), arte('P01-1.webp', 0)]),
          peca(2, [arte('video.mp4', 0, 'video')]),
        ],
      },
      { pauta_id: 'b', ativa: true, numero_versao: 1, blocos_material: [] },
    ];
    const capas = await carregarCapas(clienteFalso(versoes, pedidos), ['a', 'b', 'c']);

    expect(capas.a).toEqual({
      miniaturas: ['https://assinada/P01-1.webp', 'https://assinada/P02.webp'],
      total: 2,
    });
    expect(capas.b).toEqual({ miniaturas: [], total: 0 });
    expect(capas.c).toEqual({ miniaturas: [], total: 0 });
    expect(pedidos).toEqual([['P01-1.webp', 'P02.webp']]);
  });

  it('mais de 4 peças: assina só 4 e conta todas', async () => {
    const pedidos: string[][] = [];
    const versoes = [
      {
        pauta_id: 'a',
        ativa: true,
        numero_versao: 1,
        blocos_material: [0, 1, 2, 3, 4, 5].map((i) => peca(i, [arte(`P0${i}.webp`)])),
      },
    ];
    const capas = await carregarCapas(clienteFalso(versoes, pedidos), ['a']);
    expect(capas.a.miniaturas).toHaveLength(4);
    expect(capas.a.total).toBe(6);
    expect(pedidos[0]).toHaveLength(4);
  });

  it('sem versão ativa, usa a mais nova', async () => {
    const pedidos: string[][] = [];
    const versoes = [
      {
        pauta_id: 'a',
        ativa: false,
        numero_versao: 1,
        blocos_material: [peca(0, [arte('v1.webp')])],
      },
      {
        pauta_id: 'a',
        ativa: false,
        numero_versao: 2,
        blocos_material: [peca(0, [arte('v2.webp')])],
      },
    ];
    const capas = await carregarCapas(clienteFalso(versoes, pedidos), ['a']);
    expect(capas.a.miniaturas).toEqual(['https://assinada/v2.webp']);
  });
});
