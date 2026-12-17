import { unzipSync } from 'fflate';

/**
 * Lê o .docx de briefing no navegador: o texto e as imagens embutidas, na ordem
 * em que aparecem no documento.
 *
 * Por que aqui e não numa Edge Function: o docx tem ~10 MB de imagens que vão
 * virar artes de qualquer jeito, e elas já sobem do navegador (redimensionadas
 * para 1400 px). Ler no servidor seria subir o docx inteiro para depois baixar
 * as imagens de volta. E o arquivo não sai da máquina antes de alguém conferir.
 *
 * O docx é um zip: `word/document.xml` (texto, com a referência de cada imagem
 * no lugar dela), `word/_rels/document.xml.rels` (referência → arquivo) e
 * `word/media/*`. O fflate abre o zip sem `eval` (o CSP de produção barra), e
 * o XML vai pelo DOMParser do próprio navegador.
 */

export type BlocoDocx =
  | { tipo: 'texto'; texto: string }
  | { tipo: 'imagem'; nome: string; mime: string; bytes: Uint8Array };

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
};

/** O tipo pela assinatura do arquivo; a extensão só desempata. */
export const mimeDaImagem = (bytes: Uint8Array, nome = ''): string | null => {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
    return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg';
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return 'image/gif';
  if (bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50)
    return 'image/webp';
  return MIME[nome.split('.').pop()?.toLowerCase() ?? ''] ?? null;
};

/**
 * Largura e altura lidas do cabeçalho (PNG e JPEG), sem decodificar a imagem.
 * Serve para separar o story (9:16) do feed (4:5) quando o docx traz os dois.
 */
export const dimensoesDaImagem = (
  bytes: Uint8Array,
): { largura: number; altura: number } | null => {
  const u32 = (i: number) =>
    ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0;
  const u16 = (i: number) => (bytes[i] << 8) | bytes[i + 1];
  const tipo = mimeDaImagem(bytes);
  if (tipo === 'image/png' && bytes.length >= 24) return { largura: u32(16), altura: u32(20) };
  if (tipo === 'image/jpeg') {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) {
        i++;
        continue;
      }
      const marca = bytes[i + 1];
      // SOF0..SOF15, menos DHT (C4), JPG (C8) e DAC (CC): é onde está o tamanho.
      if (marca >= 0xc0 && marca <= 0xcf && marca !== 0xc4 && marca !== 0xc8 && marca !== 0xcc)
        return { altura: u16(i + 5), largura: u16(i + 7) };
      if (marca === 0xd8 || marca === 0x01 || (marca >= 0xd0 && marca <= 0xd7)) {
        i += 2;
        continue;
      }
      i += 2 + u16(i + 2);
    }
  }
  return null;
};

const ehElemento = (n: Node): n is Element => n.nodeType === 1;

/** Caminho do arquivo no zip a partir do Target do .rels (relativo a word/). */
const resolverAlvo = (alvo: string) => {
  if (alvo.startsWith('/')) return alvo.slice(1);
  const partes = ['word', ...alvo.split('/')];
  const saida: string[] = [];
  for (const p of partes) {
    if (p === '..') saida.pop();
    else if (p && p !== '.') saida.push(p);
  }
  return saida.join('/');
};

const decodificar = (bytes: Uint8Array) => new TextDecoder('utf-8').decode(bytes);

export class DocxInvalido extends Error {}

/**
 * Blocos do documento em ordem: cada parágrafo vira um bloco de texto (linhas
 * quebradas com Shift+Enter viram "\n") e cada imagem vira um bloco de imagem
 * no ponto em que aparece. Parágrafos vazios ficam de fora.
 */
export const lerDocx = (arquivo: Uint8Array): BlocoDocx[] => {
  let zip: Record<string, Uint8Array>;
  try {
    zip = unzipSync(arquivo, {
      filter: (f) =>
        f.name === 'word/document.xml' ||
        f.name === 'word/_rels/document.xml.rels' ||
        f.name.startsWith('word/media/'),
    });
  } catch {
    throw new DocxInvalido('Não consegui abrir o arquivo. Ele é um .docx do Word?');
  }
  const xml = zip['word/document.xml'];
  if (!xml) throw new DocxInvalido('O arquivo não tem o corpo de um documento do Word.');

  const parser = new DOMParser();
  const alvos = new Map<string, string>();
  const rels = zip['word/_rels/document.xml.rels'];
  if (rels) {
    const doc = parser.parseFromString(decodificar(rels), 'application/xml');
    for (const r of Array.from(doc.getElementsByTagName('*')))
      if (r.localName === 'Relationship' && r.getAttribute('Id') && r.getAttribute('Target'))
        alvos.set(r.getAttribute('Id')!, resolverAlvo(r.getAttribute('Target')!));
  }

  const doc = parser.parseFromString(decodificar(xml), 'application/xml');
  if (doc.getElementsByTagName('parsererror').length)
    throw new DocxInvalido('O texto do documento está corrompido.');

  const blocos: BlocoDocx[] = [];
  let texto = '';
  const soltarTexto = () => {
    const t = texto.replace(/[ \t]+\n/g, '\n').trim();
    if (t) blocos.push({ tipo: 'texto', texto: t });
    texto = '';
  };
  const imagem = (id: string | null) => {
    const caminho = id ? alvos.get(id) : undefined;
    const bytes = caminho ? zip[caminho] : undefined;
    if (!caminho || !bytes) return;
    const mime = mimeDaImagem(bytes, caminho);
    // EMF/WMF (gráfico do Office) não abre no navegador: fica de fora.
    if (!mime) return;
    soltarTexto();
    blocos.push({ tipo: 'imagem', nome: caminho.split('/').pop()!, mime, bytes });
  };

  const atributo = (el: Element, local: string) => {
    for (const a of Array.from(el.attributes)) if (a.localName === local) return a.value;
    return null;
  };

  const visitar = (no: Node) => {
    if (!ehElemento(no)) return;
    switch (no.localName) {
      case 't':
        texto += no.textContent ?? '';
        return;
      case 'tab':
        texto += ' ';
        return;
      case 'br':
      case 'cr':
        texto += '\n';
        return;
      case 'blip': // DrawingML: <a:blip r:embed="rId7"/>
        imagem(atributo(no, 'embed'));
        return;
      case 'imagedata': // VML antigo: <v:imagedata r:id="rId7"/>
        imagem(atributo(no, 'id'));
        return;
      case 'Fallback': // mc:AlternateContent repete o desenho para Word antigo
      case 'instrText': // código de campo (HYPERLINK "…"), não é texto visível
      case 'delText': // texto apagado com controle de alterações
        return;
      case 'p':
        for (const filho of Array.from(no.childNodes)) visitar(filho);
        soltarTexto();
        return;
      default:
        for (const filho of Array.from(no.childNodes)) visitar(filho);
    }
  };
  const corpo = Array.from(doc.getElementsByTagName('*')).find((e) => e.localName === 'body');
  if (corpo) visitar(corpo);
  soltarTexto();
  return blocos;
};
