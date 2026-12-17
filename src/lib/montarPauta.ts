import type { SupabaseClient } from '@supabase/supabase-js';
import { caminhoDaArte } from './caminhoDaArte';

/**
 * Montar uma pauta pelo painel, sem o squad.
 *
 * O modelo é o mesmo que o squad grava, para a tela do cliente não precisar
 * saber de onde a pauta veio:
 *
 *   pautas → pauta_versoes → blocos_material (a peça)
 *                          → bloco_itens (um por peça: legenda e hashtags)
 *                          → bloco_arquivos (as artes, em `ordem` = slides)
 *
 * Versões. O cliente vê a versão ativa. A equipe edita:
 *   - o rascunho (versão inativa mais nova que a ativa), se houver; ou
 *   - a própria ativa, enquanto o cliente não respondeu nada a ela.
 * Respondeu? A ativa trava, e mudar exige `nova_versao`, que copia a ativa
 * como rascunho com as decisões. Mudar uma peça no rascunho zera a decisão
 * dela; as outras seguem aprovadas. `ativar_versao` publica.
 *
 * Tudo aqui roda como o membro logado, sob RLS. A guarda do banco recusa
 * mexer em pauta do squad mesmo que a tela deixe.
 */

export type Cliente = SupabaseClient;

export const BUCKET_ARTES = 'pauta-arquivos';

export const TIPOS_DE_PECA = [
  { valor: 'estatico', rotulo: 'Post estático' },
  { valor: 'carrossel', rotulo: 'Carrossel' },
  { valor: 'story', rotulo: 'Story' },
  { valor: 'reels', rotulo: 'Reels' },
  { valor: 'linkedin_artigo', rotulo: 'LinkedIn' },
  { valor: 'email', rotulo: 'E-mail' },
  { valor: 'whatsapp', rotulo: 'WhatsApp' },
] as const;

export type TipoPeca = (typeof TIPOS_DE_PECA)[number]['valor'];
export type Decisao = 'pendente' | 'aprovada' | 'reprovada';

export interface Arte {
  id: string;
  url: string;
  nome_arquivo: string;
  ordem: number;
  tipo: string;
}

export interface Peca {
  id: string;
  versao_id: string;
  tipo_material: TipoPeca;
  ordem: number;
  origem_peca_id: string | null;
  data_postagem: string | null;
  decisao_status: Decisao;
  decisao_nota: string | null;
  decisao_por: string | null;
  decisao_em: string | null;
  item_id: string | null;
  legenda: string;
  hashtags: string;
  artes: Arte[];
}

export interface Versao {
  id: string;
  numero_versao: number;
  ativa: boolean;
  created_at: string;
}

export interface Apontamento {
  id: string;
  bloco_id: string | null;
  arquivo_id: string | null;
  x: number;
  y: number;
  texto: string;
  autor: string | null;
  resolvido: boolean;
  resposta: string | null;
  criado_em: string;
}

export interface PautaMontagem {
  id: string;
  titulo: string;
  cliente: string;
  cliente_id: string | null;
  descricao: string | null;
  data_prazo: string | null;
  status: string;
  origem_run_id: string | null;
  token_publico: string | null;
  token_expira_em: string | null;
  token_revogado_em: string | null;
  revisao_enviada_em: string | null;
  revisao_enviada_por: string | null;
}

export type ModoEdicao =
  | { modo: 'somente_leitura'; motivo: string }
  | { modo: 'vazia' }
  | { modo: 'editando'; versao: Versao; rascunho: boolean }
  | { modo: 'travada'; versao: Versao };

/**
 * O que a equipe pode fazer agora. Puro, para testar sem banco.
 * `respondida`: a versão ativa já tem decisão ou apontamento do cliente.
 */
export const modoDeEdicao = (
  pauta: Pick<PautaMontagem, 'origem_run_id'>,
  versoes: Versao[],
  respondida: boolean,
): ModoEdicao => {
  if (pauta.origem_run_id)
    return {
      modo: 'somente_leitura',
      motivo: 'Esta pauta veio do squad. Alterações saem de lá; aqui ela é só leitura.',
    };
  const ativa = versoes.find((v) => v.ativa) ?? null;
  const rascunho = [...versoes]
    .filter((v) => !v.ativa && v.numero_versao > (ativa?.numero_versao ?? 0))
    .sort((a, b) => b.numero_versao - a.numero_versao)[0];
  if (rascunho) return { modo: 'editando', versao: rascunho, rascunho: true };
  if (!ativa) return { modo: 'vazia' };
  if (respondida) return { modo: 'travada', versao: ativa };
  return { modo: 'editando', versao: ativa, rascunho: false };
};

/** O cliente sem tipos do schema devolve `any`; isto fixa o formato. */
type Resposta = { data: unknown; error: { message: string } | null };

export const DECISAO_ROTULO: Record<Decisao, { texto: string; classe: string }> = {
  pendente: { texto: 'Aguardando cliente', classe: 'bg-muted text-muted-foreground' },
  aprovada: { texto: 'Aprovada', classe: 'bg-success text-success-foreground' },
  reprovada: { texto: 'Pediu ajuste', classe: 'bg-destructive text-destructive-foreground' },
};

const falhar = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

// ── Leitura ─────────────────────────────────────────────────────────────────

interface LinhaBloco {
  id: string;
  versao_id: string;
  tipo_material: TipoPeca;
  ordem: number;
  origem_peca_id: string | null;
  data_postagem: string | null;
  decisao_status: Decisao;
  decisao_nota: string | null;
  decisao_por: string | null;
  decisao_em: string | null;
  bloco_itens: Array<{
    id: string;
    ordem: number;
    texto_conteudo: string | null;
    hashtags: string | null;
    bloco_arquivos: Arte[];
  }>;
}

export const paraPeca = (b: LinhaBloco): Peca => {
  const itens = [...(b.bloco_itens ?? [])].sort((x, y) => x.ordem - y.ordem);
  const primeiro = itens[0];
  return {
    id: b.id,
    versao_id: b.versao_id,
    tipo_material: b.tipo_material,
    ordem: b.ordem,
    origem_peca_id: b.origem_peca_id,
    data_postagem: b.data_postagem,
    decisao_status: b.decisao_status,
    decisao_nota: b.decisao_nota,
    decisao_por: b.decisao_por,
    decisao_em: b.decisao_em,
    item_id: primeiro?.id ?? null,
    legenda: primeiro?.texto_conteudo ?? '',
    hashtags: primeiro?.hashtags ?? '',
    // Peça do squad pode ter um item por slide: as artes de todos, na ordem.
    artes: itens.flatMap((i) =>
      [...(i.bloco_arquivos ?? [])].sort((x, y) => x.ordem - y.ordem || x.id.localeCompare(y.id)),
    ),
  };
};

export const carregarPecas = async (client: Cliente, versaoId: string): Promise<Peca[]> => {
  const { data, error } = await client
    .from('blocos_material')
    .select(
      'id, versao_id, tipo_material, ordem, origem_peca_id, data_postagem, decisao_status, decisao_nota, decisao_por, decisao_em, bloco_itens(id, ordem, texto_conteudo, hashtags, bloco_arquivos(id, url, nome_arquivo, ordem, tipo))',
    )
    .eq('versao_id', versaoId)
    .order('ordem', { ascending: true });
  falhar(error);
  return ((data ?? []) as LinhaBloco[]).map(paraPeca);
};

/** Validade das URLs assinadas do painel (a tela recarrega antes de vencer). */
export const VALIDADE_ASSINATURA_S = 60 * 60;

/**
 * Troca a URL gravada de cada arte por uma assinada.
 *
 * O bucket `pauta-arquivos` é privado: a URL `/object/public/…` que fica em
 * `bloco_arquivos.url` devolve 400. A policy `pauta_arquivos_membros_leem`
 * deixa o membro logado assinar. Uma chamada só para todas as peças; se falhar,
 * fica a URL de antes (a arte aparece quebrada, mas a tela não cai).
 */
export const assinarArtes = async <T extends Pick<Peca, 'artes'>>(
  client: Cliente,
  ...listas: T[][]
): Promise<T[][]> => {
  const caminhos = [
    ...new Set(
      listas
        .flat()
        .flatMap((p) => p.artes.map((a) => caminhoDaArte(a.url)))
        .filter((c): c is string => Boolean(c)),
    ),
  ];
  if (caminhos.length === 0 || !client.storage) return listas;
  const { data, error } = await client.storage
    .from(BUCKET_ARTES)
    .createSignedUrls(caminhos, VALIDADE_ASSINATURA_S);
  if (error || !data) return listas;
  const assinada = new Map<string, string>();
  data.forEach((s, i) => {
    if (s.signedUrl && !s.error) assinada.set(caminhos[i], s.signedUrl);
  });
  return listas.map((pecas) =>
    pecas.map((p) => ({
      ...p,
      artes: p.artes.map((a) => {
        const url = assinada.get(caminhoDaArte(a.url) ?? '');
        return url ? { ...a, url } : a;
      }),
    })),
  );
};

export const carregarApontamentos = async (
  client: Cliente,
  blocoIds: string[],
): Promise<Apontamento[]> => {
  if (blocoIds.length === 0) return [];
  const { data, error } = await client
    .from('comentarios_pontuais')
    .select(
      'id, bloco_id, arquivo_id, x_coordenada, y_coordenada, comentario, autor_nome, resolvido, resposta, created_at',
    )
    .in('bloco_id', blocoIds)
    .order('created_at', { ascending: true });
  falhar(error);
  return (
    (data ?? []) as Array<{
      id: string;
      bloco_id: string | null;
      arquivo_id: string | null;
      x_coordenada: number;
      y_coordenada: number;
      comentario: string;
      autor_nome: string | null;
      resolvido: boolean;
      resposta: string | null;
      created_at: string;
    }>
  ).map((c) => ({
    id: c.id,
    bloco_id: c.bloco_id,
    arquivo_id: c.arquivo_id,
    x: c.x_coordenada,
    y: c.y_coordenada,
    texto: c.comentario,
    autor: c.autor_nome,
    resolvido: c.resolvido,
    resposta: c.resposta,
    criado_em: c.created_at,
  }));
};

// ── Criar pauta ─────────────────────────────────────────────────────────────

export interface NovaPauta {
  cliente: { id: string; nome: string };
  titulo: string;
  descricao?: string;
  /** yyyy-mm-dd */
  prazo?: string | null;
  /** Dias de validade do link. Nulo = sem prazo. */
  validadeDias?: number | null;
}

export const expiraEm = (dias: number | null | undefined, agora = Date.now()) =>
  dias ? new Date(agora + dias * 86_400_000).toISOString() : null;

/** Cria a pauta (rascunho) e o link. Devolve id e token. */
export const criarPauta = async (client: Cliente, dados: NovaPauta) => {
  const titulo = dados.titulo.trim();
  if (!titulo) throw new Error('Dê um título à pauta.');
  const { data: usuario } = await client.auth.getUser();

  const { data, error } = await client
    .from('pautas')
    .insert({
      titulo,
      descricao: dados.descricao?.trim() || null,
      cliente: dados.cliente.nome,
      cliente_id: dados.cliente.id,
      data_prazo: dados.prazo || null,
      status: 'rascunho',
      criado_por: usuario?.user?.id ?? null,
    })
    .select('id')
    .single();
  falhar(error);
  const id = (data as { id: string }).id;

  const { data: token, error: erroLink } = (await client.rpc('renovar_link', {
    p_pauta: id,
    p_expira_em: expiraEm(dados.validadeDias),
  })) as Resposta;
  falhar(erroLink);
  return { id, token: token as string };
};

// ── Versões ─────────────────────────────────────────────────────────────────

export const novaVersao = async (client: Cliente, pautaId: string): Promise<string> => {
  const { data, error } = (await client.rpc('nova_versao', { p_pauta: pautaId })) as Resposta;
  falhar(error);
  return data as string;
};

export const publicarVersao = async (client: Cliente, versaoId: string) => {
  const { error } = await client.rpc('ativar_versao', { p_versao: versaoId });
  falhar(error);
};

// ── Peças ───────────────────────────────────────────────────────────────────

export interface DadosPeca {
  tipo: TipoPeca;
  /** yyyy-mm-dd */
  data: string | null;
  legenda: string;
  hashtags: string;
}

/** "P01", "P02"... o próximo livre. */
export const proximoIdDePeca = (existentes: Array<string | null>) => {
  const usados = existentes
    .map((e) => /^P(\d+)$/.exec(e ?? '')?.[1])
    .filter(Boolean)
    .map(Number);
  const n = (usados.length ? Math.max(...usados) : 0) + 1;
  return `P${String(n).padStart(2, '0')}`;
};

/** Mudar a peça pede nova resposta do cliente para ela. */
const DECISAO_ZERADA = {
  decisao_status: 'pendente',
  decisao_nota: null,
  decisao_por: null,
  decisao_em: null,
  origem_version: null,
} as const;

export const adicionarPeca = async (
  client: Cliente,
  versaoId: string,
  pecasAtuais: Array<Pick<Peca, 'ordem' | 'origem_peca_id'>>,
  dados: DadosPeca,
): Promise<{ blocoId: string; itemId: string; ordem: number; origemPecaId: string }> => {
  const ordem = pecasAtuais.length ? Math.max(...pecasAtuais.map((p) => p.ordem)) + 1 : 0;
  const origemPecaId = proximoIdDePeca(pecasAtuais.map((p) => p.origem_peca_id));
  const { data: bloco, error } = await client
    .from('blocos_material')
    .insert({
      versao_id: versaoId,
      tipo_material: dados.tipo,
      ordem,
      origem_peca_id: origemPecaId,
      data_postagem: dados.data || null,
      status: 'enviado_aprovacao',
    })
    .select('id')
    .single();
  falhar(error);
  const blocoId = (bloco as { id: string }).id;

  const { data: item, error: erroItem } = await client
    .from('bloco_itens')
    .insert({
      bloco_id: blocoId,
      texto_conteudo: dados.legenda.trim() || null,
      hashtags: dados.hashtags.trim() || null,
      ordem: 0,
    })
    .select('id')
    .single();
  falhar(erroItem);
  return { blocoId, itemId: (item as { id: string }).id, ordem, origemPecaId };
};

export const atualizarPeca = async (client: Cliente, peca: Peca, dados: DadosPeca) => {
  const { error } = await client
    .from('blocos_material')
    .update({ tipo_material: dados.tipo, data_postagem: dados.data || null, ...DECISAO_ZERADA })
    .eq('id', peca.id);
  falhar(error);
  if (peca.item_id) {
    const { error: e2 } = await client
      .from('bloco_itens')
      .update({
        texto_conteudo: dados.legenda.trim() || null,
        hashtags: dados.hashtags.trim() || null,
      })
      .eq('id', peca.item_id);
    falhar(e2);
  } else {
    const { error: e3 } = await client.from('bloco_itens').insert({
      bloco_id: peca.id,
      texto_conteudo: dados.legenda.trim() || null,
      hashtags: dados.hashtags.trim() || null,
      ordem: 0,
    });
    falhar(e3);
  }
};

export const removerPeca = async (client: Cliente, blocoId: string) => {
  const { error } = await client.from('blocos_material').delete().eq('id', blocoId);
  falhar(error);
};

const zerarDecisao = async (client: Cliente, blocoId: string) => {
  const { error } = await client.from('blocos_material').update(DECISAO_ZERADA).eq('id', blocoId);
  falhar(error);
};

// ── Artes ───────────────────────────────────────────────────────────────────

const idAleatorio = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

/** Só debaixo de `manual/`: é o que a policy de upload deixa. */
export const caminhoNovaArte = (pautaId: string, id = idAleatorio()) =>
  `manual/${pautaId}/${id}.jpg`;

export interface NovaArte {
  blob: Blob;
  nome: string;
}

export const adicionarArtes = async (
  client: Cliente,
  pautaId: string,
  peca: Pick<Peca, 'id' | 'item_id' | 'artes'>,
  itemId: string,
  artes: NovaArte[],
) => {
  let ordem = peca.artes.length ? Math.max(...peca.artes.map((a) => a.ordem)) + 1 : 0;
  for (const arte of artes) {
    const caminho = caminhoNovaArte(pautaId);
    const bucket = client.storage.from(BUCKET_ARTES);
    const { error } = await bucket.upload(caminho, arte.blob, {
      contentType: 'image/jpeg',
      upsert: false,
    });
    falhar(error);
    const url = bucket.getPublicUrl(caminho).data.publicUrl;
    const { error: e2 } = await client.from('bloco_arquivos').insert({
      item_id: itemId,
      url,
      tipo: 'imagem',
      nome_arquivo: arte.nome,
      tamanho: arte.blob.size,
      ordem: ordem++,
    });
    falhar(e2);
  }
  if (peca.artes.length > 0 || artes.length > 0) await zerarDecisao(client, peca.id);
};

/** Grava a ordem dos slides como a lista recebida. */
export const reordenarArtes = async (client: Cliente, blocoId: string, idsEmOrdem: string[]) => {
  for (const [ordem, id] of idsEmOrdem.entries()) {
    const { error } = await client.from('bloco_arquivos').update({ ordem }).eq('id', id);
    falhar(error);
  }
  await zerarDecisao(client, blocoId);
};

export const removerArte = async (client: Cliente, blocoId: string, arteId: string) => {
  const { error } = await client.from('bloco_arquivos').delete().eq('id', arteId);
  falhar(error);
  await zerarDecisao(client, blocoId);
};

/** Move um item de `de` para `para` numa lista. */
export const mover = <T>(lista: T[], de: number, para: number): T[] => {
  if (de === para || de < 0 || para < 0 || de >= lista.length || para >= lista.length) return lista;
  const copia = [...lista];
  const [item] = copia.splice(de, 1);
  copia.splice(para, 0, item);
  return copia;
};

// ── Respostas ───────────────────────────────────────────────────────────────

export const resolverApontamento = async (
  client: Cliente,
  id: string,
  resolvido: boolean,
  resposta?: string,
) => {
  const { error } = await client.rpc('resolver_apontamento', {
    p_id: id,
    p_resolvido: resolvido,
    p_resposta: resposta ?? null,
  });
  falhar(error);
};
