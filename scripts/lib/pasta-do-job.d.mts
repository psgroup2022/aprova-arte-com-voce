/** Tipos de scripts/lib/pasta-do-job.mjs, para o vitest/tsc. */
export interface Entrada {
  dia: number;
  mes: number;
  tema: string;
  temLegenda: boolean;
  legenda: string;
  hashtags: string;
  observacao: string;
  expresso: number | null;
  story: string;
  storyHashtags: string;
}
export interface PecaGerada {
  id: string;
  tipo: string;
  data: string | null;
  arquivos: string[];
  legenda: string;
  hashtags: string;
  tema: string;
}
export interface ManifestoGerado {
  cliente: string;
  titulo: string;
  prazo?: string;
  validade_dias?: number;
  pecas: PecaGerada[];
}
export function lerEntradas(texto: string): Entrada[];
export function cabecalhoDaPeca(linha: string): { dia: number; mes: number; tema: string } | null;
export function tituloDoTexto(texto: string): string | null;
export function classificarArquivo(
  nome: string,
):
  | { ignorar: true }
  | { ignorar?: undefined; formato: string; expresso: number | null; dia: number | null; mes: number | null; seq: number };
export function montarManifesto(args: {
  texto: string;
  arquivos: string[];
  ano: number | null;
  cliente: string | null | undefined;
  titulo: string | null | undefined;
}): { manifesto: ManifestoGerado; erros: string[]; avisos: string[] };
export function resumoDoManifesto(m: ManifestoGerado, opcoes?: { largura?: number }): string;
export function pistasDoCaminho(caminho: string): { ano: number | null; cliente: string | null; job: string | null };
