// Edge Function `aviso-revisao`: avisa a equipe quando o cliente clica em
// "Entregar minha revisão".
//
// Quem chama é o banco: um gatilho em `pautas` (supabase/pendentes/
// aviso_revisao.sql) faz POST { pauta_id } com o cabeçalho x-aviso-segredo.
// A função confere o segredo, resume as respostas e manda um POST JSON para
// AVISO_DESTINO_URL — um webhook de Slack, Google Chat, Discord, n8n...
//
// Segredos (supabase secrets set ...):
//   AVISO_SEGREDO       igual ao guardado no Vault (aviso_revisao_segredo)
//   AVISO_DESTINO_URL   para onde mandar o aviso
//   APROVAARTE_URL      endereço do painel (default https://aprova.morpheu.io)
//
// Deploy: supabase functions deploy aviso-revisao --no-verify-jwt
// (--no-verify-jwt porque quem chama é o banco, com o segredo próprio.)

import { createClient } from 'npm:@supabase/supabase-js@2.54.0';
import { montarAviso } from './mensagem.ts';

const iguais = (a: string, b: string) => {
  // Comparação em tempo constante: o segredo não vaza pelo tempo de resposta.
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Método não permitido.', { status: 405 });
  const segredo = Deno.env.get('AVISO_SEGREDO') ?? '';
  const recebido = req.headers.get('x-aviso-segredo') ?? '';
  if (!segredo || !iguais(segredo, recebido))
    return new Response('Não autorizado.', { status: 401 });

  const destino = Deno.env.get('AVISO_DESTINO_URL');
  if (!destino) return new Response('AVISO_DESTINO_URL não configurado.', { status: 500 });

  let pautaId = '';
  try {
    pautaId = String(((await req.json()) as { pauta_id?: unknown }).pauta_id ?? '');
  } catch {
    return new Response('Corpo inválido.', { status: 400 });
  }
  if (!/^[0-9a-f-]{36}$/i.test(pautaId)) return new Response('pauta_id inválido.', { status: 400 });

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );

  const { data: pauta } = await admin
    .from('pautas')
    .select('id, titulo, cliente, revisao_enviada_por')
    .eq('id', pautaId)
    .maybeSingle();
  if (!pauta) return new Response('Pauta não encontrada.', { status: 404 });

  const { data: versao } = await admin
    .from('pauta_versoes')
    .select('id')
    .eq('pauta_id', pautaId)
    .eq('ativa', true)
    .maybeSingle();
  const { data: blocos } = await admin
    .from('blocos_material')
    .select('id, decisao_status')
    .eq('versao_id', versao?.id ?? '00000000-0000-0000-0000-000000000000');
  const ids = (blocos ?? []).map((b) => b.id);
  const { count } = ids.length
    ? await admin
        .from('comentarios_pontuais')
        .select('id', { count: 'exact', head: true })
        .in('bloco_id', ids)
    : { count: 0 };

  const aviso = montarAviso(
    {
      pautaId,
      titulo: pauta.titulo,
      cliente: pauta.cliente,
      por: pauta.revisao_enviada_por,
      aprovadas: (blocos ?? []).filter((b) => b.decisao_status === 'aprovada').length,
      ajustes: (blocos ?? []).filter((b) => b.decisao_status === 'reprovada').length,
      apontamentos: count ?? 0,
    },
    Deno.env.get('APROVAARTE_URL') ?? 'https://aprova.morpheu.io',
  );

  const r = await fetch(destino, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(aviso),
  });
  return new Response(r.ok ? 'ok' : `destino respondeu ${r.status}`, { status: r.ok ? 200 : 502 });
});
