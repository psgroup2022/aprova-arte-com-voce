import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MontarPautaView, type MontarPautaViewProps } from '../MontarPautaView';
import { EditorPeca } from '../EditorPeca';
import { RespostasDoCliente } from '../RespostasDoCliente';
import { CriarPautaForm } from '../CriarPautaForm';
import { PortalClienteView } from '@/components/cliente/PortalClienteView';
import { MolduraDaMarca } from '@/components/cliente/MolduraDaMarca';
import { PortalCliente } from '@/pages/PortalCliente';
import type { Peca, PautaMontagem, Versao } from '@/lib/montarPauta';

beforeAll(() => {
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:fake-${++n}`);
  URL.revokeObjectURL = vi.fn();
});

const pauta: PautaMontagem = {
  id: 'p1',
  titulo: 'Redes sociais janeiro',
  cliente: 'Previdência BRB',
  cliente_id: 'c1',
  descricao: null,
  data_prazo: '2027-01-08',
  status: 'aguardando_aprovacao',
  origem_run_id: null,
  token_publico: 't'.repeat(48),
  token_expira_em: null,
  token_revogado_em: null,
  revisao_enviada_em: null,
  revisao_enviada_por: null,
};

const peca = (over: Partial<Peca> = {}): Peca => ({
  id: 'b1',
  versao_id: 'v1',
  tipo_material: 'carrossel',
  ordem: 0,
  origem_peca_id: 'P01',
  data_postagem: '2027-01-05',
  decisao_status: 'pendente',
  decisao_nota: null,
  decisao_por: null,
  decisao_em: null,
  item_id: 'i1',
  legenda: 'Legenda',
  hashtags: '',
  artes: [
    { id: 'a1', url: 'u1', nome_arquivo: '1.jpg', ordem: 0, tipo: 'imagem' },
    { id: 'a2', url: 'u2', nome_arquivo: '2.jpg', ordem: 1, tipo: 'imagem' },
  ],
  ...over,
});

const v1: Versao = { id: 'v1', numero_versao: 1, ativa: true, created_at: '' };
const v2: Versao = { id: 'v2', numero_versao: 2, ativa: false, created_at: '' };

const noop = () => {};
const props = (over: Partial<MontarPautaViewProps> = {}): MontarPautaViewProps => ({
  pauta,
  versoes: [v1],
  ativa: v1,
  modo: { modo: 'editando', versao: v1, rascunho: false },
  pecasEmEdicao: [peca()],
  pecasAtivas: [peca()],
  apontamentos: [],
  onNovaVersao: noop,
  onPublicar: noop,
  onNovaPeca: noop,
  onSalvarPeca: noop,
  onRemoverPeca: noop,
  onEnviarArtes: noop,
  onOrdenarArtes: noop,
  onRemoverArte: noop,
  onResolver: noop,
  ...over,
});

describe('MontarPautaView', () => {
  it('versão respondida trava a edição e oferece nova versão', () => {
    const onNovaVersao = vi.fn();
    render(<MontarPautaView {...props({ modo: { modo: 'travada', versao: v1 }, onNovaVersao })} />);
    expect(screen.getByTestId('faixa-modo')).toHaveTextContent(/já respondeu à V1/);
    expect(screen.queryByRole('button', { name: /Adicionar peça/ })).toBeNull();
    expect(screen.getByLabelText('Legenda')).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Criar nova versão/ }));
    expect(onNovaVersao).toHaveBeenCalled();
  });

  it('rascunho: avisa o que o cliente vê e publica a V2', () => {
    const onPublicar = vi.fn();
    render(
      <MontarPautaView
        {...props({
          versoes: [v1, v2],
          modo: { modo: 'editando', versao: v2, rascunho: true },
          onPublicar,
        })}
      />,
    );
    expect(screen.getByTestId('faixa-modo')).toHaveTextContent(/O cliente ainda vê a V1/);
    fireEvent.click(screen.getByRole('button', { name: 'Publicar V2' }));
    expect(onPublicar).toHaveBeenCalled();
  });

  it('pauta do squad é só leitura', () => {
    render(
      <MontarPautaView
        {...props({
          pauta: { ...pauta, origem_run_id: 'run-1' },
          modo: { modo: 'somente_leitura', motivo: 'Esta pauta veio do squad.' },
        })}
      />,
    );
    expect(screen.getByTestId('faixa-modo')).toHaveTextContent('veio do squad');
    expect(screen.queryByTestId('zona-artes')).toBeNull();
  });

  it('aba de respostas mostra o que está em aberto', () => {
    render(
      <MontarPautaView
        {...props({
          apontamentos: [
            {
              id: 'c1',
              bloco_id: 'b1',
              arquivo_id: 'a1',
              x: 10,
              y: 20,
              texto: 'Logo maior',
              autor: 'Ana',
              resolvido: false,
              resposta: null,
              criado_em: '2027-01-06T10:00:00Z',
            },
          ],
        })}
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: /Respostas do cliente · 1 em aberto/ }));
    expect(screen.getByText('Logo maior')).toBeInTheDocument();
  });
});

describe('EditorPeca', () => {
  it('peça nova: recebe as artes, reordena e entrega na ordem', () => {
    const onSalvar = vi.fn();
    render(<EditorPeca onSalvar={onSalvar} />);
    const a = new File(['a'], 'a.png', { type: 'image/png' });
    const b = new File(['b'], 'b.png', { type: 'image/png' });
    const pdf = new File(['c'], 'c.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByTestId('input-artes'), { target: { files: [a, b, pdf] } });
    expect(screen.getAllByTestId('slide')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Mover slide 2 para a esquerda' }));
    fireEvent.change(screen.getByLabelText('Legenda'), { target: { value: 'Texto' } });
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar peça' }));

    const [dados, arquivos] = onSalvar.mock.calls[0] as [{ legenda: string }, File[]];
    expect(dados.legenda).toBe('Texto');
    expect(arquivos.map((f) => f.name)).toEqual(['b.png', 'a.png']);
  });

  it('peça existente: arrastar grava a ordem nova', () => {
    const onOrdenar = vi.fn();
    render(<EditorPeca peca={peca()} onSalvar={noop} onOrdenar={onOrdenar} />);
    const [s1, s2] = screen.getAllByTestId('slide');
    fireEvent.dragStart(s2);
    fireEvent.dragOver(s1);
    fireEvent.drop(s1);
    expect(onOrdenar).toHaveBeenCalledWith(['a2', 'a1']);
  });

  it('salvar só liga quando algo mudou e avisa que zera a decisão', () => {
    const onSalvar = vi.fn();
    render(<EditorPeca peca={peca({ decisao_status: 'aprovada' })} onSalvar={onSalvar} />);
    const salvar = screen.getByRole('button', { name: 'Salvar alterações' });
    expect(salvar).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Legenda'), { target: { value: 'Outra' } });
    expect(screen.getByText(/volta esta peça para “aguardando cliente”/)).toBeInTheDocument();
    fireEvent.click(salvar);
    expect(onSalvar).toHaveBeenCalled();
  });
});

describe('RespostasDoCliente', () => {
  it('marca resolvido com resposta', () => {
    const onResolver = vi.fn();
    render(
      <RespostasDoCliente
        pecas={[
          peca({ decisao_status: 'reprovada', decisao_nota: 'Trocar foto', decisao_por: 'Ana' }),
        ]}
        apontamentos={[
          {
            id: 'c1',
            bloco_id: 'b1',
            arquivo_id: 'a1',
            x: 10,
            y: 20,
            texto: 'Logo maior',
            autor: 'Ana',
            resolvido: false,
            resposta: null,
            criado_em: '2027-01-06T10:00:00Z',
          },
        ]}
        entregueEm="2027-01-06T11:00:00Z"
        entreguePor="Ana"
        onResolver={onResolver}
      />,
    );
    expect(screen.getByText('Trocar foto')).toBeInTheDocument();
    expect(screen.getByText(/Revisão entregue por Ana/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Resposta ao apontamento 1'), {
      target: { value: 'Feito na V2' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Marcar resolvido/ }));
    expect(onResolver).toHaveBeenCalledWith('c1', true, 'Feito na V2');
  });
});

describe('CriarPautaForm', () => {
  it('só cria com cliente e título, levando a validade escolhida', () => {
    const onCriar = vi.fn();
    render(
      <MemoryRouter>
        <CriarPautaForm clientes={[{ id: 'c1', nome: 'Previdência BRB' }]} onCriar={onCriar} />
      </MemoryRouter>,
    );
    const criar = screen.getByRole('button', { name: /Criar e adicionar peças/ });
    expect(criar).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Cliente'), { target: { value: 'c1' } });
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Janeiro' } });
    fireEvent.change(screen.getByLabelText('Validade do link'), { target: { value: '7' } });
    fireEvent.click(criar);
    expect(onCriar).toHaveBeenCalledWith(
      expect.objectContaining({
        cliente: { id: 'c1', nome: 'Previdência BRB' },
        titulo: 'Janeiro',
        validadeDias: 7,
      }),
    );
  });
});

describe('Portal do cliente', () => {
  const pautaPortal = (over = {}) => ({
    titulo: 'Janeiro',
    status: 'aguardando_aprovacao',
    data_prazo: '2027-01-08',
    publicado_em: null,
    revisao_enviada_em: null,
    link_expira_em: null,
    token: 'a'.repeat(48),
    total: 5,
    decididas: 2,
    capa: null,
    capa_caminho: null,
    ...over,
  });

  it('separa o que falta revisar do que já foi respondido e abre pelo token', () => {
    const onAbrir = vi.fn();
    render(
      <PortalClienteView
        cliente={{
          nome: 'Previdência BRB',
          logo_url: null,
          tema: 'brb',
          cor_primaria: null,
          cor_secundaria: null,
        }}
        pautas={[
          pautaPortal(),
          pautaPortal({ titulo: 'Dezembro', status: 'aprovada', token: 'b'.repeat(48) }),
        ]}
        onAbrir={onAbrir}
      />,
    );
    const abertas = screen.getByRole('region', { name: /Para revisar \(1\)/ });
    expect(within(abertas).getByText('Janeiro')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /Já respondidas/ })).toHaveTextContent('Dezembro');
    fireEvent.click(within(abertas).getByTestId('pauta-portal'));
    expect(onAbrir).toHaveBeenCalledWith('a'.repeat(48));
  });

  it('moldura aplica o tema BRB (mockup B) e o padrão sem marca (mockup A)', () => {
    const { rerender } = render(
      <MolduraDaMarca
        marca={{
          nome: 'Previdência BRB',
          logo_url: null,
          tema: 'brb',
          cor_primaria: null,
          cor_secundaria: null,
        }}
      >
        x
      </MolduraDaMarca>,
    );
    expect(screen.getByTestId('topo-marca')).toHaveAttribute('data-tema', 'brb');
    expect(screen.getByTestId('topo-marca').parentElement).toHaveClass('sem-italico');
    rerender(<MolduraDaMarca marca={null}>x</MolduraDaMarca>);
    expect(screen.getByTestId('topo-marca')).toHaveAttribute('data-tema', 'padrao');
  });

  it('sem a chave no link, não consulta nada e pede o link completo', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/brb']}>
          <Routes>
            <Route path="/:slug" element={<PortalCliente />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByTestId('portal-negado')).toHaveTextContent('Use o link completo');
  });
});

describe('usePortalCliente', () => {
  it('chave errada e cliente inexistente dão a mesma resposta', async () => {
    const { usePortalCliente } = await import('@/hooks/usePortalCliente');
    const { renderHook } = await import('@testing-library/react');
    const client = { rpc: vi.fn(() => Promise.resolve({ data: null, error: null })) };
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(() => usePortalCliente('brb', 'x'.repeat(48), client as never), {
      wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
    });
    await waitFor(() => expect(result.current.negado).toBe(true));
    expect(client.rpc).toHaveBeenCalledWith('portal_cliente', {
      p_slug: 'brb',
      p_chave: 'x'.repeat(48),
    });
  });
});
