import { describe, expect, it } from 'vitest';
import { deveAvisar, montarAviso } from '../../supabase/functions/aviso-revisao/mensagem.ts';

const base = {
  pautaId: 'a0000000-0000-0000-0000-000000000001',
  titulo: 'Janeiro',
  cliente: 'Previdência BRB',
  por: 'Ana',
  aprovadas: 3,
  ajustes: 0,
  apontamentos: 0,
};

describe('aviso de revisão entregue', () => {
  it('tudo aprovado', () => {
    const a = montarAviso(base, 'https://aprova.morpheu.io/');
    expect(a.text).toContain('Ana entregou a revisão de "Janeiro"');
    expect(a.text).toContain('aprovou as 3 peças');
    expect(a.link).toBe('https://aprova.morpheu.io/montar/a0000000-0000-0000-0000-000000000001');
    // Slack/Chat leem `text`, Discord lê `content`.
    expect(a.content).toBe(a.text);
  });

  it('com ajustes e apontamentos', () => {
    const a = montarAviso(
      { ...base, aprovadas: 2, ajustes: 1, apontamentos: 4, por: null },
      'https://x',
    );
    expect(a.text).toContain('o cliente entregou');
    expect(a.text).toContain('aprovou 2 e pediu ajuste em 1 de 3 peças (4 apontamento(s) na arte)');
  });

  it('só avisa na passagem para entregue', () => {
    expect(deveAvisar(null, '2026-12-18T10:00:00Z')).toBe(true);
    expect(deveAvisar('2026-12-18T10:00:00Z', '2026-12-18T11:00:00Z')).toBe(false);
    expect(deveAvisar('2026-12-18T10:00:00Z', null)).toBe(false);
  });
});
