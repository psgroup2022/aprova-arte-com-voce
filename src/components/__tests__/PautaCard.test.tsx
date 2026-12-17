import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PautaCard } from '../PautaCard';

const base = {
  id: 'p1',
  titulo: 'Novembro 2026',
  prazo: '',
  status: 'aguardando_aprovacao' as const,
  imagens: [] as string[],
  cliente: 'vwpp',
};

const abrirMenu = () => fireEvent.keyDown(screen.getByLabelText('Mais ações'), { key: 'Enter' });

describe('PautaCard', () => {
  it('admin: menu → Excluir pauta → Excluir chama onDelete e fecha tudo', async () => {
    const onDelete = vi.fn();
    render(
      <MemoryRouter>
        <PautaCard pauta={base} onDelete={onDelete} />
      </MemoryRouter>,
    );
    abrirMenu();
    fireEvent.click(await screen.findByText('Excluir pauta'));
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir' }));

    await waitFor(() => expect(onDelete).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.queryByText('Excluir pauta')).toBeNull();
  });

  it('cancelar não exclui', async () => {
    const onDelete = vi.fn();
    render(
      <MemoryRouter>
        <PautaCard pauta={base} onDelete={onDelete} />
      </MemoryRouter>,
    );
    abrirMenu();
    fireEvent.click(await screen.findByText('Excluir pauta'));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('sem onDelete (quem não é admin): menu só tem Editar', async () => {
    render(
      <MemoryRouter>
        <PautaCard pauta={base} />
      </MemoryRouter>,
    );
    abrirMenu();
    expect(await screen.findByText('Editar pauta')).toBeTruthy();
    expect(screen.queryByText('Excluir pauta')).toBeNull();
  });

  it('mostra as miniaturas recebidas e o "+N" das peças que sobram', () => {
    render(
      <MemoryRouter>
        <PautaCard
          pauta={{
            ...base,
            imagens: [
              'https://assinada/1',
              'https://assinada/2',
              'https://assinada/3',
              'https://assinada/4',
            ],
            totalArtes: 7,
          }}
        />
      </MemoryRouter>,
    );
    const imgs = screen.getAllByRole('img');
    expect(imgs.map((i) => i.getAttribute('src'))).toEqual([
      'https://assinada/1',
      'https://assinada/2',
      'https://assinada/3',
      'https://assinada/4',
    ]);
    expect(screen.getByText('+3')).toBeTruthy();
    expect(screen.queryByText('Nenhuma arte adicionada')).toBeNull();
  });
});
