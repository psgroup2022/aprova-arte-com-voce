// Edge Function `artes-assinadas`.
//
// O cliente não tem login: o token do link é a credencial. Quando o bucket
// `pauta-arquivos` fechar, a URL pública gravada pelo squad deixa de abrir, e
// a arte precisa chegar por URL assinada. Assinar exige service_role, que não
// pode ir ao navegador. Esta função é o meio-termo:
//
//   POST { token }        →  { urls: { <arquivo_id>: <url assinada> }, expira_em }
//   POST { slug, chave }  →  { urls: { <token da pauta>: <capa assinada> }, expira_em }
//
// Ela pergunta ao banco, com a mesma regra da tela (`pauta_publica`), o que
// aquele token abre — link revogado ou vencido volta nulo — e assina só esses
// caminhos. Não aceita caminho vindo do navegador.
//
// Deploy: supabase functions deploy artes-assinadas --project-ref <ref>
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são injetadas pela plataforma.

import { createClient } from 'npm:@supabase/supabase-js@2.54.0';

const BUCKET = 'pauta-arquivos';
// Uma hora: dá para revisar com calma; a tela renova antes de vencer. Link
// encaminhado da imagem morre sozinho, que é o ponto.
const VALIDADE_S = 60 * 60;

const ORIGENS = (Deno.env.get('APROVAARTE_ORIGENS') ?? 'https://aprova.morpheu.io')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

function cors(origem: string | null): Record<string, string> {
  const permitida = origem && (ORIGENS.includes(origem) || origem.startsWith('http://localhost:'));
  return {
    'Access-Control-Allow-Origin': permitida ? origem : ORIGENS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function resposta(corpo: unknown, status: number, origem: string | null) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...cors(origem), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

interface Arte {
  id: string;
  caminho: string | null;
}

/** Assina e devolve { chave → url }. */
async function assinar(
  admin: ReturnType<typeof createClient>,
  itens: Array<{ chave: string; caminho: string }>,
): Promise<Record<string, string> | null> {
  if (itens.length === 0) return {};
  const { data, error } = await admin.storage.from(BUCKET).createSignedUrls(
    itens.map((i) => decodeURIComponent(i.caminho)),
    VALIDADE_S,
  );
  if (error || !data) return null;
  const urls: Record<string, string> = {};
  data.forEach((s, i) => {
    if (s.signedUrl && !s.error) urls[itens[i].chave] = s.signedUrl;
  });
  return urls;
}

const valido = (v: unknown, min: number, max: number): v is string =>
  typeof v === 'string' && v.length >= min && v.length <= max;

Deno.serve(async (req) => {
  const origem = req.headers.get('Origin');
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(origem) });
  if (req.method !== 'POST') return resposta({ erro: 'Método não permitido.' }, 405, origem);

  let corpo: { token?: unknown; slug?: unknown; chave?: unknown };
  try {
    corpo = (await req.json()) as typeof corpo;
  } catch {
    return resposta({ erro: 'Corpo inválido.' }, 400, origem);
  }

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const expira_em = new Date(Date.now() + VALIDADE_S * 1000).toISOString();

  // Portal do cliente: { slug, chave } → capas das pautas, por token da pauta.
  if (corpo.slug !== undefined) {
    if (!valido(corpo.slug, 2, 30) || !valido(corpo.chave, 32, 128))
      return resposta({ erro: 'Link inválido.' }, 404, origem);
    const { data, error } = await admin.rpc('portal_cliente', {
      p_slug: corpo.slug,
      p_chave: corpo.chave,
    });
    if (error) return resposta({ erro: 'Falha ao consultar o portal.' }, 500, origem);
    if (!data) return resposta({ erro: 'Link inválido.' }, 404, origem);
    const pautas =
      (data as { pautas?: Array<{ token: string; capa_caminho: string | null }> }).pautas ?? [];
    const urls = await assinar(
      admin,
      pautas
        .filter((p) => p.capa_caminho)
        .map((p) => ({ chave: p.token, caminho: p.capa_caminho! })),
    );
    if (!urls) return resposta({ erro: 'Falha ao assinar as artes.' }, 500, origem);
    return resposta({ urls, expira_em }, 200, origem);
  }

  // Link da pauta: { token } → artes da pauta, por id da arte.
  if (!valido(corpo.token, 32, 128)) return resposta({ erro: 'Link inválido.' }, 404, origem);
  const { data, error } = await admin.rpc('pauta_publica', { p_token: corpo.token });
  if (error) return resposta({ erro: 'Falha ao consultar a pauta.' }, 500, origem);
  if (!data) return resposta({ erro: 'Link inválido.' }, 404, origem);

  const pecas = (data as { pecas?: Array<{ arquivos?: Arte[] }> }).pecas ?? [];
  const urls = await assinar(
    admin,
    pecas
      .flatMap((p) => p.arquivos ?? [])
      .filter((a): a is Arte & { caminho: string } => Boolean(a.caminho))
      .map((a) => ({ chave: a.id, caminho: a.caminho })),
  );
  if (!urls) return resposta({ erro: 'Falha ao assinar as artes.' }, 500, origem);
  return resposta({ urls, expira_em: Object.keys(urls).length ? expira_em : null }, 200, origem);
});
