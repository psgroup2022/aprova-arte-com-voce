import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const signOut = vi.fn();
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { email: 'jean@mirador360.com.br' }, loading: false, signOut }),
}));
vi.mock('@/hooks/useProfile', () => ({
  useProfile: () => ({
    perfil: { nome: 'Jean', avatar_url: null, papel: 'admin' },
    isAdmin: true,
  }),
}));

import { Layout } from '../Layout';

const montar = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <Layout>
        <p>conteúdo</p>
      </Layout>
    </MemoryRouter>,
  );

describe('Layout: Sair', () => {
  beforeEach(() => signOut.mockReset());

  it('tem Sair no rodapé da barra lateral e no topo da janela estreita', () => {
    montar();
    const botoes = screen.getAllByRole('button', { name: /sair/i });
    expect(botoes).toHaveLength(2);
    fireEvent.click(botoes[0]);
    fireEvent.click(botoes[1]);
    expect(signOut).toHaveBeenCalledTimes(2);
  });

  it('mostra com que conta a pessoa entrou', () => {
    montar();
    expect(screen.getByText('jean@mirador360.com.br')).toBeTruthy();
    expect(screen.getByText('Administrador')).toBeTruthy();
  });

  it('janela estreita: o menu abre a barra lateral como gaveta e fecha', () => {
    montar();
    const barra = screen.getByTestId('barra-lateral');
    expect(barra.className).toContain('hidden');
    fireEvent.click(screen.getByLabelText('Abrir menu'));
    expect(barra.className).not.toMatch(/(^|\s)hidden(\s|$)/);
    fireEvent.click(screen.getByLabelText('Fechar menu'));
    expect(barra.className).toMatch(/(^|\s)hidden(\s|$)/);
  });
});
