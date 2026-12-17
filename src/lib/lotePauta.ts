import {
  cabecalhoDaPeca,
  classificarArquivo,
  lerEntradas,
} from '../../scripts/lib/pasta-do-job.mjs';
import { dimensoesDaImagem, type BlocoDocx } from './lerDocx';
import type { DadosPeca, TipoPeca } from './montarPauta';

/**
 * Montar várias peças de uma vez, com prévia antes de gravar.
 *
 * Duas entradas:
 *   - o .docx de briefing que o bot gera (texto + imagens embutidas): cada
 *     "DD/MM – tema" vira peça, com a legenda, as hashtags e as imagens que
 *     estão debaixo dele;
 *   - várias artes soltas: o nome do arquivo diz a data e o formato, e artes
 *     do mesmo dia e formato viram um carrossel.
 *
 * As regras de leitura são as do `publicar-pauta` (scripts/lib/pasta-do-job):
 * mesmo cabeçalho, mesma legenda, mesmo Expresso, mesmo story sem legenda.
 * Tudo aqui é puro: blocos e nomes entram, propostas saem.
 */

export interface ArteProposta {
  nome: string;
  blob: Blob;
}

/** O que liga a peça às artes originais da pasta (para trocar as do docx). */
export interface Casamento {
  dia: number | null;
  mes: number | null;
  formato: 'feed' | 'story' | 'reels' | 'email';
  expresso: number | null;
}

export interface PecaProposta {
  chave: string;
  incluir: boolean;
  tipo: TipoPeca;
  /** yyyy-mm-dd */
  data: string | null;
  tema: string;
  legenda: string;
  hashtags: string;
  artes: ArteProposta[];
  avisos: string[];
  casamento: Casamento;
}

/** Uma peça do lote, já conferida na prévia: o que o hook grava. */
export interface PecaDoLote {
  dados: DadosPeca;
  artes: ArteProposta[];
}

/** Falhou no meio: `feitas` peças (as primeiras marcadas) já foram gravadas. */
export class ErroDoLote extends Error {
  constructor(
    mensagem: string,
    readonly feitas: number,
  ) {
    super(mensagem);
  }
}

/** Desmarca as `feitas` primeiras peças marcadas: "Criar" de novo continua dali. */
export const desmarcarFeitas = (pecas: PecaProposta[], feitas: number) => {
  let resta = feitas;
  return pecas.map((p) => (p.incluir && resta-- > 0 ? { ...p, incluir: false } : p));
};

export const paraGravar = (pecas: PecaProposta[]): PecaDoLote[] =>
  pecas
    .filter((p) => p.incluir)
    .map((p) => ({
      dados: { tipo: p.tipo, data: p.data, legenda: p.legenda, hashtags: p.hashtags },
      artes: p.artes,
    }));

export interface Lote {
  pecas: PecaProposta[];
  /** Avisos que não são de uma peça (imagem fora de peça, arquivo ignorado). */
  avisos: string[];
}

const dd = (n: number) => String(n).padStart(2, '0');
const rotulo = (dia: number | null, mes: number | null, tema: string) =>
  `${dia && mes ? `${dd(dia)}/${dd(mes)}` : 'Sem data'}${tema ? ` – ${tema.slice(0, 50)}` : ''}`;

/**
 * O ano de um "DD/MM": o mais perto da data de referência (o prazo da pauta,
 * ou hoje). Pauta de janeiro montada em dezembro cai no ano seguinte.
 */
export const anoProvavel = (dia: number, mes: number, referencia: Date) => {
  const base = referencia.getFullYear();
  const t = referencia.getTime();
  return [base - 1, base, base + 1].reduce((melhor, ano) =>
    Math.abs(Date.UTC(ano, mes - 1, dia) - t) < Math.abs(Date.UTC(melhor, mes - 1, dia) - t)
      ? ano
      : melhor,
  );
};

export const dataIso = (dia: number | null, mes: number | null, referencia: Date) =>
  dia && mes ? `${anoProvavel(dia, mes, referencia)}-${dd(mes)}-${dd(dia)}` : null;

/** Mais alta que 16:10 em pé é story (9:16 = 1,78); o feed é 4:5 (1,25) ou 1:1. */
export const formatoPelaProporcao = (bytes: Uint8Array): 'story' | 'feed' => {
  const d = dimensoesDaImagem(bytes);
  return d && d.altura / d.largura >= 1.6 ? 'story' : 'feed';
};

const TIPO: Record<Casamento['formato'], TipoPeca> = {
  feed: 'estatico',
  story: 'story',
  reels: 'reels',
  email: 'email',
};
const tipoDoGrupo = (formato: Casamento['formato'], quantas: number): TipoPeca =>
  formato === 'feed' && quantas > 1 ? 'carrossel' : TIPO[formato];

const EXTENSAO: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

// ── Docx ────────────────────────────────────────────────────────────────────

/**
 * Propostas a partir dos blocos do docx (`lerDocx`). A imagem pertence à peça
 * cujo cabeçalho veio antes dela.
 */
export const montarDoDocx = (
  blocos: BlocoDocx[],
  { referencia = new Date(), prefixo = 'arte' }: { referencia?: Date; prefixo?: string } = {},
): Lote => {
  const avisos: string[] = [];
  const linhas: string[] = [];
  const imagensPorEntrada: Array<Array<Extract<BlocoDocx, { tipo: 'imagem' }>>> = [];
  let entrada = -1;
  let foraDePeca = 0;
  for (const b of blocos) {
    if (b.tipo === 'texto') {
      for (const l of b.texto.split('\n')) {
        if (cabecalhoDaPeca(l)) {
          entrada++;
          imagensPorEntrada[entrada] = [];
        }
        linhas.push(l);
      }
      linhas.push('');
    } else if (entrada >= 0) imagensPorEntrada[entrada].push(b);
    else foraDePeca++;
  }
  if (foraDePeca)
    avisos.push(`${foraDePeca} imagem(ns) antes da primeira peça (capa, logo) ficaram de fora.`);

  const entradas = lerEntradas(linhas.join('\n'));
  if (!entradas.length)
    avisos.push('Não achei nenhuma peça no docx. Cada peça começa com uma linha "DD/MM – tema".');

  const pecas: PecaProposta[] = [];
  entradas.forEach((e, i) => {
    const nome = rotulo(e.dia, e.mes, e.tema);
    const imagens = imagensPorEntrada[i] ?? [];
    const data = dataIso(e.dia, e.mes, referencia);
    if (!imagens.length && e.expresso) {
      // Mesma regra do publicar-pauta: o Expresso é feito à mão e só entra com arte.
      avisos.push(`${nome}: Expresso sem arte no docx; ficou de fora.`);
      return;
    }

    const grupos = new Map<Casamento['formato'], ArteProposta[]>();
    imagens.forEach((img, j) => {
      const formato = e.expresso ? 'email' : formatoPelaProporcao(img.bytes);
      const arte = {
        nome: `${prefixo}-${dd(e.dia)}-${dd(e.mes)}${formato === 'feed' ? '' : `-${formato}`}-${j + 1}.${EXTENSAO[img.mime] ?? 'png'}`,
        blob: new Blob([img.bytes as BlobPart], { type: img.mime }),
      };
      grupos.set(formato, [...(grupos.get(formato) ?? []), arte]);
    });
    if (!grupos.size) grupos.set(e.expresso ? 'email' : 'feed', []);

    let legendaFeed = e.legenda;
    const avisosFeed: string[] = [];
    if (!e.temLegenda || !legendaFeed) {
      if (e.expresso && e.observacao) {
        legendaFeed = e.observacao;
        avisosFeed.push('Sem "Legenda:" no docx; usei a observação da peça.');
      } else avisosFeed.push(e.expresso ? 'Sem texto no docx (e-mail).' : 'Sem legenda no docx.');
    }
    if (/\bXX\b/.test(legendaFeed)) avisosFeed.push('A legenda tem "XX" (dado a preencher).');

    for (const [formato, artes] of grupos) {
      const story = formato === 'story';
      const avisosPeca = story
        ? /\bXX\b/.test(e.story)
          ? ['O texto do story tem "XX" (dado a preencher).']
          : []
        : [...avisosFeed];
      if (!artes.length) avisosPeca.unshift('Sem imagem no docx: suba a arte depois.');
      pecas.push({
        chave: `${i}-${formato}`,
        incluir: true,
        tipo: tipoDoGrupo(formato, artes.length),
        data,
        tema: e.tema,
        legenda: story ? e.story : legendaFeed,
        hashtags: story ? e.storyHashtags : e.hashtags,
        artes,
        avisos: avisosPeca,
        casamento: { dia: e.dia, mes: e.mes, formato, expresso: e.expresso },
      });
    }
  });
  return { pecas, avisos };
};

// ── Artes soltas ────────────────────────────────────────────────────────────

type Classificado = Exclude<ReturnType<typeof classificarArquivo>, { ignorar: true }>;
const classificar = (nome: string) => {
  const c = classificarArquivo(nome);
  return c.ignorar ? null : (c);
};

const IMAGEM = /\.(png|jpe?g|webp|gif)$/i;
/** "arte-2.png" e "arte_3.png" são slides de "arte"; "IMG_1234" não (4 dígitos). */
const baseSemSlide = (nome: string) =>
  nome
    .replace(IMAGEM, '')
    .replace(/[-_ ](slide)?\d{1,2}$/i, '')
    .toLowerCase();

/**
 * Propostas a partir de várias artes soltas. Agrupa pelo nome:
 *   - Expresso nº N → uma peça de e-mail por número;
 *   - "DD-MM" no nome → uma peça por dia e formato (feed, story, reels); duas ou
 *     mais artes de feed no mesmo dia viram carrossel, na ordem do slide;
 *   - sem data → agrupa pelo nome sem o número do slide ("praia-1", "praia-2").
 * A legenda fica em branco para preencher na prévia.
 */
export const montarDeArquivos = (
  arquivos: File[],
  { referencia = new Date() }: { referencia?: Date } = {},
): Lote => {
  const avisos: string[] = [];
  const grupos = new Map<
    string,
    { casamento: Casamento; itens: Array<{ arquivo: File; seq: number }>; tema: string }
  >();
  for (const arquivo of arquivos) {
    if (!IMAGEM.test(arquivo.name)) {
      avisos.push(`${arquivo.name}: não é imagem; ficou de fora.`);
      continue;
    }
    const c = classificar(arquivo.name);
    if (!c) {
      avisos.push(`${arquivo.name}: parece prévia ou arquivo de apoio; ficou de fora.`);
      continue;
    }
    const formato = c.formato as Casamento['formato'];
    const chave = c.expresso
      ? `expresso-${c.expresso}`
      : c.dia
        ? `${dd(c.mes!)}-${dd(c.dia)}-${formato}`
        : `nome-${baseSemSlide(arquivo.name)}`;
    const g = grupos.get(chave) ?? {
      casamento: { dia: c.dia, mes: c.mes, formato, expresso: c.expresso },
      itens: [],
      tema: c.expresso ? `Expresso nº ${c.expresso}` : c.dia ? '' : baseSemSlide(arquivo.name),
    };
    g.itens.push({ arquivo, seq: c.seq });
    grupos.set(chave, g);
  }

  const ordemFormato = { feed: 0, story: 1, reels: 2, email: 3 };
  const pecas = [...grupos.entries()]
    .map(([chave, g]): PecaProposta => {
      g.itens.sort(
        (a, b) =>
          a.seq - b.seq || a.arquivo.name.localeCompare(b.arquivo.name, 'pt-BR', { numeric: true }),
      );
      const { dia, mes } = g.casamento;
      return {
        chave,
        incluir: true,
        tipo: tipoDoGrupo(g.casamento.formato, g.itens.length),
        data: dataIso(dia, mes, referencia),
        tema: g.tema,
        legenda: '',
        hashtags: '',
        artes: g.itens.map((i) => ({ nome: i.arquivo.name, blob: i.arquivo })),
        avisos: dia ? [] : ['Sem data no nome do arquivo.'],
        casamento: g.casamento,
      };
    })
    .sort((a, b) => {
      const da = a.data ?? '9999';
      const db = b.data ?? '9999';
      return (
        da.localeCompare(db) ||
        ordemFormato[a.casamento.formato] - ordemFormato[b.casamento.formato] ||
        a.chave.localeCompare(b.chave)
      );
    });
  return { pecas, avisos };
};

// ── Trocar as imagens do docx pelas originais ───────────────────────────────

/**
 * O Word comprime as imagens do docx (o feed chega a 850 px). Se a equipe
 * soltar os PNG da pasta, cada um substitui as imagens da peça com a mesma
 * data e formato (ou o mesmo Expresso). Devolve as peças novas e o que sobrou.
 */
export const trocarPorOriginais = (
  pecas: PecaProposta[],
  arquivos: File[],
): { pecas: PecaProposta[]; trocadas: number; sobrando: string[]; ignorados: string[] } => {
  const porPeca = new Map<string, Array<{ arquivo: File; seq: number }>>();
  const sobrando: string[] = [];
  const ignorados: string[] = [];
  for (const arquivo of arquivos) {
    const c = classificar(arquivo.name);
    if (!c) {
      ignorados.push(arquivo.name);
      continue;
    }
    const alvo =
      c &&
      pecas.find((p) =>
        c.expresso
          ? p.casamento.expresso === c.expresso
          : !p.casamento.expresso &&
            p.casamento.dia === c.dia &&
            p.casamento.mes === c.mes &&
            p.casamento.formato === c.formato,
      );
    if (!alvo) {
      sobrando.push(arquivo.name);
      continue;
    }
    porPeca.set(alvo.chave, [...(porPeca.get(alvo.chave) ?? []), { arquivo, seq: c.seq }]);
  }
  const novas = pecas.map((p) => {
    const lista = porPeca.get(p.chave);
    if (!lista) return p;
    lista.sort(
      (a, b) =>
        a.seq - b.seq || a.arquivo.name.localeCompare(b.arquivo.name, 'pt-BR', { numeric: true }),
    );
    return {
      ...p,
      tipo: p.casamento.formato === 'feed' ? tipoDoGrupo('feed', lista.length) : p.tipo,
      artes: lista.map((i) => ({ nome: i.arquivo.name, blob: i.arquivo as Blob })),
      avisos: p.avisos.filter((a) => !a.startsWith('Sem imagem')),
    };
  });
  return { pecas: novas, trocadas: porPeca.size, sobrando, ignorados };
};
