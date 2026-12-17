import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ImportarLote } from '../ImportarLote';
import { MontarPautaView, type MontarPautaViewProps } from '../MontarPautaView';
import { ErroDoLote, type PecaDoLote } from '@/lib/lotePauta';
import type { PautaMontagem, Versao } from '@/lib/montarPauta';

beforeAll(() => {
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:fake-${++n}`);
  URL.revokeObjectURL = vi.fn();
});

const FIXTURE = path.join(__dirname, '../../../lib/__tests__/fixtures/briefing-exemplo.docx');
const bytesDaFixture = () => Promise.resolve(new Uint8Array(readFileSync(FIXTURE)));
const docx = () => new File(['x'], 'Posts redes sociais janeiro.docx');
const png = (nome: string) => new File([new Uint8Array([1])], nome, { type: 'image/png' });
const dezembro = new Date('2026-12-17T12:00:00');

const escolher = (testId: string, arquivos: File[]) =>
  fireEvent.change(screen.getByTestId(testId), { target: { files: arquivos } });

describe('ImportarLote', () => {
  it('lê o docx, mostra a prévia e cria só as peças marcadas', async () => {
    const onCriar = vi.fn((_: PecaDoLote[]) => Promise.resolve());
    render(<ImportarLote referencia={dezembro} onCriar={onCriar} lerArquivo={bytesDaFixture} />);

    escolher('input-docx', [docx()]);
    const previa = await screen.findByTestId('previa-lote');
    expect(
      within(previa).getByText(/Prévia · Posts redes sociais janeiro\.docx/),
    ).toBeInTheDocument();
    expect(screen.getAllByTestId('peca-previa')).toHaveLength(18);
    expect(screen.getByText(/Nada foi gravado ainda/)).toBeInTheDocument();
    expect(screen.getByText('A legenda tem "XX" (dado a preencher).')).toBeInTheDocument();

    // Ajusta a legenda da primeira e desmarca a segunda.
    const primeira = screen.getAllByTestId('peca-previa')[0];
    fireEvent.change(within(primeira).getByLabelText('Legenda'), {
      target: { value: 'Legenda revista.' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Incluir a peça 2' }));

    fireEvent.click(screen.getByRole('button', { name: 'Criar 17 peças' }));
    await waitFor(() => expect(onCriar).toHaveBeenCalledTimes(1));
    const pecas = onCriar.mock.calls[0][0];
    expect(pecas).toHaveLength(17);
    expect(pecas[0].dados).toMatchObject({
      tipo: 'estatico',
      data: '2027-01-04',
      legenda: 'Legenda revista.',
    });
    expect(pecas[1].dados.data).toBe('2027-01-08');
    expect(pecas.filter((p) => p.dados.tipo === 'story')).toHaveLength(2);
    // Criou: a prévia fecha e o painel volta ao começo.
    await waitFor(() => expect(screen.queryByTestId('previa-lote')).not.toBeInTheDocument());
    expect(screen.getByTestId('importar-lote')).toBeInTheDocument();
  });

  it('troca as imagens do docx pelas originais da pasta', async () => {
    render(<ImportarLote referencia={dezembro} onCriar={vi.fn()} lerArquivo={bytesDaFixture} />);
    escolher('input-docx', [docx()]);
    await screen.findByTestId('previa-lote');
    escolher('input-originais', [png('7767-04-01-feed.png'), png('7767-31-01-feed.png')]);
    expect(
      screen.getByText(
        /1 peça\(s\) com a arte original\. Sem peça correspondente: 7767-31-01-feed\.png/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByAltText('7767-04-01-feed.png (slide 1)')).toBeInTheDocument();
  });

  it('várias artes: agrupa pelo nome e deixa a legenda para preencher', async () => {
    const onCriar = vi.fn((_: PecaDoLote[]) => Promise.resolve());
    render(<ImportarLote referencia={dezembro} onCriar={onCriar} />);
    escolher('input-lote-artes', [
      png('job-12-01-feed-2.png'),
      png('job-12-01-feed-1.png'),
      png('job-12-01-story.png'),
      png('job-Previa.jpg'),
    ]);
    expect(await screen.findByText('Prévia · 4 artes')).toBeInTheDocument();
    expect(screen.getAllByTestId('peca-previa')).toHaveLength(2);
    expect(screen.getByText(/job-Previa\.jpg: parece prévia/)).toBeInTheDocument();
    expect(screen.getByText('2 slides')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Criar 2 peças' }));
    await waitFor(() => expect(onCriar).toHaveBeenCalled());
    expect(onCriar.mock.calls[0][0].map((p) => [p.dados.tipo, p.artes.map((a) => a.nome)])).toEqual(
      [
        ['carrossel', ['job-12-01-feed-1.png', 'job-12-01-feed-2.png']],
        ['story', ['job-12-01-story.png']],
      ],
    );
  });

  it('falha no meio: mostra o erro e desmarca as que já entraram', async () => {
    const onCriar = vi.fn(() => Promise.reject(new ErroDoLote('Parou na peça 2 de 18: rede.', 1)));
    render(<ImportarLote referencia={dezembro} onCriar={onCriar} lerArquivo={bytesDaFixture} />);
    escolher('input-docx', [docx()]);
    await screen.findByTestId('previa-lote');
    fireEvent.click(screen.getByRole('button', { name: 'Criar 18 peças' }));
    expect(await screen.findByText('Parou na peça 2 de 18: rede.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Criar 17 peças' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Incluir a peça 1' })).not.toBeChecked();
  });

  it('arquivo que não é docx nem imagem', async () => {
    render(<ImportarLote onCriar={vi.fn()} />);
    fireEvent.drop(screen.getByTestId('importar-lote'), {
      dataTransfer: { files: [new File(['x'], 'planilha.xlsx')], types: ['Files'] },
    });
    expect(await screen.findByText(/Solte o \.docx do briefing ou imagens/)).toBeInTheDocument();
  });

  it('mostra o progresso e trava a prévia enquanto cria', async () => {
    const props = { referencia: dezembro, onCriar: vi.fn(), lerArquivo: bytesDaFixture };
    const { rerender } = render(<ImportarLote {...props} />);
    escolher('input-docx', [docx()]);
    await screen.findByTestId('previa-lote');
    rerender(<ImportarLote {...props} progresso={{ feitas: 2, total: 18 }} />);
    expect(screen.getByText('Criando peça 3 de 18…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Criar 18 peças/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
  });
});

describe('MontarPautaView · várias peças', () => {
  const pauta: PautaMontagem = {
    id: 'p1',
    titulo: 'Redes sociais janeiro',
    cliente: 'Cliente',
    cliente_id: 'c1',
    descricao: null,
    data_prazo: '2027-01-08',
    status: 'rascunho',
    origem_run_id: null,
    token_publico: null,
    token_expira_em: null,
    token_revogado_em: null,
    revisao_enviada_em: null,
    revisao_enviada_por: null,
  };
  const v1: Versao = { id: 'v1', numero_versao: 1, ativa: true, created_at: '2026-12-17' };
  const base: MontarPautaViewProps = {
    pauta,
    versoes: [],
    ativa: null,
    modo: { modo: 'vazia' },
    pecasEmEdicao: [],
    pecasAtivas: [],
    apontamentos: [],
    onNovaVersao: vi.fn(),
    onPublicar: vi.fn(),
    onNovaPeca: vi.fn(),
    onCriarLote: vi.fn(),
    onSalvarPeca: vi.fn(),
    onRemoverPeca: vi.fn(),
    onEnviarArtes: vi.fn(),
    onOrdenarArtes: vi.fn(),
    onRemoverArte: vi.fn(),
    onResolver: vi.fn(),
  };

  it('aparece ao lado do “peça a peça” quando dá para editar', () => {
    render(<MontarPautaView {...base} />);
    expect(screen.getByTestId('importar-lote')).toBeInTheDocument();
    expect(screen.getByTestId('editor-nova-peca')).toBeInTheDocument();
  });

  it('some com a versão travada ou a pauta do squad', () => {
    const { rerender } = render(
      <MontarPautaView
        {...base}
        versoes={[v1]}
        ativa={v1}
        modo={{ modo: 'travada', versao: v1 }}
      />,
    );
    expect(screen.queryByTestId('importar-lote')).not.toBeInTheDocument();
    rerender(<MontarPautaView {...base} modo={{ modo: 'somente_leitura', motivo: 'squad' }} />);
    expect(screen.queryByTestId('importar-lote')).not.toBeInTheDocument();
  });

  it('avisa quando as peças entram direto na versão que o cliente vê', async () => {
    render(
      <MontarPautaView
        {...base}
        versoes={[v1]}
        ativa={v1}
        modo={{ modo: 'editando', versao: v1, rascunho: false }}
      />,
    );
    escolher('input-lote-artes', [png('a-05-01-feed.png')]);
    expect(await screen.findByText(/entram na versão que o cliente já vê/)).toBeInTheDocument();
  });
});
