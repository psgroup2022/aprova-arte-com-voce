import type { SupabaseClient } from '@supabase/supabase-js';
import { caminhoDaArte } from '@/lib/caminhoDaArte';
import { BUCKET_ARTES } from '@/lib/montarPauta';

/**
 * Miniaturas dos cards do Dashboard.
 *
 * Para cada pauta, a versão que o cliente vê (a ativa; sem ela, a mais nova) e,
 * dela, a primeira arte de imagem de cada peça, na ordem das peças. A URL
 * gravada no banco é a pública, que deixou de abrir quando o bucket fechou:
 * por isso tudo sai assinado, num pedido só para a página inteira.
 */

export interface CapaDaPauta {
  /** URLs assinadas das primeiras peças (no máximo `MAX_MINIATURAS`). */
  miniaturas: string[];
  /** Quantas peças da versão têm arte de imagem. */
  total: number;
}

export const MAX_MINIATURAS = 4;
const VALIDADE_S = 60 * 60;

interface ArquivoLinha {
  url: string;
  tipo: string;
  ordem: number | null;
  created_at: string;
}
interface ItemLinha {
  ordem: number | null;
  bloco_arquivos: ArquivoLinha[] | null;
}
interface BlocoLinha {
  ordem: number | null;
  bloco_itens: ItemLinha[] | null;
}
interface VersaoLinha {
  pauta_id: string;
  ativa: boolean;
  numero_versao: number;
  blocos_material: BlocoLinha[] | null;
}

const porOrdem = (a: { ordem: number | null }, b: { ordem: number | null }) =>
  (a.ordem ?? 0) - (b.ordem ?? 0);

/** A versão que representa a pauta: a ativa, senão a de número mais alto. */
export const versaoDaCapa = (versoes: VersaoLinha[]): VersaoLinha | undefined =>
  [...versoes].sort((a, b) =>
    a.ativa !== b.ativa ? (a.ativa ? -1 : 1) : b.numero_versao - a.numero_versao,
  )[0];

/** Caminho no bucket da primeira imagem de cada peça, na ordem das peças. */
export const caminhosDasPecas = (versao: VersaoLinha | undefined): string[] => {
  if (!versao) return [];
  const caminhos: string[] = [];
  for (const bloco of [...(versao.blocos_material ?? [])].sort(porOrdem)) {
    const artes = [...(bloco.bloco_itens ?? [])]
      .sort(porOrdem)
      .flatMap((i) =>
        [...(i.bloco_arquivos ?? [])].sort(
          (a, b) => porOrdem(a, b) || a.created_at.localeCompare(b.created_at),
        ),
      )
      .filter((a) => a.tipo === 'imagem');
    const caminho = artes.length > 0 ? caminhoDaArte(artes[0].url) : null;
    if (caminho) caminhos.push(caminho);
  }
  return caminhos;
};

export const carregarCapas = async (
  client: SupabaseClient,
  pautaIds: string[],
): Promise<Record<string, CapaDaPauta>> => {
  if (pautaIds.length === 0) return {};

  const { data, error } = await client
    .from('pauta_versoes')
    .select(
      'pauta_id, ativa, numero_versao, blocos_material(ordem, bloco_itens(ordem, bloco_arquivos(url, tipo, ordem, created_at)))',
    )
    .in('pauta_id', pautaIds);
  if (error) throw new Error(error.message);

  const porPauta = new Map<string, VersaoLinha[]>();
  for (const v of (data ?? []) as VersaoLinha[]) {
    porPauta.set(v.pauta_id, [...(porPauta.get(v.pauta_id) ?? []), v]);
  }

  const capas: Record<string, { caminhos: string[]; total: number }> = {};
  for (const id of pautaIds) {
    const caminhos = caminhosDasPecas(versaoDaCapa(porPauta.get(id) ?? []));
    capas[id] = { caminhos: caminhos.slice(0, MAX_MINIATURAS), total: caminhos.length };
  }

  const paraAssinar = [...new Set(Object.values(capas).flatMap((c) => c.caminhos))];
  const assinadas = new Map<string, string>();
  if (paraAssinar.length > 0) {
    const { data: urls, error: erroAssinar } = await client.storage
      .from(BUCKET_ARTES)
      .createSignedUrls(paraAssinar, VALIDADE_S);
    if (!erroAssinar && urls) {
      urls.forEach((u, i) => {
        if (u.signedUrl && !u.error) assinadas.set(paraAssinar[i], u.signedUrl);
      });
    }
  }

  const resultado: Record<string, CapaDaPauta> = {};
  for (const [id, c] of Object.entries(capas)) {
    resultado[id] = {
      miniaturas: c.caminhos.map((p) => assinadas.get(p)).filter((u): u is string => !!u),
      total: c.total,
    };
  }
  return resultado;
};
