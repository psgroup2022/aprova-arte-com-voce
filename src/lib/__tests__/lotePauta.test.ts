import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { strToU8 as strToU8Bruto, zipSync } from 'fflate';
import { dimensoesDaImagem, DocxInvalido, lerDocx, mimeDaImagem } from '../lerDocx';
import {
  anoProvavel,
  desmarcarFeitas,
  montarDeArquivos,
  montarDoDocx,
  paraGravar,
  trocarPorOriginais,
} from '../lotePauta';

/**
 * A fixture é o docx de briefing real da BRB (job de janeiro/2027) com o texto
 * trocado por frases de exemplo e cada imagem trocada por uma cor lisa do mesmo
 * tamanho: a estrutura do Word (parágrafos, runs, imagens, feed + story no mesmo
 * parágrafo, Expresso sem legenda, "XX" a preencher) é a de verdade.
 */
// O TextEncoder do jsdom devolve Uint8Array de outro realm, e o zipSync do
// fflate o confundiria com uma pasta: copia para o Uint8Array daqui.
const strToU8 = (s: string) => new Uint8Array(strToU8Bruto(s));

const FIXTURE = path.join(__dirname, 'fixtures', 'briefing-exemplo.docx');
const dezembro = new Date('2026-12-17T12:00:00');

// ── Imagens mínimas: só o cabeçalho importa para as dimensões ───────────────
const png = (largura: number, altura: number) => {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, largura);
  new DataView(b.buffer).setUint32(20, altura);
  return b;
};
const jpeg = (largura: number, altura: number) => {
  // SOI, APP0 (16 bytes), SOF0 com altura/largura.
  const b = new Uint8Array([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
    0x00, 0x01, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0, 0, 0, 0, 0x03, 0, 0, 0,
  ]);
  new DataView(b.buffer).setUint16(25, altura);
  new DataView(b.buffer).setUint16(27, largura);
  return b;
};

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const p = (...runs: string[]) => `<w:p>${runs.join('')}</w:p>`;
const t = (s: string) => `<w:r><w:t xml:space="preserve">${s}</w:t></w:r>`;
const img = (rid: string) =>
  `<w:r><w:drawing><wp:inline><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="${rid}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;

/** Um docx sintético com o que a fixture real não tem. */
const docxSintetico = (corpo: string, midias: Record<string, Uint8Array>) => {
  const rels = Object.keys(midias)
    .map((nome, i) => `<Relationship Id="rId${i + 1}" Type="image" Target="media/${nome}"/>`)
    .join('');
  return zipSync({
    'word/document.xml': strToU8(
      `<?xml version="1.0"?><w:document xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="wp" xmlns:a="a" xmlns:pic="pic" xmlns:v="v" xmlns:mc="mc"><w:body>${corpo}</w:body></w:document>`,
    ),
    'word/_rels/document.xml.rels': strToU8(
      `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`,
    ),
    ...Object.fromEntries(Object.entries(midias).map(([n, b]) => [`word/media/${n}`, b])),
  });
};

describe('lerDocx', () => {
  it('lê texto e imagens do docx real na ordem do documento', () => {
    const blocos = lerDocx(new Uint8Array(readFileSync(FIXTURE)));
    const imagens = blocos.filter((b) => b.tipo === 'imagem');
    expect(imagens).toHaveLength(18);
    expect(blocos[0]).toEqual({ tipo: 'texto', texto: '04/01 – Tema de exemplo 1' });
    expect(blocos[1]).toMatchObject({ tipo: 'imagem', nome: 'image1.png', mime: 'image/png' });
    expect(blocos[2]).toEqual({ tipo: 'texto', texto: 'Legenda:' });
  });

  it('dimensões de PNG e JPEG pelo cabeçalho', () => {
    expect(dimensoesDaImagem(png(1080, 1350))).toEqual({ largura: 1080, altura: 1350 });
    expect(dimensoesDaImagem(jpeg(664, 1180))).toEqual({ largura: 664, altura: 1180 });
    expect(dimensoesDaImagem(new Uint8Array([1, 2, 3]))).toBeNull();
    const reais = lerDocx(new Uint8Array(readFileSync(FIXTURE))).filter((b) => b.tipo === 'imagem');
    // O feed vem do Word como JPEG 850×1063; o story, 664×1180.
    expect(reais.map((b) => b.tipo === 'imagem' && dimensoesDaImagem(b.bytes))).toContainEqual({
      largura: 664,
      altura: 1180,
    });
  });

  it('o tipo vem da assinatura, não da extensão', () => {
    expect(mimeDaImagem(png(1, 1), 'x.jpg')).toBe('image/png');
    expect(mimeDaImagem(jpeg(1, 1), 'x.png')).toBe('image/jpeg');
    expect(mimeDaImagem(new Uint8Array(12), 'x.emf')).toBeNull();
  });

  it('recusa o que não é docx', () => {
    expect(() => lerDocx(strToU8('não sou um zip'))).toThrow(DocxInvalido);
    expect(() => lerDocx(zipSync({ 'outra/coisa.xml': strToU8('<a/>') }))).toThrow(
      /corpo de um documento/,
    );
  });

  it('quebra de linha, VML antigo, campo e AlternateContent', () => {
    const docx = docxSintetico(
      p(t('linha 1'), '<w:r><w:br/></w:r>', t('linha 2')) +
        p('<w:r><w:instrText>HYPERLINK "https://x"</w:instrText></w:r>', t('link visível')) +
        p(
          `<mc:AlternateContent><mc:Choice>${img('rId1')}</mc:Choice><mc:Fallback>${img('rId1')}</mc:Fallback></mc:AlternateContent>`,
        ) +
        p('<w:r><w:pict><v:shape><v:imagedata r:id="rId2"/></v:shape></w:pict></w:r>') +
        p('<w:r><w:delText>apagado</w:delText></w:r>'),
      { 'a.png': png(10, 10), 'b.jpeg': jpeg(10, 10) },
    );
    expect(lerDocx(docx)).toEqual([
      { tipo: 'texto', texto: 'linha 1\nlinha 2' },
      { tipo: 'texto', texto: 'link visível' },
      expect.objectContaining({ tipo: 'imagem', nome: 'a.png' }),
      expect.objectContaining({ tipo: 'imagem', nome: 'b.jpeg', mime: 'image/jpeg' }),
    ]);
  });
});

describe('montarDoDocx', () => {
  const lote = () =>
    montarDoDocx(lerDocx(new Uint8Array(readFileSync(FIXTURE))), { referencia: dezembro });

  it('o docx real vira as 18 peças do dry-run do publicar-pauta', () => {
    const { pecas, avisos } = lote();
    expect(avisos).toEqual([]);
    expect(pecas.map((p) => `${p.data?.slice(5)} ${p.tipo}`)).toEqual([
      '01-04 estatico',
      '01-06 estatico',
      '01-08 estatico',
      '01-11 estatico',
      '01-12 estatico',
      '01-13 estatico',
      '01-15 estatico',
      '01-19 email',
      '01-20 email',
      '01-21 estatico',
      '01-21 story',
      '01-22 estatico',
      '01-24 estatico',
      '01-27 estatico',
      '01-28 estatico',
      '01-28 story',
      '01-29 estatico',
      '01-29 email',
    ]);
    // Pauta de janeiro montada em dezembro: o ano é o seguinte.
    expect(pecas[0].data).toBe('2027-01-04');
    expect(pecas.every((p) => p.artes.length === 1 && p.incluir)).toBe(true);
  });

  it('legenda e hashtags separadas; story sem legenda; e-mail sem texto avisa', () => {
    const { pecas } = lote();
    expect(pecas[0].legenda).toBe(
      // Um parágrafo do Word = um parágrafo da legenda, com linha em branco entre eles.
      'Parágrafo de exemplo 1, sem conteúdo do cliente.\n\nParágrafo de exemplo 2, sem conteúdo do cliente.\n\nParágrafo de exemplo 3, sem conteúdo do cliente.',
    );
    expect(pecas[0].hashtags).toBe('#Exemplo1 #Pauta #Teste');
    const story = pecas.find((p) => p.tipo === 'story')!;
    expect(story).toMatchObject({ legenda: '', hashtags: '', avisos: [] });
    expect(story.artes[0].nome).toMatch(/story/);
    const email = pecas.find((p) => p.tipo === 'email')!;
    expect(email.tema).toMatch(/^Expresso nº 70/);
    expect(email.avisos).toEqual(['Sem texto no docx (e-mail).']);
    const xx = pecas.find((p) => p.data === '2027-01-22')!;
    expect(xx.avisos).toEqual(['A legenda tem "XX" (dado a preencher).']);
  });

  it('carrossel, imagem fora de peça, Expresso e peça sem imagem', () => {
    const docx = docxSintetico(
      p(img('rId1')) + // logo antes da primeira peça
        p(t('05/01 (seg.) – Carrossel de dicas')) +
        p(img('rId2'), img('rId3'), img('rId4')) +
        p(t('Legenda:')) +
        p(t('Texto do carrossel.')) +
        p(t('#Dicas')) +
        p(t('07/01 – Sem arte ainda')) +
        p(t('Legenda:')) +
        p(t('Vai ter arte.')) +
        p(t('09/01 – Expresso nº 9 | Aviso')) +
        p(t('PROVA PARA REVISÃO')) +
        p(t('10/01 – Expresso nº 10 | Sem arte')),
      {
        'logo.png': png(300, 100),
        's1.png': png(1080, 1350),
        's2.png': png(1080, 1350),
        's3.png': png(1080, 1920),
      },
    );
    const { pecas, avisos } = montarDoDocx(lerDocx(docx), { referencia: dezembro });
    expect(avisos).toEqual([
      '1 imagem(ns) antes da primeira peça (capa, logo) ficaram de fora.',
      '09/01 – Expresso nº 9 | Aviso: Expresso sem arte no docx; ficou de fora.',
      '10/01 – Expresso nº 10 | Sem arte: Expresso sem arte no docx; ficou de fora.',
    ]);
    expect(pecas.map((x) => [x.tipo, x.artes.length, x.legenda, x.avisos])).toEqual([
      ['carrossel', 2, 'Texto do carrossel.', []],
      ['story', 1, '', []],
      ['estatico', 0, 'Vai ter arte.', ['Sem imagem no docx: suba a arte depois.']],
    ]);
    expect(pecas[0].hashtags).toBe('#Dicas');
    // Expresso sem imagem fica de fora com aviso (regra do publicar-pauta).
    expect(pecas.some((x) => x.tema.includes('nº 9'))).toBe(false);
  });

  it('Expresso com arte e sem "Legenda:" usa a observação', () => {
    const docx = docxSintetico(
      p(t('09/01 – Expresso nº 9 | Aviso')) + p(img('rId1')) + p(t('PROVA PARA REVISÃO')),
      { 'e.png': png(1080, 1920) },
    );
    const [peca] = montarDoDocx(lerDocx(docx), { referencia: dezembro }).pecas;
    expect(peca).toMatchObject({
      tipo: 'email',
      legenda: 'PROVA PARA REVISÃO',
      avisos: ['Sem "Legenda:" no docx; usei a observação da peça.'],
      casamento: { expresso: 9, formato: 'email' },
    });
  });

  it('docx sem peças avisa', () => {
    const docx = docxSintetico(p(t('Só um texto qualquer')), {});
    const r = montarDoDocx(lerDocx(docx));
    expect(r.pecas).toEqual([]);
    expect(r.avisos[0]).toMatch(/DD\/MM – tema/);
  });
});

describe('anoProvavel', () => {
  it('escolhe o ano mais perto da referência', () => {
    expect(anoProvavel(4, 1, dezembro)).toBe(2027);
    expect(anoProvavel(20, 12, dezembro)).toBe(2026);
    expect(anoProvavel(28, 12, new Date('2027-01-05T12:00:00'))).toBe(2026);
    expect(anoProvavel(15, 6, new Date('2027-03-01T12:00:00'))).toBe(2027);
  });
});

const arquivo = (nome: string) => new File([new Uint8Array([1])], nome, { type: 'image/png' });

describe('montarDeArquivos', () => {
  it('pastas da BRB e da VWPP: uma peça por dia e formato', () => {
    const { pecas, avisos } = montarDeArquivos(
      [
        '7767-21-01-story.png',
        '7767-21-01-feed.png',
        '7767-04-01-feed.png',
        '7767-Expresso-70-PROVA.png',
        '7767-Previa.jpg',
        'card-03_08-01_generosidade.png',
        'leia-me.txt',
      ].map(arquivo),
      { referencia: dezembro },
    );
    expect(pecas.map((x) => `${x.data} ${x.tipo} ${x.artes.map((a) => a.nome).join('+')}`)).toEqual(
      [
        '2027-01-04 estatico 7767-04-01-feed.png',
        '2027-01-08 estatico card-03_08-01_generosidade.png',
        '2027-01-21 estatico 7767-21-01-feed.png',
        '2027-01-21 story 7767-21-01-story.png',
        'null email 7767-Expresso-70-PROVA.png',
      ],
    );
    expect(pecas.at(-1)!.avisos).toEqual(['Sem data no nome do arquivo.']);
    expect(avisos).toEqual([
      '7767-Previa.jpg: parece prévia ou arquivo de apoio; ficou de fora.',
      'leia-me.txt: não é imagem; ficou de fora.',
    ]);
  });

  it('mesmo dia em vários arquivos vira carrossel, na ordem do slide', () => {
    const { pecas } = montarDeArquivos(
      ['post-12-01-feed-10.png', 'post-12-01-feed-2.png', 'post-12-01-feed-1.png'].map(arquivo),
      { referencia: dezembro },
    );
    expect(pecas).toHaveLength(1);
    expect(pecas[0].tipo).toBe('carrossel');
    expect(pecas[0].artes.map((a) => a.nome)).toEqual([
      'post-12-01-feed-1.png',
      'post-12-01-feed-2.png',
      'post-12-01-feed-10.png',
    ]);
  });

  it('sem data: agrupa pelo nome sem o número do slide', () => {
    const { pecas } = montarDeArquivos(
      ['praia-2.png', 'praia-1.png', 'IMG_1234.png', 'IMG_1235.png'].map(arquivo),
    );
    expect(pecas.map((x) => [x.tipo, x.artes.map((a) => a.nome)])).toEqual([
      ['estatico', ['IMG_1234.png']],
      ['estatico', ['IMG_1235.png']],
      ['carrossel', ['praia-1.png', 'praia-2.png']],
    ]);
  });
});

describe('trocarPorOriginais', () => {
  it('cada PNG da pasta entra no lugar da imagem da peça com a mesma data e formato', () => {
    const { pecas } = montarDoDocx(lerDocx(new Uint8Array(readFileSync(FIXTURE))), {
      referencia: dezembro,
    });
    const r = trocarPorOriginais(
      pecas,
      [
        '7767-04-01-feed.png',
        '7767-21-01-story.png',
        '7767-Expresso-71-PROVA.png',
        '7767-30-01-feed.png',
        '7767-Previa.jpg',
      ].map(arquivo),
    );
    expect(r.trocadas).toBe(3);
    expect(r.sobrando).toEqual(['7767-30-01-feed.png']);
    expect(r.ignorados).toEqual(['7767-Previa.jpg']);
    const nomes = r.pecas.map((x) => x.artes[0]?.nome);
    expect(nomes[0]).toBe('7767-04-01-feed.png');
    expect(nomes[8]).toBe('7767-Expresso-71-PROVA.png');
    expect(nomes[10]).toBe('7767-21-01-story.png');
    // O feed do dia 21 continua com a imagem do docx.
    expect(nomes[9]).toMatch(/^arte-21-01/);
    // Duas originais no mesmo dia de feed: vira carrossel.
    const c = trocarPorOriginais(pecas, ['x-04-01-feed-1.png', 'x-04-01-feed-2.png'].map(arquivo));
    expect(c.pecas[0]).toMatchObject({ tipo: 'carrossel' });
    expect(c.pecas[0].artes).toHaveLength(2);
  });
});

describe('gravar', () => {
  it('só as marcadas; depois de uma falha, desmarca as que já entraram', () => {
    const { pecas } = montarDeArquivos(
      ['a-01-02-feed.png', 'a-02-02-feed.png', 'a-03-02-feed.png', 'a-04-02-feed.png'].map(arquivo),
      { referencia: dezembro },
    );
    const marcadas = pecas.map((x, i) => (i === 1 ? { ...x, incluir: false } : x));
    expect(paraGravar(marcadas).map((x) => x.dados.data)).toEqual([
      '2027-02-01',
      '2027-02-03',
      '2027-02-04',
    ]);
    const depois = desmarcarFeitas(marcadas, 2);
    expect(depois.map((x) => x.incluir)).toEqual([false, false, false, true]);
    expect(paraGravar(depois)[0].dados).toEqual({
      tipo: 'estatico',
      data: '2027-02-04',
      legenda: '',
      hashtags: '',
    });
  });
});
