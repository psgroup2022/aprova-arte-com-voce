import { describe, expect, it } from 'vitest';
import { contraste, estiloDoTema, hexParaHsl, resolverTema, tintaSobre } from '../temasCliente';
import { dimensoesAlvo, nomeEmJpeg, redimensionarImagem } from '../redimensionarImagem';
import {
  adicionarArtes,
  adicionarPeca,
  atualizarPeca,
  criarPauta,
  expiraEm,
  modoDeEdicao,
  mover,
  paraPeca,
  proximoIdDePeca,
  reordenarArtes,
  type Versao,
} from '../montarPauta';
import {
  chaveDoFragmento,
  linkDoPortal,
  salvarCliente,
  slugValido,
  sugerirSlug,
} from '../clientes';
import { situacaoDaPauta } from '@/types/portal';
import { fakeSupabase } from '@/test-utils/fakeSupabase';
import type { SupabaseClient } from '@supabase/supabase-js';

describe('temasCliente', () => {
  it('sem marca: tema padrão (mockup A)', () => {
    const t = resolverTema(null);
    expect(t.id).toBe('padrao');
    expect(t.semItalico).toBe(false);
  });

  it('BRB: mockup B, sem itálico, topo na cor primária', () => {
    const t = resolverTema({
      nome: 'BRB',
      logo_url: null,
      tema: 'brb',
      cor_primaria: null,
      cor_secundaria: null,
    });
    expect(t).toMatchObject({
      id: 'brb',
      primaria: '#0047BB',
      secundaria: '#00A3E0',
      topoFundo: '#0047BB',
      semItalico: true,
    });
    expect(t.fonte).toMatch(/^'Product Sans'/);
    expect(t.topoTinta).toBe('#FFFFFF');
  });

  it('cores do cadastro sobrepõem as do tema; cor inválida é ignorada', () => {
    const t = resolverTema({
      nome: 'X',
      logo_url: null,
      tema: 'brb',
      cor_primaria: '#112233',
      cor_secundaria: 'azul',
    });
    expect(t.primaria).toBe('#112233');
    expect(t.secundaria).toBe('#00A3E0');
  });

  it('tema desconhecido cai no padrão', () => {
    expect(
      resolverTema({
        nome: 'X',
        logo_url: null,
        tema: 'neon',
        cor_primaria: null,
        cor_secundaria: null,
      }).id,
    ).toBe('padrao');
  });

  it('converte para as variáveis HSL do Tailwind', () => {
    expect(hexParaHsl('#FFFFFF')).toBe('0 0% 100%');
    expect(hexParaHsl('#0047BB')).toBe('217 100% 37%');
    const estilo = estiloDoTema(resolverTema(null)) as Record<string, string>;
    expect(estilo['--primary']).toBe(hexParaHsl('#AB4A1C'));
  });

  it('botões dos dois temas passam AA com o texto escolhido', () => {
    for (const cor of ['#AB4A1C', '#0047BB'])
      expect(contraste(cor, tintaSobre(cor))).toBeGreaterThanOrEqual(4.5);
    expect(tintaSobre('#FFE600')).toBe('#14110F');
  });
});

describe('redimensionarImagem', () => {
  it('lado maior até 1400, sem ampliar', () => {
    expect(dimensoesAlvo(4000, 5000)).toEqual({ largura: 1120, altura: 1400 });
    expect(dimensoesAlvo(1080, 1350)).toEqual({ largura: 1080, altura: 1350 });
  });

  it('desenha em fundo branco e exporta JPEG 90', async () => {
    const ops: string[] = [];
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({
        set fillStyle(v: string) {
          ops.push(`fill:${v}`);
        },
        fillRect: () => ops.push('fillRect'),
        drawImage: (_: unknown, __: number, ___: number, w: number, h: number) =>
          ops.push(`draw:${w}x${h}`),
      }),
      toBlob: (cb: (b: Blob) => void, tipo: string, q: number) => {
        ops.push(`blob:${tipo}:${q}`);
        cb(new Blob(['x'], { type: tipo }));
      },
    };
    const blob = await redimensionarImagem(new Blob(['png']), {
      criarBitmap: () => Promise.resolve({ width: 2800, height: 2800 }),
      criarCanvas: () => canvas as unknown as HTMLCanvasElement,
    });
    expect(blob.type).toBe('image/jpeg');
    expect(ops).toEqual(['fill:#FFFFFF', 'fillRect', 'draw:1400x1400', 'blob:image/jpeg:0.9']);
  });

  it('nome final em .jpg', () => {
    expect(nomeEmJpeg('P01 card.PNG')).toBe('P01 card.jpg');
    expect(nomeEmJpeg('.png')).toBe('arte.jpg');
  });
});

const v = (numero: number, ativa: boolean): Versao => ({
  id: `v${numero}`,
  numero_versao: numero,
  ativa,
  created_at: '',
});

describe('modoDeEdicao', () => {
  it('pauta do squad é só leitura', () => {
    expect(modoDeEdicao({ origem_run_id: 'run' }, [v(1, true)], false).modo).toBe(
      'somente_leitura',
    );
  });
  it('sem versão: vazia', () => {
    expect(modoDeEdicao({ origem_run_id: null }, [], false).modo).toBe('vazia');
  });
  it('ativa sem resposta: edita no lugar', () => {
    expect(modoDeEdicao({ origem_run_id: null }, [v(1, true)], false)).toMatchObject({
      modo: 'editando',
      rascunho: false,
    });
  });
  it('ativa respondida: trava', () => {
    expect(modoDeEdicao({ origem_run_id: null }, [v(1, true)], true).modo).toBe('travada');
  });
  it('rascunho mais novo que a ativa: edita o rascunho', () => {
    const m = modoDeEdicao({ origem_run_id: null }, [v(1, true), v(2, false)], true);
    expect(m).toMatchObject({ modo: 'editando', rascunho: true, versao: { id: 'v2' } });
  });
  it('versão anterior inativa não conta como rascunho', () => {
    expect(modoDeEdicao({ origem_run_id: null }, [v(1, false), v(2, true)], true).modo).toBe(
      'travada',
    );
  });
});

describe('montarPauta: utilitários', () => {
  it('próximo id de peça', () => {
    expect(proximoIdDePeca([])).toBe('P01');
    expect(proximoIdDePeca(['P01', 'P07', null, 'X'])).toBe('P08');
  });
  it('mover na lista', () => {
    expect(mover(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(mover(['a', 'b'], 0, 5)).toEqual(['a', 'b']);
  });
  it('expiraEm', () => {
    expect(expiraEm(null)).toBeNull();
    expect(expiraEm(1, 0)).toBe(new Date(86_400_000).toISOString());
  });
  it('paraPeca junta as artes de todos os itens na ordem', () => {
    const p = paraPeca({
      id: 'b',
      versao_id: 'v',
      tipo_material: 'carrossel',
      ordem: 0,
      origem_peca_id: 'P01',
      data_postagem: null,
      decisao_status: 'pendente',
      decisao_nota: null,
      decisao_por: null,
      decisao_em: null,
      bloco_itens: [
        {
          id: 'i2',
          ordem: 1,
          texto_conteudo: null,
          hashtags: null,
          bloco_arquivos: [{ id: 'z', url: 'u3', nome_arquivo: '3', ordem: 0, tipo: 'imagem' }],
        },
        {
          id: 'i1',
          ordem: 0,
          texto_conteudo: 'Leg',
          hashtags: '#h',
          bloco_arquivos: [
            { id: 'y', url: 'u2', nome_arquivo: '2', ordem: 1, tipo: 'imagem' },
            { id: 'x', url: 'u1', nome_arquivo: '1', ordem: 0, tipo: 'imagem' },
          ],
        },
      ],
    });
    expect(p.legenda).toBe('Leg');
    expect(p.item_id).toBe('i1');
    expect(p.artes.map((a) => a.url)).toEqual(['u1', 'u2', 'u3']);
  });
});

describe('montarPauta: banco', () => {
  const banco = () => fakeSupabase({}, { renovar_link: () => 'tok'.padEnd(48, 'x') });

  it('criarPauta grava cliente_id, rascunho e gera o link com validade', async () => {
    const b = banco();
    const r = await criarPauta(b.client as SupabaseClient, {
      cliente: { id: 'c1', nome: 'Previdência BRB' },
      titulo: '  Janeiro ',
      prazo: '2027-01-08',
      validadeDias: 7,
    });
    expect(b.tabelas.pautas[0]).toMatchObject({
      titulo: 'Janeiro',
      cliente_id: 'c1',
      cliente: 'Previdência BRB',
      status: 'rascunho',
    });
    expect(b.rpcs[0]).toMatchObject({ nome: 'renovar_link', args: { p_pauta: r.id } });
    expect(b.rpcs[0].args.p_expira_em).not.toBeNull();
  });

  it('criarPauta recusa título vazio', async () => {
    await expect(
      criarPauta(banco().client as SupabaseClient, {
        cliente: { id: 'c', nome: 'c' },
        titulo: ' ',
      }),
    ).rejects.toThrow(/título/);
  });

  it('peça nova: bloco + item; artes em manual/ com ordem; mexer zera a decisão', async () => {
    const b = banco();
    const c = b.client as SupabaseClient;
    const { blocoId, itemId } = await adicionarPeca(c, 'v1', [], {
      tipo: 'carrossel',
      data: '2027-01-05',
      legenda: ' Oi ',
      hashtags: '',
    });
    expect(b.tabelas.blocos_material[0]).toMatchObject({
      origem_peca_id: 'P01',
      ordem: 0,
      status: 'enviado_aprovacao',
    });
    expect(b.tabelas.bloco_itens[0]).toMatchObject({ texto_conteudo: 'Oi', hashtags: null });

    b.tabelas.blocos_material[0].decisao_status = 'aprovada';
    await adicionarArtes(c, 'pauta-1', { id: blocoId, item_id: itemId, artes: [] }, itemId, [
      { blob: new Blob(['1']), nome: '1.jpg' },
      { blob: new Blob(['2']), nome: '2.jpg' },
    ]);
    expect(b.tabelas.bloco_arquivos.map((a) => a.ordem)).toEqual([0, 1]);
    expect(
      [...b.arquivos.keys()].every((k) => k.startsWith('pauta-arquivos/manual/pauta-1/')),
    ).toBe(true);
    expect(b.tabelas.blocos_material[0].decisao_status).toBe('pendente');

    const ids = b.tabelas.bloco_arquivos.map((a) => a.id as string);
    await reordenarArtes(c, blocoId, [ids[1], ids[0]]);
    expect(b.tabelas.bloco_arquivos.map((a) => [a.id, a.ordem])).toEqual([
      [ids[0], 1],
      [ids[1], 0],
    ]);
  });

  it('atualizarPeca troca texto e zera a decisão', async () => {
    const b = fakeSupabase({
      blocos_material: [{ id: 'b1', decisao_status: 'reprovada', decisao_nota: 'x' }],
      bloco_itens: [{ id: 'i1', bloco_id: 'b1', texto_conteudo: 'velho' }],
    });
    await atualizarPeca(
      b.client as SupabaseClient,
      paraPeca({
        id: 'b1',
        versao_id: 'v',
        tipo_material: 'estatico',
        ordem: 0,
        origem_peca_id: 'P01',
        data_postagem: null,
        decisao_status: 'reprovada',
        decisao_nota: 'x',
        decisao_por: null,
        decisao_em: null,
        bloco_itens: [
          { id: 'i1', ordem: 0, texto_conteudo: 'velho', hashtags: null, bloco_arquivos: [] },
        ],
      }),
      { tipo: 'story', data: null, legenda: 'novo', hashtags: '#a' },
    );
    expect(b.tabelas.blocos_material[0]).toMatchObject({
      tipo_material: 'story',
      decisao_status: 'pendente',
      decisao_nota: null,
    });
    expect(b.tabelas.bloco_itens[0]).toMatchObject({ texto_conteudo: 'novo', hashtags: '#a' });
  });
});

describe('clientes e portal', () => {
  it('slug: formato e nomes reservados', () => {
    expect(slugValido('brb')).toBe(true);
    expect(slugValido('previdencia-brb')).toBe(true);
    expect(slugValido('BRB')).toBe(false);
    expect(slugValido('b')).toBe(false);
    expect(slugValido('equipe')).toBe(false);
    expect(slugValido('montar')).toBe(false);
  });
  it('sugere slug a partir do nome', () => {
    expect(sugerirSlug('Previdência BRB')).toBe('previdencia-brb');
    expect(sugerirSlug('  FUSESC!! ')).toBe('fusesc');
  });
  it('link e chave no fragmento', () => {
    expect(linkDoPortal('https://aprova.morpheu.io/', 'brb', 'abc')).toBe(
      'https://aprova.morpheu.io/brb#abc',
    );
    expect(chaveDoFragmento('#abc')).toBe('abc');
    expect(chaveDoFragmento('#k=xyz')).toBe('xyz');
    expect(chaveDoFragmento('')).toBe('');
  });
  it('salvarCliente valida antes de ir ao banco', async () => {
    const b = fakeSupabase();
    const base = {
      nome: 'BRB',
      tema: 'brb' as const,
      cor_primaria: null,
      cor_secundaria: null,
      logo_url: null,
    };
    await expect(
      salvarCliente(b.client as SupabaseClient, { ...base, slug: 'Equipe' }),
    ).rejects.toThrow(/Endereço inválido/);
    const c = await salvarCliente(b.client as SupabaseClient, { ...base, slug: 'brb' });
    expect(c).toMatchObject({ nome: 'BRB', slug: 'brb', tema: 'brb' });
  });
  it('situação da pauta no portal', () => {
    expect(situacaoDaPauta({ status: 'aguardando_aprovacao', revisao_enviada_em: null })).toBe(
      'revisar',
    );
    expect(situacaoDaPauta({ status: 'aguardando_aprovacao', revisao_enviada_em: 'x' })).toBe(
      'entregue',
    );
    expect(situacaoDaPauta({ status: 'aprovada', revisao_enviada_em: 'x' })).toBe('aprovada');
    expect(situacaoDaPauta({ status: 'rejeitada', revisao_enviada_em: 'x' })).toBe('ajustes');
  });
});
