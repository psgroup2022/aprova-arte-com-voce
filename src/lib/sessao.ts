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

/** Aviso que a tela de login mostra depois de uma saída forçada. */
export const AVISO_LOGIN_KEY = 'aprovaarte:aviso-login';
export const AVISO_CONTA_SERVICO = 'conta-servico';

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
  if (aviso) {
    try {
      window.sessionStorage.setItem(AVISO_LOGIN_KEY, aviso);
    } catch {
      /* sem sessionStorage: sai sem o aviso */
    }
  }
  irPara('/auth');
};

/** Lê o aviso deixado por `sair()`, sem apagar (pode rodar em renderização). */
export const lerAvisoLogin = (): string | null => {
  try {
    return window.sessionStorage.getItem(AVISO_LOGIN_KEY);
  } catch {
    return null;
  }
};

/** Apaga o aviso: chamar num efeito, depois de mostrado. */
export const apagarAvisoLogin = () => {
  try {
    window.sessionStorage.removeItem(AVISO_LOGIN_KEY);
  } catch {
    /* sem sessionStorage: nada a apagar */
  }
};

/** Lê e apaga o aviso deixado por `sair()`. Fora de renderização. */
export const consumirAvisoLogin = (): string | null => {
  const aviso = lerAvisoLogin();
  if (aviso) apagarAvisoLogin();
  return aviso;
};
