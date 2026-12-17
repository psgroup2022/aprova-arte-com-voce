/**
 * Núcleo dos scripts dos bots (publicar-pauta, respostas-pauta).
 *
 * Tudo aqui recebe as dependências de fora (cliente Supabase, leitura de
 * arquivo, execução de comando), para o vitest testar sem rede nem disco:
 * src/__tests__/aprovaarte-cli.test.ts.
 *
 * Regra de ouro: o bot entra como um MEMBRO da equipe (e-mail e senha), sob o
 * RLS, igual a uma pessoa no painel. Nunca com service_role.
 */
import { createHash } from 'node:crypto';
import path from 'node:path';

export const BUCKET = 'pauta-arquivos';
export const SERVICO_KEYCHAIN = 'aprovaarte-bot';
export const URL_PADRAO = 'https://aprova.morpheu.io';
export const TIPOS = ['estatico', 'carrossel', 'story', 'reels', 'linkedin_artigo', 'email', 'whatsapp'];
const EXT_IMAGEM = ['.png', '.jpg', '.jpeg', '.webp', '.heic', '.tif', '.tiff'];

// ── Manifesto ───────────────────────────────────────────────────────────────

const DATA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Lê e valida o manifesto. Devolve { manifesto, erros }: todos os erros de
 * uma vez, para o bot corrigir tudo numa passada.
 */
export function validarManifesto(bruto) {
  const erros = [];
  let m;
  try {
    m = typeof bruto === 'string' ? JSON.parse(bruto) : bruto;
  } catch (e) {
    return { manifesto: null, erros: [`Manifesto não é JSON válido: ${e.message}`] };
  }
  if (!m || typeof m !== 'object') return { manifesto: null, erros: ['Manifesto vazio.'] };

  const texto = (v) => (typeof v === 'string' ? v.trim() : '');
  if (!texto(m.cliente)) erros.push('Falta "cliente" (nome ou endereço do cadastro, ex.: "brb").');
  if (!texto(m.titulo)) erros.push('Falta "titulo".');
  if (m.prazo != null && !DATA.test(m.prazo)) erros.push('"prazo" deve ser AAAA-MM-DD.');
  if (m.validade_dias != null && !(Number.isInteger(m.validade_dias) && m.validade_dias > 0))
    erros.push('"validade_dias" deve ser um inteiro positivo (ou omitido para sem prazo).');
  if (!Array.isArray(m.pecas) || m.pecas.length === 0) erros.push('Falta "pecas" com ao menos uma peça.');

  const ids = new Set();
  const pecas = (Array.isArray(m.pecas) ? m.pecas : []).map((p, i) => {
    const onde = `pecas[${i}]`;
    const id = texto(p?.id) || `P${String(i + 1).padStart(2, '0')}`;
    if (ids.has(id)) erros.push(`${onde}: id "${id}" repetido.`);
    ids.add(id);
    const tipo = texto(p?.tipo) || 'estatico';
    if (!TIPOS.includes(tipo)) erros.push(`${onde}: tipo "${tipo}" inválido (${TIPOS.join(', ')}).`);
    if (p?.data != null && !DATA.test(p.data)) erros.push(`${onde}: "data" deve ser AAAA-MM-DD.`);
    const arquivos = Array.isArray(p?.arquivos) ? p.arquivos.filter((a) => typeof a === 'string') : [];
    for (const a of arquivos)
      if (!EXT_IMAGEM.includes(path.extname(a).toLowerCase()))
        erros.push(`${onde}: "${a}" não é imagem (${EXT_IMAGEM.join(' ')}).`);
    if (p?.legenda != null && p?.legenda_arquivo != null)
      erros.push(`${onde}: use "legenda" ou "legenda_arquivo", não os dois.`);
    return {
      id,
      tipo,
      data: p?.data ?? null,
      arquivos,
      legenda: typeof p?.legenda === 'string' ? p.legenda : null,
      legenda_arquivo: typeof p?.legenda_arquivo === 'string' ? p.legenda_arquivo : null,
      hashtags: texto(p?.hashtags),
    };
  });

  return {
    manifesto: erros.length
      ? null
      : {
          cliente: texto(m.cliente),
          titulo: texto(m.titulo),
          descricao: texto(m.descricao) || null,
          prazo: m.prazo ?? null,
          validade_dias: m.validade_dias ?? null,
          pauta_id: texto(m.pauta_id) || null,
          pecas,
        },
    erros,
  };
}

/** Confere arquivos e legendas na pasta e carrega os textos. */
export async function carregarConteudo(manifesto, pasta, { existe, lerTexto }) {
  const erros = [];
  const pecas = [];
  for (const p of manifesto.pecas) {
    for (const a of p.arquivos) if (!(await existe(path.resolve(pasta, a)))) erros.push(`${p.id}: arquivo não encontrado: ${a}`);
    let legenda = p.legenda ?? '';
    if (p.legenda_arquivo) {
      const caminho = path.resolve(pasta, p.legenda_arquivo);
      if (!(await existe(caminho))) erros.push(`${p.id}: legenda não encontrada: ${p.legenda_arquivo}`);
      else legenda = await lerTexto(caminho);
    }
    pecas.push({ ...p, legenda: legenda.trim(), caminhos: p.arquivos.map((a) => path.resolve(pasta, a)) });
  }
  return { pecas, erros };
}

/** Impressão digital da peça: muda se texto, tipo, data ou bytes das artes mudarem. */
export function hashDaPeca(peca, bytesDasArtes) {
  const h = createHash('sha256');
  h.update(JSON.stringify([peca.tipo, peca.data ?? null, peca.legenda ?? '', peca.hashtags ?? '']));
  for (const b of bytesDasArtes) h.update(createHash('sha256').update(b).digest());
  return h.digest('hex').slice(0, 32);
}

export const hashDosBytes = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 24);

// ── Credenciais e ambiente ──────────────────────────────────────────────────

/**
 * E-mail e senha da conta de serviço (papel membro).
 * E-mail: APROVAARTE_EMAIL. Senha: APROVAARTE_SENHA ou, no macOS, o Keychain
 * (serviço "aprovaarte-bot", conta = e-mail). A senha nunca é impressa.
 */
export function obterCredenciais({ env, executar, plataforma }) {
  const email = (env.APROVAARTE_EMAIL ?? '').trim();
  if (!email) throw new Error('Defina APROVAARTE_EMAIL com o e-mail da conta de serviço.');
  if (env.APROVAARTE_SENHA) return { email, senha: env.APROVAARTE_SENHA, origem: 'variável de ambiente' };
  if (plataforma !== 'darwin')
    throw new Error('Sem APROVAARTE_SENHA e fora do macOS: não há Keychain para ler a senha.');
  const servico = env.APROVAARTE_KEYCHAIN_SERVICO || SERVICO_KEYCHAIN;
  let senha = '';
  try {
    senha = executar('security', ['find-generic-password', '-s', servico, '-a', email, '-w']).trim();
  } catch {
    throw new Error(
      `Senha não encontrada no Keychain (serviço "${servico}", conta "${email}").\n` +
        `Guarde com: security add-generic-password -s ${servico} -a ${email} -w`,
    );
  }
  if (!senha) throw new Error('A senha no Keychain está vazia.');
  return { email, senha, origem: `Keychain (${servico})` };
}

/** Papel declarado num JWT, sem verificar assinatura. */
export function papelDaChave(token) {
  try {
    const corpo = token.split('.')[1];
    return JSON.parse(Buffer.from(corpo.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString()).role ?? '';
  } catch {
    return '';
  }
}

/**
 * URL e chave anon do Supabase. Primeiro o ambiente (APROVAARTE_SUPABASE_URL
 * e APROVAARTE_SUPABASE_ANON_KEY); senão, as VITE_* do .env.production do
 * repositório, que é público por desenho (é o que vai no site).
 * Recusa a service_role: o bot não passa por cima do RLS.
 */
export function obterAmbiente({ env, envProducao }) {
  const url = env.APROVAARTE_SUPABASE_URL || envProducao?.VITE_SUPABASE_URL || '';
  const anon = env.APROVAARTE_SUPABASE_ANON_KEY || envProducao?.VITE_SUPABASE_ANON_KEY || '';
  if (!url || !anon) throw new Error('Faltam APROVAARTE_SUPABASE_URL e APROVAARTE_SUPABASE_ANON_KEY.');
  const papel = papelDaChave(anon);
  if (papel && papel !== 'anon')
    throw new Error(`A chave informada tem papel "${papel}". O bot usa só a chave anon e o login de membro.`);
  return { url, anon, app: (env.APROVAARTE_URL || URL_PADRAO).replace(/\/$/, '') };
}

// ── Imagens ─────────────────────────────────────────────────────────────────

/**
 * Arte pronta para revisão: JPEG 90, lado maior até 1400 px — o mesmo que o
 * painel faz no navegador. No macOS usa o `sips` do sistema (sem pacote
 * novo). Fora dele, sobe o arquivo como está.
 */
export function prepararImagem(caminho, { executar, lerBytes, tmp, plataforma }) {
  if (plataforma !== 'darwin') return { bytes: lerBytes(caminho), tipo: tipoPelaExtensao(caminho), convertida: false };
  const saida = path.join(tmp, `${hashDosBytes(Buffer.from(caminho))}.jpg`);
  const dims = executar('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', caminho]);
  const largura = Number(/pixelWidth:\s*(\d+)/.exec(dims)?.[1] ?? 0);
  const altura = Number(/pixelHeight:\s*(\d+)/.exec(dims)?.[1] ?? 0);
  const args = ['-s', 'format', 'jpeg', '-s', 'formatOptions', '90'];
  if (Math.max(largura, altura) > 1400) args.push('-Z', '1400');
  executar('sips', [...args, caminho, '--out', saida]);
  return { bytes: lerBytes(saida), tipo: 'image/jpeg', convertida: true };
}

const tipoPelaExtensao = (c) =>
  ({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' })[
    path.extname(c).toLowerCase()
  ] ?? 'application/octet-stream';

// ── Publicar ────────────────────────────────────────────────────────────────

const normalizar = (s) =>
  (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

export function acharCliente(clientes, alvo) {
  const n = normalizar(alvo);
  return clientes.find((c) => normalizar(c.slug) === n) ?? clientes.find((c) => normalizar(c.nome) === n) ?? null;
}

const ok = ({ data, error }, contexto) => {
  if (error) throw new Error(`${contexto}: ${error.message}`);
  return data;
};

/**
 * Cria (ou republica) a pauta e devolve { pautaId, versao, token, link }.
 *
 * Republicar (`pautaId`): versão nova com todas as peças do manifesto. Peça
 * igual à da versão no ar (mesmo id e mesma impressão digital) leva a decisão
 * do cliente junto; peça que mudou volta para "aguardando".
 *
 * A versão é montada inativa e só vira a do cliente no fim (`ativar_versao`):
 * se algo falhar no meio, o cliente continua vendo a anterior.
 */
export async function publicarPauta(client, manifesto, pecas, deps) {
  const { preparar, ambiente, log = () => {} } = deps;
  const { data: sessao } = await client.auth.getUser();
  const usuarioId = sessao?.user?.id ?? null;

  const clientes = ok(await client.from('clientes').select('id, nome, slug').eq('ativo', true), 'clientes');
  const cliente = acharCliente(clientes ?? [], manifesto.cliente);
  if (!cliente)
    throw new Error(
      `Cliente "${manifesto.cliente}" não está no cadastro. Disponíveis: ${(clientes ?? [])
        .map((c) => c.slug || c.nome)
        .join(', ') || 'nenhum'}.`,
    );

  let pautaId = deps.pautaId ?? manifesto.pauta_id ?? null;
  let anteriores = new Map();
  if (pautaId) {
    const pauta = ok(
      await client.from('pautas').select('id, origem_run_id').eq('id', pautaId).maybeSingle(),
      'pauta',
    );
    if (!pauta) throw new Error(`Pauta ${pautaId} não encontrada.`);
    if (pauta.origem_run_id) throw new Error('Esta pauta veio do squad e não pode ser republicada por aqui.');
    ok(
      await client
        .from('pautas')
        .update({
          titulo: manifesto.titulo,
          descricao: manifesto.descricao,
          data_prazo: manifesto.prazo,
          cliente: cliente.nome,
          cliente_id: cliente.id,
        })
        .eq('id', pautaId),
      'atualizar pauta',
    );
    const ativa = ok(
      await client.from('pauta_versoes').select('id').eq('pauta_id', pautaId).eq('ativa', true).maybeSingle(),
      'versão ativa',
    );
    if (ativa) {
      const blocos = ok(
        await client
          .from('blocos_material')
          .select('origem_peca_id, origem_version, decisao_status, decisao_nota, decisao_por, decisao_em')
          .eq('versao_id', ativa.id),
        'peças anteriores',
      );
      anteriores = new Map((blocos ?? []).map((b) => [b.origem_peca_id, b]));
    }
  } else {
    const criada = ok(
      await client
        .from('pautas')
        .insert({
          titulo: manifesto.titulo,
          descricao: manifesto.descricao,
          cliente: cliente.nome,
          cliente_id: cliente.id,
          data_prazo: manifesto.prazo,
          status: 'rascunho',
          criado_por: usuarioId,
        })
        .select('id')
        .single(),
      'criar pauta',
    );
    pautaId = criada.id;
    const expira = manifesto.validade_dias
      ? new Date(Date.now() + manifesto.validade_dias * 86_400_000).toISOString()
      : null;
    ok(await client.rpc('renovar_link', { p_pauta: pautaId, p_expira_em: expira }), 'gerar link');
    log(`Pauta criada: ${pautaId}`);
  }

  const versoes = ok(
    await client.from('pauta_versoes').select('numero_versao').eq('pauta_id', pautaId),
    'versões',
  );
  const numero = Math.max(0, ...(versoes ?? []).map((v) => v.numero_versao)) + 1;
  const versao = ok(
    await client
      .from('pauta_versoes')
      .insert({ pauta_id: pautaId, numero_versao: numero, ativa: false })
      .select('id')
      .single(),
    'criar versão',
  );

  const bucket = client.storage.from(BUCKET);
  for (const [ordem, p] of pecas.entries()) {
    const artes = p.caminhos.map((c) => ({ caminho: c, ...preparar(c) }));
    const impressao = hashDaPeca(p, artes.map((a) => a.bytes));
    const antes = anteriores.get(p.id);
    const mantem = antes && antes.origem_version === impressao;

    const bloco = ok(
      await client
        .from('blocos_material')
        .insert({
          versao_id: versao.id,
          tipo_material: p.tipo,
          ordem,
          origem_peca_id: p.id,
          origem_version: impressao,
          data_postagem: p.data,
          status: 'enviado_aprovacao',
          ...(mantem
            ? {
                decisao_status: antes.decisao_status,
                decisao_nota: antes.decisao_nota,
                decisao_por: antes.decisao_por,
                decisao_em: antes.decisao_em,
              }
            : {}),
        })
        .select('id')
        .single(),
      `${p.id}: peça`,
    );
    const item = ok(
      await client
        .from('bloco_itens')
        .insert({ bloco_id: bloco.id, texto_conteudo: p.legenda || null, hashtags: p.hashtags || null, ordem: 0 })
        .select('id')
        .single(),
      `${p.id}: legenda`,
    );

    for (const [i, arte] of artes.entries()) {
      const ext = arte.tipo === 'image/jpeg' ? 'jpg' : path.extname(arte.caminho).slice(1).toLowerCase();
      // Endereço pelo conteúdo: republicar arte igual não sobe de novo.
      const destino = `manual/${pautaId}/${hashDosBytes(arte.bytes)}.${ext}`;
      const { error } = await bucket.upload(destino, arte.bytes, { contentType: arte.tipo, upsert: false });
      if (error && !/exist|duplicate/i.test(error.message)) throw new Error(`${p.id}: upload: ${error.message}`);
      ok(
        await client.from('bloco_arquivos').insert({
          item_id: item.id,
          url: bucket.getPublicUrl(destino).data.publicUrl,
          tipo: 'imagem',
          nome_arquivo: `${p.id.toLowerCase()}-${i + 1}.${ext}`,
          tamanho: arte.bytes.length,
          ordem: i,
        }),
        `${p.id}: arte ${i + 1}`,
      );
    }
    log(`${p.id}: ${artes.length} arte(s)${mantem ? ' — sem mudança, decisão mantida' : ''}`);
  }

  ok(await client.rpc('ativar_versao', { p_versao: versao.id }), 'publicar versão');
  const pauta = ok(
    await client.from('pautas').select('token_publico').eq('id', pautaId).single(),
    'link',
  );
  return {
    pautaId,
    versao: numero,
    token: pauta.token_publico,
    link: `${ambiente.app}/aprovacao/${pauta.token_publico}`,
    painel: `${ambiente.app}/montar/${pautaId}`,
  };
}

// ── Respostas ───────────────────────────────────────────────────────────────

export async function coletarRespostas(client, pautaId) {
  const pauta = ok(
    await client
      .from('pautas')
      .select('id, titulo, cliente, status, revisao_enviada_em, revisao_enviada_por')
      .eq('id', pautaId)
      .maybeSingle(),
    'pauta',
  );
  if (!pauta) throw new Error(`Pauta ${pautaId} não encontrada.`);
  const versao = ok(
    await client
      .from('pauta_versoes')
      .select('id, numero_versao')
      .eq('pauta_id', pautaId)
      .eq('ativa', true)
      .maybeSingle(),
    'versão',
  );
  if (!versao) return { pauta, versao: null, pecas: [] };

  const blocos = ok(
    await client
      .from('blocos_material')
      .select(
        'id, origem_peca_id, tipo_material, ordem, decisao_status, decisao_nota, decisao_por, decisao_em, bloco_itens(ordem, texto_conteudo, bloco_arquivos(id, nome_arquivo, ordem))',
      )
      .eq('versao_id', versao.id)
      .order('ordem'),
    'peças',
  );
  const ids = (blocos ?? []).map((b) => b.id);
  const comentarios = ids.length
    ? ok(
        await client
          .from('comentarios_pontuais')
          .select('bloco_id, arquivo_id, x_coordenada, y_coordenada, comentario, autor_nome, resolvido, resposta, created_at')
          .in('bloco_id', ids)
          .order('created_at'),
        'apontamentos',
      )
    : [];

  const pecas = (blocos ?? []).map((b) => {
    const itens = [...(b.bloco_itens ?? [])].sort((x, y) => x.ordem - y.ordem);
    const artes = itens.flatMap((i) => [...(i.bloco_arquivos ?? [])].sort((x, y) => x.ordem - y.ordem));
    return {
      id: b.origem_peca_id,
      tipo: b.tipo_material,
      decisao: b.decisao_status,
      nota: b.decisao_nota,
      por: b.decisao_por,
      em: b.decisao_em,
      legenda: itens[0]?.texto_conteudo ?? '',
      apontamentos: (comentarios ?? [])
        .filter((c) => c.bloco_id === b.id)
        .map((c) => {
          const slide = artes.findIndex((a) => a.id === c.arquivo_id);
          return {
            texto: c.comentario,
            autor: c.autor_nome,
            slide: slide >= 0 ? slide + 1 : null,
            arquivo: slide >= 0 ? artes[slide].nome_arquivo : null,
            x: c.x_coordenada,
            y: c.y_coordenada,
            resolvido: c.resolvido,
            resposta: c.resposta,
            em: c.created_at,
          };
        }),
    };
  });
  return { pauta, versao: versao.numero_versao, pecas };
}

const ROTULO = { aprovada: 'APROVADA', reprovada: 'PEDIU AJUSTE', pendente: 'SEM RESPOSTA' };

export function formatarRespostas({ pauta, versao, pecas }) {
  const linhas = [];
  const entrega = pauta.revisao_enviada_em
    ? `revisão entregue${pauta.revisao_enviada_por ? ` por ${pauta.revisao_enviada_por}` : ''} em ${pauta.revisao_enviada_em}`
    : 'cliente ainda não entregou a revisão';
  linhas.push(`${pauta.titulo} — ${pauta.cliente} — V${versao ?? '?'} — ${entrega}`);
  if (!pecas.length) linhas.push('(nenhuma versão publicada)');
  for (const p of pecas) {
    linhas.push('');
    linhas.push(`${p.id} (${p.tipo}): ${ROTULO[p.decisao] ?? p.decisao}${p.por ? ` — ${p.por}` : ''}`);
    if (p.nota) linhas.push(`  Motivo: ${p.nota}`);
    p.apontamentos.forEach((a, i) => {
      const onde = a.slide ? `slide ${a.slide}, ` : '';
      const estado = a.resolvido ? ' [resolvido]' : '';
      linhas.push(`  ${i + 1}. (${onde}x ${a.x}%, y ${a.y}%) ${a.texto}${a.autor ? ` — ${a.autor}` : ''}${estado}`);
      if (a.resposta) linhas.push(`     Equipe: ${a.resposta}`);
    });
  }
  return linhas.join('\n');
}

/** Lê argumentos "posicionais --chave valor --flag". */
export function lerArgs(argv) {
  const pos = [];
  const op = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const nome = a.slice(2);
      const prox = argv[i + 1];
      if (prox !== undefined && !prox.startsWith('--')) {
        op[nome] = prox;
        i++;
      } else op[nome] = true;
    } else pos.push(a);
  }
  return { pos, op };
}
