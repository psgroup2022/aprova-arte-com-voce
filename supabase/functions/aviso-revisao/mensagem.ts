/**
 * O texto do aviso "o cliente entregou a revisão". Sem Deno nem rede: o
 * vitest importa este arquivo direto (src/__tests__/aviso-revisao.test.ts).
 */

export interface ResumoRevisao {
  pautaId: string;
  titulo: string;
  cliente: string;
  por: string | null;
  aprovadas: number;
  ajustes: number;
  apontamentos: number;
}

export const montarAviso = (r: ResumoRevisao, painelUrl: string) => {
  const total = r.aprovadas + r.ajustes;
  const situacao =
    r.ajustes === 0
      ? `aprovou as ${total} peças`
      : `aprovou ${r.aprovadas} e pediu ajuste em ${r.ajustes} de ${total} peças`;
  const pinos = r.apontamentos ? ` (${r.apontamentos} apontamento(s) na arte)` : '';
  const link = `${painelUrl.replace(/\/$/, '')}/montar/${r.pautaId}`;
  const texto =
    `✅ ${r.cliente}: ${r.por ?? 'o cliente'} entregou a revisão de "${r.titulo}" — ${situacao}${pinos}.\n` +
    `Ver respostas: ${link}`;
  // `text` serve a Slack e Google Chat; `content` ao Discord; os demais
  // campos para quem quiser montar a própria mensagem (n8n, Make, Zapier).
  return { text: texto, content: texto, ...r, link };
};

/** Só avisa na passagem de "não entregue" para "entregue". */
export const deveAvisar = (antes: string | null | undefined, depois: string | null | undefined) =>
  !antes && Boolean(depois);
