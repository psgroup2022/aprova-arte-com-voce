import type { SupabaseClient } from '@supabase/supabase-js';
import type { Cliente } from '@/types/database';
import type { TemaId } from './temasCliente';

/**
 * Cadastro de cliente com a marca (tela co-branded) e o portal próprio.
 *
 * Portal: aprova.../<slug>#<chave>. O slug é público e previsível (brb,
 * vwpp...); quem abre o material é a chave, que vai depois do `#` — o
 * navegador não a envia em requisição, então ela não fica em log nem em
 * Referer. A equipe troca ou revoga a chave aqui.
 */

/** Mesmas regras do `check` em `clientes.slug` (migration 20261218120000). */
export const SLUGS_RESERVADOS = [
  'auth',
  'aprovacao',
  'pauta',
  'pautas',
  'criar-pauta',
  'clientes',
  'equipe',
  'configuracoes',
  'trocar-senha',
  'assets',
  'api',
  'admin',
  'login',
  'c',
  'montar',
];

export const slugValido = (slug: string) =>
  /^[a-z0-9][a-z0-9-]{1,29}$/.test(slug) && !SLUGS_RESERVADOS.includes(slug);

/** "Previdência BRB" → "previdencia-brb". Sugestão; a equipe pode trocar. */
export const sugerirSlug = (nome: string) =>
  nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);

export const linkDoPortal = (origem: string, slug: string, chave: string) =>
  `${origem.replace(/\/$/, '')}/${slug}#${chave}`;

/** A chave vem do fragmento: "#abc" ou "#k=abc". */
export const chaveDoFragmento = (hash: string) => {
  const bruto = hash.replace(/^#/, '');
  const k = new URLSearchParams(bruto).get('k');
  return (k ?? bruto).trim();
};

export interface DadosCliente {
  id?: string;
  nome: string;
  slug: string | null;
  tema: TemaId;
  cor_primaria: string | null;
  cor_secundaria: string | null;
  logo_url: string | null;
  email?: string | null;
}

/** O cliente sem tipos do schema devolve `any`; isto fixa o formato. */
type Resposta = { data: unknown; error: { message: string } | null };

const falhar = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

export const salvarCliente = async (
  client: SupabaseClient,
  dados: DadosCliente,
): Promise<Cliente> => {
  const nome = dados.nome.trim();
  if (!nome) throw new Error('Dê um nome ao cliente.');
  const slug = dados.slug?.trim() || null;
  if (slug && !slugValido(slug))
    throw new Error(
      'Endereço inválido: use minúsculas, números e hífen (2 a 30), e não um nome do painel.',
    );
  const linha = {
    nome,
    slug,
    tema: dados.tema,
    cor_primaria: dados.cor_primaria || null,
    cor_secundaria: dados.cor_secundaria || null,
    logo_url: dados.logo_url || null,
    email: dados.email?.trim() || null,
  };
  const consulta = dados.id
    ? client.from('clientes').update(linha).eq('id', dados.id)
    : client.from('clientes').insert(linha);
  const { data, error } = (await consulta.select().single()) as Resposta;
  if (error?.message.includes('clientes_slug_idx'))
    throw new Error('Esse endereço já é de outro cliente.');
  falhar(error);
  return data as Cliente;
};

/** Logo no bucket público `marcas`. Logo não é confidencial; arte é. */
export const enviarLogo = async (client: SupabaseClient, arquivo: File) => {
  const ext = (arquivo.name.split('.').pop() ?? 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
  const caminho = `${crypto.randomUUID()}.${ext || 'png'}`;
  const bucket = client.storage.from('marcas');
  const { error } = await bucket.upload(caminho, arquivo, {
    contentType: arquivo.type || undefined,
    upsert: false,
  });
  falhar(error);
  return bucket.getPublicUrl(caminho).data.publicUrl;
};

export const gerarChavePortal = async (client: SupabaseClient, clienteId: string) => {
  const { data, error } = (await client.rpc('gerar_chave_portal', {
    p_cliente: clienteId,
  })) as Resposta;
  falhar(error);
  return data as string;
};

export const revogarChavePortal = async (client: SupabaseClient, clienteId: string) => {
  const { error } = await client.rpc('revogar_chave_portal', { p_cliente: clienteId });
  falhar(error);
};
