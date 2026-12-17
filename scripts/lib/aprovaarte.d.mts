/** Tipos de scripts/lib/aprovaarte.mjs, para o vitest/tsc. */
export const BUCKET: string;
export const SERVICO_KEYCHAIN: string;
export const URL_PADRAO: string;
export const TIPOS: string[];

export interface PecaManifesto {
  id: string;
  tipo: string;
  data: string | null;
  arquivos: string[];
  legenda: string | null;
  legenda_arquivo: string | null;
  hashtags: string;
}
export interface Manifesto {
  cliente: string;
  titulo: string;
  descricao: string | null;
  prazo: string | null;
  validade_dias: number | null;
  pauta_id: string | null;
  pecas: PecaManifesto[];
}
export interface PecaCarregada extends Omit<PecaManifesto, 'legenda'> {
  legenda: string;
  caminhos: string[];
}
export function validarManifesto(bruto: unknown): { manifesto: Manifesto | null; erros: string[] };
export function carregarConteudo(
  manifesto: Manifesto,
  pasta: string,
  deps: { existe: (c: string) => Promise<boolean>; lerTexto: (c: string) => Promise<string> },
): Promise<{ pecas: PecaCarregada[]; erros: string[] }>;
export function hashDaPeca(
  peca: { tipo: string; data?: string | null; legenda?: string; hashtags?: string },
  bytes: Uint8Array[],
): string;
export function hashDosBytes(bytes: Uint8Array): string;
export function obterCredenciais(deps: {
  env: Record<string, string | undefined>;
  executar: (cmd: string, args: string[]) => string;
  plataforma: string;
}): { email: string; senha: string; origem: string };
export function papelDaChave(token: string): string;
export function obterAmbiente(deps: {
  env: Record<string, string | undefined>;
  envProducao?: Record<string, string>;
}): { url: string; anon: string; app: string };
export function prepararImagem(
  caminho: string,
  deps: {
    executar: (cmd: string, args: string[]) => string;
    lerBytes: (c: string) => Uint8Array;
    tmp: string;
    plataforma: string;
  },
): { bytes: Uint8Array; tipo: string; convertida: boolean };
export function acharCliente<T extends { nome: string; slug?: string | null }>(clientes: T[], alvo: string): T | null;
export function publicarPauta(
  client: unknown,
  manifesto: Manifesto,
  pecas: PecaCarregada[],
  deps: {
    preparar: (caminho: string) => { bytes: Uint8Array; tipo: string };
    ambiente: { app: string };
    pautaId?: string;
    log?: (m: string) => void;
  },
): Promise<{ pautaId: string; versao: number; token: string; link: string; painel: string }>;
export interface Respostas {
  pauta: {
    id: string;
    titulo: string;
    cliente: string;
    status: string;
    revisao_enviada_em: string | null;
    revisao_enviada_por: string | null;
  };
  versao: number | null;
  pecas: Array<{
    id: string;
    tipo: string;
    decisao: string;
    nota: string | null;
    por: string | null;
    em: string | null;
    legenda: string;
    apontamentos: Array<{
      texto: string;
      autor: string | null;
      slide: number | null;
      arquivo: string | null;
      x: number;
      y: number;
      resolvido: boolean;
      resposta: string | null;
      em: string;
    }>;
  }>;
}
export function coletarRespostas(client: unknown, pautaId: string): Promise<Respostas>;
export function formatarRespostas(r: Respostas): string;
export function lerArgs(argv: string[]): { pos: string[]; op: Record<string, string | true> };
