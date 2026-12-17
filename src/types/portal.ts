import type { MarcaCliente } from '@/lib/temasCliente';

/** O que `portal_cliente(slug, chave)` devolve. Contrato com a migration 20261218120000. */
export interface PautaDoPortal {
  titulo: string;
  status: string;
  data_prazo: string | null;
  publicado_em: string | null;
  revisao_enviada_em: string | null;
  link_expira_em: string | null;
  token: string;
  total: number;
  decididas: number;
  capa: string | null;
  capa_caminho: string | null;
}

export interface PortalDoCliente {
  cliente: MarcaCliente & { slug: string };
  pautas: PautaDoPortal[];
}

export type SituacaoPauta = 'revisar' | 'entregue' | 'aprovada' | 'ajustes';

export const situacaoDaPauta = (
  p: Pick<PautaDoPortal, 'status' | 'revisao_enviada_em'>,
): SituacaoPauta => {
  if (p.status === 'aprovada') return 'aprovada';
  if (p.status === 'rejeitada') return 'ajustes';
  if (p.revisao_enviada_em) return 'entregue';
  return 'revisar';
};
