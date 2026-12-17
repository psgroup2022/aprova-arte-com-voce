import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LinkDoCliente } from '@/components/pauta/LinkDoCliente';
import { MontarPautaView, type MontarPautaViewProps } from '../MontarPautaView';
import { assinarArtes, type Cliente, type Peca, type PautaMontagem } from '@/lib/montarPauta';

/**
 * Os dois defeitos do primeiro uso real (17/12):
 *  1. artes quebradas no Montar: o bucket é privado e a tela mostrava a URL
 *     `/object/public/…` gravada no banco;
 *  2. link do cliente "não abre nenhuma pauta": as peças estavam num rascunho
 *     nunca publicado, e nada na tela dizia que o link ainda não abria.
 */

const BASE = 'https://x.supabase.co/storage/v1/object/public/pauta-arquivos';
const peca = (id: string, caminhos: string[]): Peca => ({
  id,
  versao_id: 'v1',
  tipo_material: 'estatico',
  ordem: 0,
  origem_peca_id: 'P01',
  data_postagem: null,
  decisao_status: 'pendente',
  decisao_nota: null,
  decisao_por: null,
  decisao_em: null,
  item_id: 'i1',
  legenda: '',
  hashtags: '',
  artes: caminhos.map((c, i) => ({
    id: `${id}-a${i}`,
    url: `${BASE}/${c}`,
    nome_arquivo: `arte-${i}.jpg`,
    ordem: i,
    tipo: 'imagem',
  })),
});

const clienteQueAssina = (falhar = false) => {
  const createSignedUrls = vi.fn((caminhos: string[], _validade: number) =>
    Promise.resolve(
      falhar
        ? { data: null, error: { message: 'sem permissão' } }
        : {
            data: caminhos.map((c) => ({
              path: c,
              signedUrl: c.includes('sumiu') ? null : `https://x/sign/${c}?token=t`,
              error: c.includes('sumiu') ? 'Object not found' : null,
            })),
            error: null,
          },
    ),
  );
  return {
    client: { storage: { from: () => ({ createSignedUrls }) } } as unknown as Cliente,
    createSignedUrls,
  };
};

describe('assinarArtes', () => {
  it('assina todas as artes numa chamada só, sem repetir caminho', async () => {
    const { client, createSignedUrls } = clienteQueAssina();
    const ativas = [peca('a', ['manual/p/1.jpg', 'manual/p/2.jpg'])];
    const rascunho = [peca('b', ['manual/p/1.jpg']), peca('c', ['manual/p/sumiu.jpg'])];
    const [a, r] = await assinarArtes(client, ativas, rascunho);
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(createSignedUrls.mock.calls[0][0]).toEqual([
      'manual/p/1.jpg',
      'manual/p/2.jpg',
      'manual/p/sumiu.jpg',
    ]);
    expect(a[0].artes.map((x) => x.url)).toEqual([
      'https://x/sign/manual/p/1.jpg?token=t',
      'https://x/sign/manual/p/2.jpg?token=t',
    ]);
    expect(r[0].artes[0].url).toBe('https://x/sign/manual/p/1.jpg?token=t');
    // Objeto que não existe: fica a URL gravada.
    expect(r[1].artes[0].url).toBe(`${BASE}/manual/p/sumiu.jpg`);
    // O resto da peça não muda.
    expect(a[0].artes[0]).toMatchObject({ id: 'a-a0', nome_arquivo: 'arte-0.jpg' });
  });

  it('falhou ou não há artes: devolve como estava', async () => {
    const falha = clienteQueAssina(true);
    const pecas = [peca('a', ['manual/p/1.jpg'])];
    expect(await assinarArtes(falha.client, pecas)).toEqual([pecas]);
    const vazio = clienteQueAssina();
    expect(await assinarArtes(vazio.client, [peca('a', [])])).toEqual([[peca('a', [])]]);
    expect(vazio.createSignedUrls).not.toHaveBeenCalled();
  });
});

const comQuery = (ui: React.ReactNode) =>
  render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

const estadoLink = {
  id: 'p1',
  token_publico: 't'.repeat(48),
  token_expira_em: null,
  token_revogado_em: null,
};

describe('LinkDoCliente', () => {
  it('avisa que o link ainda não abre enquanto nada foi publicado', () => {
    comQuery(<LinkDoCliente pauta={estadoLink} naoPublicada />);
    expect(screen.getByTestId('link-nao-publicado')).toHaveTextContent(
      /O link só abre depois de “Publicar para o cliente”/,
    );
  });

  it('publicada: sem o aviso', () => {
    comQuery(<LinkDoCliente pauta={estadoLink} />);
    expect(screen.queryByTestId('link-nao-publicado')).not.toBeInTheDocument();
  });
});

describe('MontarPautaView · rascunho nunca publicado', () => {
  const pauta: PautaMontagem = {
    id: 'p1',
    titulo: 'jan 2027',
    cliente: 'BRB',
    cliente_id: 'c1',
    descricao: null,
    data_prazo: null,
    status: 'rascunho',
    origem_run_id: null,
    token_publico: 't'.repeat(48),
    token_expira_em: null,
    token_revogado_em: null,
    revisao_enviada_em: null,
    revisao_enviada_por: null,
  };
  const v1 = { id: 'v1', numero_versao: 1, ativa: false, created_at: '2026-12-17' };
  const props = (onPublicar = vi.fn()): MontarPautaViewProps => ({
    pauta,
    versoes: [v1],
    ativa: null,
    modo: { modo: 'editando', versao: v1, rascunho: true },
    pecasEmEdicao: [peca('a', ['manual/p/1.jpg'])],
    pecasAtivas: [],
    apontamentos: [],
    onNovaVersao: vi.fn(),
    onPublicar,
    onNovaPeca: vi.fn(),
    onSalvarPeca: vi.fn(),
    onRemoverPeca: vi.fn(),
    onEnviarArtes: vi.fn(),
    onOrdenarArtes: vi.fn(),
    onRemoverArte: vi.fn(),
    onResolver: vi.fn(),
  });

  it('a faixa diz que o link ainda não abre e traz o botão de publicar', () => {
    const onPublicar = vi.fn();
    render(<MontarPautaView {...props(onPublicar)} />);
    expect(screen.getByTestId('faixa-modo')).toHaveTextContent(/o link dele ainda não abre/);
    fireEvent.click(screen.getByTestId('publicar-na-faixa'));
    expect(onPublicar).toHaveBeenCalledTimes(1);
  });

  it('com versão no ar, a faixa não repete o botão', () => {
    const v2 = { ...v1, id: 'v2', numero_versao: 2 };
    const ativa = { ...v1, ativa: true };
    render(
      <MontarPautaView
        {...props()}
        versoes={[ativa, v2]}
        ativa={ativa}
        modo={{ modo: 'editando', versao: v2, rascunho: true }}
      />,
    );
    expect(screen.queryByTestId('publicar-na-faixa')).not.toBeInTheDocument();
  });
});
