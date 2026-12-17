/** Regras do link do cliente, fora do componente para o fast refresh. */

export interface EstadoDoLink {
  id: string;
  token_publico?: string | null;
  token_expira_em?: string | null;
  token_revogado_em?: string | null;
}

export const PRAZOS = [
  { rotulo: 'Sem prazo', dias: null },
  { rotulo: '7 dias', dias: 7 },
  { rotulo: '30 dias', dias: 30 },
  { rotulo: '60 dias', dias: 60 },
] as const;

export type SituacaoDoLink = 'sem_link' | 'revogado' | 'vencido' | 'ativo';

export const situacaoDoLink = (p: EstadoDoLink, agora = new Date()): SituacaoDoLink => {
  if (!p.token_publico) return 'sem_link';
  if (p.token_revogado_em) return 'revogado';
  if (p.token_expira_em && new Date(p.token_expira_em) <= agora) return 'vencido';
  return 'ativo';
};
