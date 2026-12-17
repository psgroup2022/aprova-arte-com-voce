import { describe, expect, it } from 'vitest';
import {
  acharCliente,
  carregarConteudo,
  coletarRespostas,
  formatarRespostas,
  hashDaPeca,
  lerArgs,
  obterAmbiente,
  obterCredenciais,
  prepararImagem,
  publicarPauta,
  validarManifesto,
  type Manifesto,
  type PecaCarregada,
} from '../../scripts/lib/aprovaarte.mjs';
import { fakeSupabase } from '@/test-utils/fakeSupabase';

const jwt = (role: string) => `h.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.s`;

const manifestoBase = {
  cliente: 'brb',
  titulo: 'Janeiro',
  prazo: '2027-01-08',
  validade_dias: 30,
  pecas: [
    {
      id: 'P01',
      tipo: 'carrossel',
      data: '2027-01-05',
      arquivos: ['a.png', 'b.png'],
      legenda_arquivo: 'p01.txt',
    },
    { id: 'P02', arquivos: ['c.png'], legenda: 'Texto P02' },
  ],
};

describe('validarManifesto', () => {
  it('aceita o manifesto e completa os padrões', () => {
    const { manifesto, erros } = validarManifesto(JSON.stringify(manifestoBase));
    expect(erros).toEqual([]);
    expect(manifesto?.pecas[1]).toMatchObject({
      id: 'P02',
      tipo: 'estatico',
      data: null,
      hashtags: '',
    });
  });

  it('junta todos os erros de uma vez', () => {
    const { manifesto, erros } = validarManifesto({
      titulo: '',
      prazo: '08/01/2027',
      validade_dias: -1,
      pecas: [
        { id: 'P01', tipo: 'video', arquivos: ['a.pdf'], legenda: 'x', legenda_arquivo: 'y.txt' },
        { id: 'P01', data: 'amanhã' },
      ],
    });
    expect(manifesto).toBeNull();
    expect(erros.join('\n')).toMatch(/Falta "cliente"/);
    expect(erros.join('\n')).toMatch(/Falta "titulo"/);
    expect(erros.join('\n')).toMatch(/"prazo" deve ser AAAA-MM-DD/);
    expect(erros.join('\n')).toMatch(/validade_dias/);
    expect(erros.join('\n')).toMatch(/tipo "video" inválido/);
    expect(erros.join('\n')).toMatch(/"a.pdf" não é imagem/);
    expect(erros.join('\n')).toMatch(/"legenda" ou "legenda_arquivo"/);
    expect(erros.join('\n')).toMatch(/id "P01" repetido/);
    expect(erros.join('\n')).toMatch(/pecas\[1\]: "data"/);
  });

  it('JSON quebrado vira erro legível', () => {
    expect(validarManifesto('{').erros[0]).toMatch(/não é JSON válido/);
  });
});

describe('carregarConteudo', () => {
  it('lê a legenda do arquivo e acusa o que falta', async () => {
    const { manifesto } = validarManifesto(manifestoBase);
    const { pecas, erros } = await carregarConteudo(manifesto!, '/job', {
      existe: (c) => Promise.resolve(!c.endsWith('b.png')),
      lerTexto: () => Promise.resolve('  Legenda do arquivo \n'),
    });
    expect(erros).toEqual(['P01: arquivo não encontrado: b.png']);
    expect(pecas[0].legenda).toBe('Legenda do arquivo');
    expect(pecas[0].caminhos).toEqual(['/job/a.png', '/job/b.png']);
  });
});

describe('hashDaPeca', () => {
  const p = { tipo: 'estatico', data: '2027-01-05', legenda: 'oi', hashtags: '' };
  it('estável para o mesmo conteúdo e muda com texto ou bytes', () => {
    const a = hashDaPeca(p, [new Uint8Array([1, 2])]);
    expect(hashDaPeca(p, [new Uint8Array([1, 2])])).toBe(a);
    expect(hashDaPeca({ ...p, legenda: 'oi!' }, [new Uint8Array([1, 2])])).not.toBe(a);
    expect(hashDaPeca(p, [new Uint8Array([1, 3])])).not.toBe(a);
  });
});

describe('obterCredenciais', () => {
  it('usa a senha do ambiente quando houver', () => {
    const c = obterCredenciais({
      env: { APROVAARTE_EMAIL: 'bot@x', APROVAARTE_SENHA: 's' },
      executar: () => {
        throw new Error('não deveria chamar');
      },
      plataforma: 'darwin',
    });
    expect(c).toMatchObject({ email: 'bot@x', senha: 's', origem: 'variável de ambiente' });
  });

  it('lê do Keychain com o serviço e a conta certos', () => {
    const chamadas: string[][] = [];
    const c = obterCredenciais({
      env: { APROVAARTE_EMAIL: 'bot@x' },
      executar: (cmd, args) => {
        chamadas.push([cmd, ...args]);
        return 'do-keychain\n';
      },
      plataforma: 'darwin',
    });
    expect(c.senha).toBe('do-keychain');
    expect(chamadas[0]).toEqual([
      'security',
      'find-generic-password',
      '-s',
      'aprovaarte-bot',
      '-a',
      'bot@x',
      '-w',
    ]);
  });

  it('explica como guardar quando o Keychain não tem a senha', () => {
    expect(() =>
      obterCredenciais({
        env: { APROVAARTE_EMAIL: 'bot@x' },
        executar: () => {
          throw new Error('44');
        },
        plataforma: 'darwin',
      }),
    ).toThrow(/security add-generic-password -s aprovaarte-bot -a bot@x -w/);
  });

  it('exige o e-mail e, fora do macOS, a senha no ambiente', () => {
    expect(() => obterCredenciais({ env: {}, executar: () => '', plataforma: 'darwin' })).toThrow(
      /APROVAARTE_EMAIL/,
    );
    expect(() =>
      obterCredenciais({
        env: { APROVAARTE_EMAIL: 'a@b' },
        executar: () => '',
        plataforma: 'linux',
      }),
    ).toThrow(/APROVAARTE_SENHA/);
  });
});

describe('obterAmbiente', () => {
  it('prefere o ambiente e cai para o .env.production', () => {
    expect(
      obterAmbiente({
        env: {},
        envProducao: {
          VITE_SUPABASE_URL: 'https://p.supabase.co',
          VITE_SUPABASE_ANON_KEY: jwt('anon'),
        },
      }),
    ).toMatchObject({ url: 'https://p.supabase.co', app: 'https://aprova.morpheu.io' });
    expect(
      obterAmbiente({
        env: {
          APROVAARTE_SUPABASE_URL: 'https://e',
          APROVAARTE_SUPABASE_ANON_KEY: jwt('anon'),
          APROVAARTE_URL: 'https://a/',
        },
        envProducao: { VITE_SUPABASE_URL: 'https://p' },
      }),
    ).toMatchObject({ url: 'https://e', app: 'https://a' });
  });

  it('recusa a service_role', () => {
    expect(() =>
      obterAmbiente({
        env: {
          APROVAARTE_SUPABASE_URL: 'https://e',
          APROVAARTE_SUPABASE_ANON_KEY: jwt('service_role'),
        },
      }),
    ).toThrow(/papel "service_role"/);
  });
});

describe('prepararImagem', () => {
  const deps = (largura: number) => {
    const chamadas: string[][] = [];
    return {
      chamadas,
      deps: {
        executar: (cmd: string, args: string[]) => {
          chamadas.push([cmd, ...args]);
          return `pixelWidth: ${largura}\n  pixelHeight: 1000`;
        },
        lerBytes: () => new Uint8Array([9]),
        tmp: '/tmp/x',
        plataforma: 'darwin',
      },
    };
  };

  it('arte grande: JPEG 90 e lado maior 1400 pelo sips', () => {
    const { chamadas, deps: d } = deps(4000);
    const r = prepararImagem('/job/a.png', d);
    expect(r).toMatchObject({ tipo: 'image/jpeg', convertida: true });
    expect(chamadas[1]).toEqual(
      expect.arrayContaining(['format', 'jpeg', 'formatOptions', '90', '-Z', '1400']),
    );
  });

  it('arte pequena não é ampliada', () => {
    const { chamadas, deps: d } = deps(1080);
    prepararImagem('/job/a.png', d);
    expect(chamadas[1]).not.toContain('-Z');
  });

  it('fora do macOS sobe o original', () => {
    const r = prepararImagem('/job/a.png', { ...deps(10).deps, plataforma: 'linux' });
    expect(r).toMatchObject({ tipo: 'image/png', convertida: false });
  });
});

describe('acharCliente', () => {
  const lista = [
    { id: '1', nome: 'Previdência BRB', slug: 'brb' },
    { id: '2', nome: 'VWPP', slug: null },
  ];
  it('pelo endereço ou pelo nome, sem ligar para acento e caixa', () => {
    expect(acharCliente(lista, 'BRB')?.id).toBe('1');
    expect(acharCliente(lista, 'previdencia brb')?.id).toBe('1');
    expect(acharCliente(lista, 'vwpp')?.id).toBe('2');
    expect(acharCliente(lista, 'fsf')).toBeNull();
  });
});

// ── publicar e respostas, contra o Supabase em memória ──────────────────────

const ambiente = { app: 'https://aprova.morpheu.io' };
const preparar = (c: string) => ({
  bytes: new TextEncoder().encode(`bytes:${c}`),
  tipo: 'image/jpeg',
});

const montarBanco = (extra: Record<string, Array<Record<string, unknown>>> = {}) =>
  fakeSupabase(
    {
      clientes: [{ id: 'cli-brb', nome: 'Previdência BRB', slug: 'brb', ativo: true }],
      ...extra,
    },
    {
      renovar_link: ({ p_pauta }, f) => {
        const p = f.tabelas.pautas.find((x) => x.id === p_pauta)!;
        p.token_publico = 't'.repeat(48);
        return p.token_publico;
      },
      ativar_versao: ({ p_versao }, f) => {
        const v = f.tabelas.pauta_versoes.find((x) => x.id === p_versao)!;
        f.tabelas.pauta_versoes
          .filter((x) => x.pauta_id === v.pauta_id)
          .forEach((x) => (x.ativa = false));
        v.ativa = true;
      },
    },
  );

const pecasDe = (m: Manifesto, legendas: Record<string, string> = {}): PecaCarregada[] =>
  m.pecas.map((p) => ({
    ...p,
    legenda: legendas[p.id] ?? p.legenda ?? 'Legenda P01',
    caminhos: p.arquivos.map((a) => `/job/${a}`),
  }));

describe('publicarPauta', () => {
  it('cria a pauta, sobe as artes em manual/, publica e devolve o link', async () => {
    const banco = montarBanco();
    const { manifesto } = validarManifesto(manifestoBase);
    const r = await publicarPauta(banco.client, manifesto!, pecasDe(manifesto!), {
      ambiente,
      preparar,
    });

    const pauta = banco.tabelas.pautas[0];
    expect(pauta).toMatchObject({
      cliente: 'Previdência BRB',
      cliente_id: 'cli-brb',
      criado_por: 'usuario-1',
      data_prazo: '2027-01-08',
    });
    const link = banco.rpcs.find((c) => c.nome === 'renovar_link')!;
    expect(new Date(link.args.p_expira_em as string).getTime()).toBeGreaterThan(
      Date.now() + 29 * 86_400_000,
    );

    expect(banco.tabelas.pauta_versoes).toEqual([
      expect.objectContaining({ numero_versao: 1, ativa: true }),
    ]);
    expect(banco.rpcs.map((c) => c.nome)).toEqual(['renovar_link', 'ativar_versao']);
    expect(
      banco.tabelas.blocos_material.map((b) => [b.origem_peca_id, b.ordem, b.tipo_material]),
    ).toEqual([
      ['P01', 0, 'carrossel'],
      ['P02', 1, 'estatico'],
    ]);
    expect(banco.tabelas.bloco_itens[1].texto_conteudo).toBe('Texto P02');
    expect(banco.tabelas.bloco_arquivos.map((a) => a.ordem)).toEqual([0, 1, 0]);
    expect(
      [...banco.arquivos.keys()].every((k) =>
        k.startsWith(`pauta-arquivos/manual/${pauta.id as string}/`),
      ),
    ).toBe(true);
    expect(r.link).toBe(`https://aprova.morpheu.io/aprovacao/${'t'.repeat(48)}`);
    expect(r.painel).toBe(`https://aprova.morpheu.io/montar/${pauta.id as string}`);
  });

  it('republicar mantém a decisão da peça que não mudou e zera a que mudou', async () => {
    const banco = montarBanco();
    const { manifesto } = validarManifesto(manifestoBase);
    const primeira = await publicarPauta(banco.client, manifesto!, pecasDe(manifesto!), {
      ambiente,
      preparar,
    });

    // cliente respondeu à V1
    for (const b of banco.tabelas.blocos_material) {
      b.decisao_status = b.origem_peca_id === 'P01' ? 'aprovada' : 'reprovada';
      b.decisao_por = 'Ana';
    }
    const arquivosAntes = banco.arquivos.size;

    const r = await publicarPauta(
      banco.client,
      manifesto!,
      pecasDe(manifesto!, { P02: 'Texto P02 corrigido' }),
      { ambiente, preparar, pautaId: primeira.pautaId },
    );
    expect(r.versao).toBe(2);
    const v2 = banco.tabelas.pauta_versoes.find((v) => v.numero_versao === 2)!;
    expect(v2.ativa).toBe(true);
    const daV2 = banco.tabelas.blocos_material.filter((b) => b.versao_id === v2.id);
    expect(daV2.find((b) => b.origem_peca_id === 'P01')).toMatchObject({
      decisao_status: 'aprovada',
      decisao_por: 'Ana',
    });
    expect(daV2.find((b) => b.origem_peca_id === 'P02')?.decisao_status).toBeUndefined();
    // mesmas artes: não sobe de novo
    expect(banco.arquivos.size).toBe(arquivosAntes);
  });

  it('recusa cliente fora do cadastro e pauta do squad', async () => {
    const { manifesto } = validarManifesto({ ...manifestoBase, cliente: 'fsf' });
    await expect(
      publicarPauta(montarBanco().client, manifesto!, pecasDe(manifesto!), { ambiente, preparar }),
    ).rejects.toThrow(/"fsf" não está no cadastro. Disponíveis: brb/);

    const banco = montarBanco({ pautas: [{ id: 'p-squad', origem_run_id: 'run-1' }] });
    const { manifesto: m2 } = validarManifesto(manifestoBase);
    await expect(
      publicarPauta(banco.client, m2!, pecasDe(m2!), { ambiente, preparar, pautaId: 'p-squad' }),
    ).rejects.toThrow(/veio do squad/);
  });
});

describe('coletarRespostas / formatarRespostas', () => {
  it('decisões e apontamentos por peça, com o slide', async () => {
    const banco = fakeSupabase({
      pautas: [
        {
          id: 'p1',
          titulo: 'Janeiro',
          cliente: 'Previdência BRB',
          status: 'rejeitada',
          revisao_enviada_em: '2027-01-06T10:00:00Z',
          revisao_enviada_por: 'Ana',
        },
      ],
      pauta_versoes: [{ id: 'v1', pauta_id: 'p1', numero_versao: 2, ativa: true }],
      blocos_material: [
        {
          id: 'b1',
          versao_id: 'v1',
          origem_peca_id: 'P01',
          tipo_material: 'carrossel',
          ordem: 0,
          decisao_status: 'reprovada',
          decisao_nota: 'Trocar foto',
          decisao_por: 'Ana',
        },
        {
          id: 'b2',
          versao_id: 'v1',
          origem_peca_id: 'P02',
          tipo_material: 'estatico',
          ordem: 1,
          decisao_status: 'aprovada',
          decisao_por: 'Ana',
        },
      ],
      bloco_itens: [{ id: 'i1', bloco_id: 'b1', ordem: 0, texto_conteudo: 'Leg' }],
      bloco_arquivos: [
        { id: 'a1', item_id: 'i1', nome_arquivo: 'p01-1.jpg', ordem: 0 },
        { id: 'a2', item_id: 'i1', nome_arquivo: 'p01-2.jpg', ordem: 1 },
      ],
      comentarios_pontuais: [
        {
          bloco_id: 'b1',
          arquivo_id: 'a2',
          x_coordenada: 40,
          y_coordenada: 60,
          comentario: 'Logo maior',
          autor_nome: 'Ana',
          resolvido: false,
          resposta: null,
          created_at: '2027-01-06T09:00:00Z',
        },
      ],
    });
    const r = await coletarRespostas(banco.client, 'p1');
    expect(r.versao).toBe(2);
    expect(r.pecas[0].apontamentos[0]).toMatchObject({
      slide: 2,
      arquivo: 'p01-2.jpg',
      x: 40,
      y: 60,
    });

    const texto = formatarRespostas(r);
    expect(texto).toContain('Janeiro — Previdência BRB — V2 — revisão entregue por Ana');
    expect(texto).toContain('P01 (carrossel): PEDIU AJUSTE — Ana');
    expect(texto).toContain('  Motivo: Trocar foto');
    expect(texto).toContain('  1. (slide 2, x 40%, y 60%) Logo maior — Ana');
    expect(texto).toContain('P02 (estatico): APROVADA');
  });
});

describe('lerArgs', () => {
  it('posicionais, opções com valor e flags', () => {
    expect(lerArgs(['pasta', '--pauta', 'id1', '--dry-run', '--json'])).toEqual({
      pos: ['pasta'],
      op: { pauta: 'id1', 'dry-run': true, json: true },
    });
  });
});
