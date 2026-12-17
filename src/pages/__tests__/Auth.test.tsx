import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const signIn = vi.fn();
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ signIn, signUp: vi.fn() }),
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: {} } }));
const sair = vi.fn();
vi.mock('@/lib/sessao', async (orig) => ({
  ...(await orig<typeof import('@/lib/sessao')>()),
  sair: (...a: unknown[]) => sair(...a),
}));
const navigate = vi.fn();
vi.mock('react-router-dom', async (orig) => ({
  ...(await orig<typeof import('react-router-dom')>()),
  useNavigate: () => navigate,
}));

import { Auth } from '../Auth';
import { AVISO_CONTA_SERVICO } from '@/lib/sessao';

const entrar = (email: string) => {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'segredo-123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
};

describe('Auth', () => {
  beforeEach(() => {
    signIn.mockReset();
    sair.mockReset();
    navigate.mockReset();
    sessionStorage.clear();
  });

  it('conta do bot: entra, mas sai na hora com o aviso de conta de serviço', async () => {
    signIn.mockResolvedValue({
      data: { user: { email: 'bot-aprovaarte@mirador360.com.br' } },
      error: null,
    });
    render(
      <MemoryRouter>
        <Auth />
      </MemoryRouter>,
    );
    entrar('bot-aprovaarte@mirador360.com.br');

    await waitFor(() => expect(sair).toHaveBeenCalledTimes(1));
    expect(sair.mock.calls[0][1]).toEqual({ aviso: AVISO_CONTA_SERVICO });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('conta da equipe: entra e vai para o painel', async () => {
    signIn.mockResolvedValue({ data: { user: { email: 'jean@mirador360.com.br' } }, error: null });
    render(
      <MemoryRouter>
        <Auth />
      </MemoryRouter>,
    );
    entrar('jean@mirador360.com.br');

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/'));
    expect(sair).not.toHaveBeenCalled();
  });

  it('com ?aviso=conta-servico na URL, mostra o aviso e limpa a URL', () => {
    render(
      <MemoryRouter initialEntries={['/auth?aviso=conta-servico']}>
        <Auth />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('aviso-conta-servico').textContent).toMatch(/conta de serviço/);
    expect(navigate).toHaveBeenCalledWith('/auth', { replace: true });
  });

  it('sem aviso na URL (ou desconhecido), nada de aviso', () => {
    render(
      <MemoryRouter initialEntries={['/auth?aviso=qualquer']}>
        <Auth />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId('aviso-conta-servico')).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
  });
});
