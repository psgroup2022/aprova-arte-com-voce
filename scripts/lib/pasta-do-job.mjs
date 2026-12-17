/**
 * Lê a pasta de entrega de um job como ela é hoje e monta o manifesto
 * (aprovaarte.json) sozinho: sem ninguém escrever JSON à mão.
 *
 * A pasta tem:
 *   - um .docx de briefing ("Posts redes sociais janeiro.docx"), que o
 *     `textutil` do macOS converte em texto (sem pacote novo);
 *   - os PNG das peças, com a data no nome:
 *       BRB   7767-15-01-feed.png, 7767-28-01-story.png, 7767-Expresso-70-PROVA.png
 *       VWPP  card-03_08-01_generosidade.png
 *   - a prévia (7767-Previa.jpg, Previa-VWPP-v2.png), zip etc., ignorados.
 *
 * O docx tem uma entrada por peça:
 *
 *   04/01 – Retomada do atendimento: …          (ou "04/01 (seg.) – …")
 *
 *   Legenda:
 *   Texto da legenda…
 *   #Hashtag #Outra
 *
 * Tudo aqui é puro (texto e nomes de arquivo entram, manifesto sai), para o
 * vitest testar sem disco: src/__tests__/pasta-do-job.test.ts.
 */

// "04/01 – tema", "6/01 - tema", "04/01 (seg.) – tema", "28/01 – tema (Comunica):"
const CABECALHO = /^\s*(\d{1,2})\/(\d{1,2})(?:\s*\([^)]*\))?\s*[–—-]\s*(.+?)\s*$/;
const EXPRESSO = /expresso\s*(?:n[º°o.]?\s*)?(\d+)/i;

const limpar = (s) => s.replace(/ /g, ' ').replace(/[ \t]+$/g, '');

/**
 * A linha abre uma peça? { dia, mes, tema } ou null. O painel usa a mesma regra
 * para saber a que peça pertence cada imagem embutida no docx.
 */
export function cabecalhoDaPeca(linha) {
  const m = CABECALHO.exec(limpar(linha));
  if (!m) return null;
  const dia = Number(m[1]);
  const mes = Number(m[2]);
  if (dia < 1 || dia > 31 || mes < 1 || mes > 12) return null;
  return { dia, mes, tema: m[3].replace(/:\s*$/, '') };
}

/**
 * Entradas do docx, na ordem em que aparecem.
 * { dia, mes, tema, legenda, hashtags, temLegenda, observacao, expresso, story, storyHashtags }
 */
export function lerEntradas(texto) {
  const linhas = texto.replace(/\r\n?/g, '\n').split('\n').map(limpar);
  const entradas = [];
  let atual = null;
  const fechar = () => {
    if (!atual) return;
    // Texto próprio do story: um bloco "Story:" (ou "Texto do story:") na
    // entrada. Sem ele, o story vai sem legenda — não repete a do feed.
    const iStory = atual.linhas.findIndex((l) => /^\s*(texto\s+d[oe]\s+)?stor(y|ies)\s*:?\s*$/i.test(l));
    const corpo = iStory >= 0 ? atual.linhas.slice(0, iStory) : atual.linhas;
    const blocoStory = iStory >= 0 ? atual.linhas.slice(iStory + 1) : [];
    const iLeg = corpo.findIndex((l) => /^\s*legenda\s*:?\s*$/i.test(l));
    const depois = iLeg >= 0 ? corpo.slice(iLeg + 1) : [];
    const antes = iLeg >= 0 ? corpo.slice(0, iLeg) : corpo;
    const juntar = (ls) =>
      ls
        .filter((l) => !/^\s*#/.test(l))
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    const tags = (ls) => ls.filter((l) => /^\s*#/.test(l)).map((l) => l.trim()).join(' ');
    const hashtags = tags(depois);
    const legenda = juntar(depois);
    entradas.push({
      story: juntar(blocoStory),
      storyHashtags: tags(blocoStory),
      dia: atual.dia,
      mes: atual.mes,
      tema: atual.tema,
      temLegenda: iLeg >= 0,
      legenda,
      hashtags,
      observacao: antes.join('\n').trim(),
      expresso: Number(EXPRESSO.exec(atual.tema)?.[1] ?? 0) || null,
    });
    atual = null;
  };
  for (const linha of linhas) {
    const c = cabecalhoDaPeca(linha);
    if (c) {
      fechar();
      atual = { ...c, linhas: [] };
    } else if (atual) atual.linhas.push(linha);
  }
  fechar();
  return entradas;
}

/** Título da pauta: a primeira linha do docx se não for uma peça. */
export function tituloDoTexto(texto) {
  const primeira = texto
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean);
  return primeira && !CABECALHO.test(primeira) ? primeira : null;
}

const IGNORAR = /(pr[eé]via|\.zip$|\.docx?$|^~\$|^\.)/i;
const IMAGEM = /\.(png|jpe?g|webp)$/i;

/**
 * O que um arquivo da pasta é.
 * { ignorar } | { dia, mes, formato, expresso, seq }
 * A data é o primeiro "DD-MM" (com hífen ou ponto) válido no nome — o
 * sublinhado fica de fora de propósito: em "card-03_08-01" o 03 é a ordem.
 */
export function classificarArquivo(nome) {
  if (IGNORAR.test(nome) || !IMAGEM.test(nome)) return { ignorar: true };
  const base = nome.replace(IMAGEM, '');
  const expresso = EXPRESSO.exec(base.replace(/[-_]/g, ' '))?.[1];
  if (expresso) return { formato: 'email', expresso: Number(expresso), dia: null, mes: null, seq: 0 };

  let dia = null;
  let mes = null;
  for (const m of base.matchAll(/(?<!\d)(\d{1,2})[-.](\d{1,2})(?!\d)/g)) {
    const d = Number(m[1]);
    const mm = Number(m[2]);
    if (d >= 1 && d <= 31 && mm >= 1 && mm <= 12) {
      dia = d;
      mes = mm;
      break;
    }
  }
  const formato = /stor(y|ies)/i.test(base) ? 'story' : /reels?/i.test(base) ? 'reels' : 'feed';
  // "…-feed-2", "…_slide3": ordem do slide quando a peça tiver vários.
  const seq = Number(/(?:slide|feed|card|story)[-_ ]?(\d{1,2})$/i.exec(base)?.[1] ?? 0);
  return { formato, expresso: null, dia, mes, seq };
}

const TIPO_POR_FORMATO = { feed: 'estatico', story: 'story', reels: 'reels', email: 'email' };
const dd = (n) => String(n).padStart(2, '0');

/**
 * Casa entradas do docx com os arquivos e devolve o manifesto.
 * { manifesto, erros, avisos }. Com erro, o manifesto não deve ser publicado.
 */
export function montarManifesto({ texto, arquivos, ano, cliente, titulo }) {
  const erros = [];
  const avisos = [];
  const entradas = lerEntradas(texto);
  if (!entradas.length) erros.push('Nenhuma peça encontrada no docx (linhas no formato "DD/MM – tema").');
  if (!cliente) erros.push('Cliente não identificado: use --cliente (ex.: brb).');
  if (!ano) erros.push('Ano não identificado: use --ano (ex.: 2027).');

  const classificados = arquivos.map((nome) => ({ nome, ...classificarArquivo(nome) })).filter((a) => !a.ignorar);
  const usados = new Set();

  const pecas = [];
  for (const e of entradas) {
    const rotulo = `${dd(e.dia)}/${dd(e.mes)} – ${e.tema.slice(0, 50)}`;
    let artes;
    if (e.expresso) {
      artes = classificados.filter((a) => a.expresso === e.expresso);
    } else {
      // Mesma data: se houver mais de uma entrada não-Expresso no mesmo dia, é ambíguo.
      const irmas = entradas.filter((x) => !x.expresso && x.dia === e.dia && x.mes === e.mes);
      artes = classificados.filter((a) => !a.expresso && a.dia === e.dia && a.mes === e.mes);
      if (irmas.length > 1 && artes.length) {
        erros.push(`${rotulo}: há ${irmas.length} peças no docx com a mesma data; não dá para saber qual arte é de qual.`);
        continue;
      }
    }
    artes.forEach((a) => usados.add(a.nome));
    if (!artes.length) {
      // O Expresso é feito à mão: só entra quando a arte já está na pasta.
      if (e.expresso) avisos.push(`${rotulo}: sem arte na pasta; ficou de fora desta pauta.`);
      else erros.push(`${rotulo}: sem arte na pasta.`);
      continue;
    }

    // Legenda é exigida de quem não é story (o story tem a própria, ou nenhuma).
    const precisaLegenda = artes.some((a) => a.formato !== 'story');
    let legenda = e.legenda;
    if (precisaLegenda && (!e.temLegenda || !legenda)) {
      if (e.expresso && e.observacao) {
        legenda = e.observacao;
        avisos.push(`${rotulo}: sem "Legenda:" no docx; usei a observação da peça (Expresso é e-mail).`);
      } else {
        erros.push(`${rotulo}: sem legenda no docx.`);
      }
    }
    if (precisaLegenda && /\bXX\b/.test(legenda)) avisos.push(`${rotulo}: a legenda tem "XX" (dado a preencher).`);
    if (e.story && /\bXX\b/.test(e.story)) avisos.push(`${rotulo}: o texto do story tem "XX" (dado a preencher).`);

    // Uma peça por formato: o feed e o story do mesmo dia são aprovados separados.
    const porFormato = new Map();
    for (const a of artes) porFormato.set(a.formato, [...(porFormato.get(a.formato) ?? []), a]);
    for (const [formato, lista] of porFormato) {
      lista.sort((x, y) => x.seq - y.seq || x.nome.localeCompare(y.nome));
      const tipo = formato === 'feed' && lista.length > 1 ? 'carrossel' : TIPO_POR_FORMATO[formato];
      pecas.push({
        tipo,
        data: ano ? `${ano}-${dd(e.mes)}-${dd(e.dia)}` : null,
        arquivos: lista.map((a) => a.nome),
        legenda: formato === 'story' ? e.story : legenda,
        hashtags: formato === 'story' ? e.storyHashtags : e.hashtags,
        tema: e.tema,
        _ordem: `${dd(e.mes)}${dd(e.dia)}-${formato === 'feed' ? 0 : formato === 'story' ? 1 : 2}`,
      });
    }
  }

  const sobrando = classificados.filter((a) => !usados.has(a.nome));
  for (const a of sobrando)
    erros.push(
      a.dia
        ? `${a.nome}: arte de ${dd(a.dia)}/${dd(a.mes)} sem peça correspondente no docx.`
        : `${a.nome}: não consegui ler a data no nome do arquivo.`,
    );

  pecas.sort((x, y) => x._ordem.localeCompare(y._ordem));
  const manifesto = {
    cliente,
    titulo: titulo || tituloDoTexto(texto) || 'Pauta',
    pecas: pecas.map(({ _ordem, ...p }, i) => ({ id: `P${dd(i + 1)}`, ...p })),
  };
  return { manifesto, erros, avisos };
}

/** Resumo para o --dry-run: peça, data, arquivos, começo da legenda. */
export function resumoDoManifesto(manifesto, { largura = 70 } = {}) {
  const linhas = [`${manifesto.titulo} — cliente: ${manifesto.cliente} — ${manifesto.pecas.length} peça(s)`];
  for (const p of manifesto.pecas) {
    const inicio = (p.legenda ?? '').replace(/\s+/g, ' ').trim();
    linhas.push(
      `  ${p.id}  ${p.data ?? '—'}  ${p.tipo.padEnd(9)} ${p.arquivos.join(', ')}`,
      inicio
        ? `       “${inicio.length > largura ? `${inicio.slice(0, largura)}…` : inicio}”${p.hashtags ? `  ${p.hashtags.split(' ').length} hashtag(s)` : ''}`
        : '       (sem legenda)',
    );
  }
  return linhas.join('\n');
}

/** Cliente e ano pelo caminho ".../@CRIAÇÃO MIRADOR/2027/BRB/7767 - …/04 Enviar". */
export function pistasDoCaminho(caminho) {
  const partes = caminho.split('/').filter(Boolean);
  const iAno = partes.findIndex((p) => /^20\d{2}$/.test(p));
  return {
    ano: iAno >= 0 ? Number(partes[iAno]) : null,
    cliente: iAno >= 0 && partes[iAno + 1] ? partes[iAno + 1].toLowerCase() : null,
    job: iAno >= 0 && partes[iAno + 2] ? partes[iAno + 2] : null,
  };
}
