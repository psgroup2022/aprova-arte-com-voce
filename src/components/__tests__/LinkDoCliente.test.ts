import { describe, expect, it } from 'vitest';
import { situacaoDoLink } from '@/lib/linkDoCliente';
import { caminhoDaArte } from '@/hooks/usePautaData';

const agora = new Date('2026-12-17T12:00:00Z');

describe('situacaoDoLink', () => {
  it('sem token não há link', () => {
    expect(situacaoDoLink({ id: 'p', token_publico: null }, agora)).toBe('sem_link');
  });
  it('revogado vence qualquer prazo', () => {
    expect(
      situacaoDoLink(
        {
          id: 'p',
          token_publico: 't',
          token_revogado_em: '2026-12-01T00:00:00Z',
          token_expira_em: '2027-01-01T00:00:00Z',
        },
        agora,
      ),
    ).toBe('revogado');
  });
  it('prazo no passado é vencido', () => {
    expect(
      situacaoDoLink(
        { id: 'p', token_publico: 't', token_expira_em: '2026-12-17T11:59:59Z' },
        agora,
      ),
    ).toBe('vencido');
  });
  it('sem prazo continua ativo, como antes da migration', () => {
    expect(situacaoDoLink({ id: 'p', token_publico: 't' }, agora)).toBe('ativo');
  });
});

describe('caminhoDaArte', () => {
  it('tira o caminho da URL pública que o squad grava', () => {
    expect(
      caminhoDaArte('https://x.supabase.co/storage/v1/object/public/pauta-arquivos/run-1/abc.jpg'),
    ).toBe('run-1/abc.jpg');
  });
  it('aceita URL já assinada e ignora a query', () => {
    expect(
      caminhoDaArte(
        'https://x.supabase.co/storage/v1/object/sign/pauta-arquivos/run%201/abc.jpg?token=z',
      ),
    ).toBe('run 1/abc.jpg');
  });
  it('arte fora do bucket não tem caminho', () => {
    expect(caminhoDaArte('https://cdn.exemplo.com/a.jpg')).toBeNull();
    expect(
      caminhoDaArte('https://x.supabase.co/storage/v1/object/public/avatars/a.jpg'),
    ).toBeNull();
  });
});
