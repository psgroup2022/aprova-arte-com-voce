import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Sair do painel, e quem não pode entrar nele.
 *
 * Conta de serviço é a dos bots (`publicar-pauta`, `respostas-pauta`): entra
 * pelos scripts, nunca pelo navegador. Logada no painel, ela some com a
 * identidade de quem está mexendo — foi assim que o Jean ficou "sem poder
 * excluir" com a sessão do bot aberta.
 */
export const CONTAS_DE_SERVICO = ['bot-aprovaarte@mirador360.com.br'];

/** E-mail de conta de serviço: os da lista ou qualquer um que comece por `bot-`. */
export const ehContaDeServico = (email: string | null | undefined): boolean => {
  const e = (email ?? '').trim().toLowerCase();
  if (!e) return false;
  return CONTAS_DE_SERVICO.includes(e) || /^bot[-_.]/.test(e);
};

/**
 * Aviso que a tela de login mostra depois de uma saída forçada. Vai na URL da
 * recarga (`/auth?aviso=...`), não no sessionStorage: ao sair, a tela de login
 * da página antiga monta antes da recarga e consumia o aviso guardado, e a
 * página nova abria sem ele (visto em produção).
 */
export const AVISO_PARAM = 'aviso';
export const AVISO_CONTA_SERVICO = 'conta-servico';
const AVISOS_CONHECIDOS = [AVISO_CONTA_SERVICO];

/** O aviso da URL da tela de login, se for um dos conhecidos. */
export const avisoDaUrl = (search: string): string | null => {
  const aviso = new URLSearchParams(search).get(AVISO_PARAM);
  return aviso && AVISOS_CONHECIDOS.includes(aviso) ? aviso : null;
};

export const MENSAGEM_CONTA_SERVICO =
  'Esta é a conta de serviço dos bots: ela só entra pelos scripts, não pelo painel. Entre com a sua conta.';

/** Chaves de sessão que o supabase-js grava (`sb-<ref>-auth-token` e o code-verifier). */
const ehChaveDeSessao = (chave: string) => /^sb-.+-auth-token(-code-verifier)?$/.test(chave);

/** Apaga do localStorage qualquer sessão do Supabase que tenha sobrado. */
export const limparSessaoLocal = (armazenamento: Storage = window.localStorage) => {
  const chaves: string[] = [];
  for (let i = 0; i < armazenamento.length; i++) {
    const chave = armazenamento.key(i);
    if (chave && ehChaveDeSessao(chave)) chaves.push(chave);
  }
  chaves.forEach((c) => armazenamento.removeItem(c));
};

interface OpcoesSair {
  /** Aviso para a tela de login (ex.: conta de serviço). */
  aviso?: string;
  /** Para onde ir depois. Recarga completa: zera a sessão em memória e o cache. */
  irPara?: (url: string) => void;
}

/**
 * Sai de verdade, mesmo com a rede falhando.
 *
 * - `scope: 'local'`: encerra só esta sessão. O padrão (`global`) derrubaria
 *   também as sessões dos scripts quando quem sai é o bot.
 * - Se o `signOut` falha (rede, 5xx), o supabase-js mantém a sessão salva.
 *   Por isso a limpeza do localStorage roda sempre, e a recarga em `/auth`
 *   descarta o que ficou na memória do cliente.
 */
export const sair = async (client: SupabaseClient, opcoes: OpcoesSair = {}) => {
  const { aviso, irPara = (url) => window.location.assign(url) } = opcoes;
  try {
    const { error } = await client.auth.signOut({ scope: 'local' });
    if (error) console.warn('signOut falhou; limpando a sessão local mesmo assim:', error);
  } catch (e) {
    console.warn('signOut falhou; limpando a sessão local mesmo assim:', e);
  }
  try {
    limparSessaoLocal();
  } catch {
    /* sem localStorage (modo privado restrito): a recarga ainda resolve a memória */
  }
  irPara(aviso ? `/auth?${AVISO_PARAM}=${encodeURIComponent(aviso)}` : '/auth');
};
