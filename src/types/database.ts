export type PautaStatus = 'rascunho' | 'aguardando_aprovacao' | 'aprovada' | 'rejeitada';
export type ArquivoTipo = 'imagem' | 'video' | 'documento';

export interface Cliente {
  id: string;
  nome: string;
  email?: string | null;
  telefone?: string | null;
  empresa?: string | null;
  observacoes?: string | null;
  ativo: boolean;
  criado_por?: string | null;
  created_at: string;
  updated_at: string;
  /** Marca na tela do cliente (migration 20261218120000). */
  logo_url?: string | null;
  cor_primaria?: string | null;
  cor_secundaria?: string | null;
  tema?: string | null;
  /** Endereço do portal: aprova.../<slug>. */
  slug?: string | null;
  portal_chave?: string | null;
  portal_chave_em?: string | null;
}

export interface Pauta {
  id: string;
  titulo: string;
  descricao?: string | null;
  cliente: string;
  data_prazo?: string | null;
  status: PautaStatus;
  observacoes?: string | null;
  criado_por?: string | null;
  aprovado_por?: string | null;
  data_aprovacao?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PautaArquivo {
  id: string;
  pauta_id: string;
  nome_arquivo: string;
  tipo: ArquivoTipo;
  url: string;
  tamanho?: number;
  ordem: number;
  created_at: string;
}

export interface ComentarioPontual {
  id: string;
  pauta_id: string;
  arquivo_id: string;
  x_coordenada: number;
  y_coordenada: number;
  comentario: string;
  resolvido: boolean;
  criado_por?: string | null;
  respondido_por?: string | null;
  resposta?: string | null;
  data_resposta?: string | null;
  created_at: string;
  updated_at: string;
}

export interface HistoricoAprovacao {
  id: string;
  pauta_id: string;
  status_anterior?: PautaStatus;
  status_novo: PautaStatus;
  comentario?: string;
  usuario_id?: string;
  created_at: string;
}

export interface CreatePautaData {
  titulo: string;
  descricao?: string;
  cliente: string;
  data_prazo?: string;
  observacoes?: string;
}

export interface UpdatePautaData {
  titulo?: string;
  descricao?: string;
  cliente?: string;
  data_prazo?: string;
  status?: PautaStatus;
  observacoes?: string;
  aprovado_por?: string;
  data_aprovacao?: string;
}

export interface CreateClienteData {
  nome: string;
  email?: string;
  telefone?: string;
  empresa?: string;
  observacoes?: string;
  criado_por?: string;
}

export interface UpdateClienteData {
  nome?: string;
  email?: string;
  telefone?: string;
  empresa?: string;
  observacoes?: string;
  ativo?: boolean;
}
