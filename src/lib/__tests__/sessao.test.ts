import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  AVISO_CONTA_SERVICO,
  AVISO_LOGIN_KEY,
  consumirAvisoLogin,
  ehContaDeServico,
  limparSessaoLocal,
  sair,
} from '../sessao';

const CHAVE = 'sb-qinlhrfemcfnufqonhxn-auth-token';

const clienteCom = (signOut: (o: unknown) => Promise<{ error: unknown }>) =>
  ({ auth: { signOut: vi.fn(signOut) } }) as unknown as SupabaseClient & {
    auth: { signOut: ReturnType<typeof vi.fn> };
  };

describe('ehContaDeServico', () => {
  it('reconhece a conta do bot e qualquer bot-*', () => {
    expect(ehContaDeServico('bot-aprovaarte@mirador360.com.br')).toBe(true);
    expect(ehContaDeServico('  BOT-Aprovaarte@Mirador360.com.br ')).toBe(true);
    expect(ehContaDeServico('bot-outro@x.com')).toBe(true);
  });
  it('não pega gente da equipe', () => {
    expect(ehContaDeServico('jean@mirador360.com.br')).toBe(false);
    expect(ehContaDeServico('roberto@mirador360.com.br')).toBe(false);
    expect(ehContaDeServico('')).toBe(false);
    expect(ehContaDeServico(null)).toBe(false);
  });
});

describe('sair', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('encerra só esta sessão (scope local), limpa o localStorage e vai para /auth', async () => {
    localStorage.setItem(CHAVE, '{"access_token":"x"}');
    localStorage.setItem(`${CHAVE}-code-verifier`, 'v');
    localStorage.setItem('outra-coisa', 'fica');
    const cliente = clienteCom(() => Promise.resolve({ error: null }));
    const irPara = vi.fn();

    await sair(cliente, { irPara });

    expect(cliente.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(localStorage.getItem(CHAVE)).toBeNull();
    expect(localStorage.getItem(`${CHAVE}-code-verifier`)).toBeNull();
    expect(localStorage.getItem('outra-coisa')).toBe('fica');
    expect(irPara).toHaveBeenCalledWith('/auth');
  });

  it('com a rede falhando (o supabase-js mantém a sessão), limpa mesmo assim', async () => {
    localStorage.setItem(CHAVE, '{"access_token":"x"}');
    const irPara = vi.fn();
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    await sair(
      clienteCom(() => Promise.resolve({ error: new Error('Failed to fetch') })),
      { irPara },
    );
    expect(localStorage.getItem(CHAVE)).toBeNull();
    expect(irPara).toHaveBeenCalledWith('/auth');

    localStorage.setItem(CHAVE, 'y');
    await sair(
      clienteCom(() => Promise.reject(new Error('offline'))),
      { irPara },
    );
    expect(localStorage.getItem(CHAVE)).toBeNull();
    expect(irPara).toHaveBeenCalledTimes(2);
  });

  it('deixa o aviso para a tela de login, que o lê uma vez só', async () => {
    await sair(
      clienteCom(() => Promise.resolve({ error: null })),
      {
        aviso: AVISO_CONTA_SERVICO,
        irPara: () => {},
      },
    );
    expect(sessionStorage.getItem(AVISO_LOGIN_KEY)).toBe(AVISO_CONTA_SERVICO);
    expect(consumirAvisoLogin()).toBe(AVISO_CONTA_SERVICO);
    expect(consumirAvisoLogin()).toBeNull();
  });

  it('limparSessaoLocal só mexe nas chaves do Supabase', () => {
    localStorage.setItem(CHAVE, 'a');
    localStorage.setItem('sb-outro-projeto-auth-token', 'b');
    localStorage.setItem('tema', 'escuro');
    limparSessaoLocal();
    expect(localStorage.length).toBe(1);
    expect(localStorage.getItem('tema')).toBe('escuro');
  });
});
