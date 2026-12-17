import { describe, expect, it } from 'vitest';
import {
  classificarArquivo,
  lerEntradas,
  montarManifesto,
  pistasDoCaminho,
  resumoDoManifesto,
  tituloDoTexto,
} from '../../scripts/lib/pasta-do-job.mjs';
import { validarManifesto } from '../../scripts/lib/aprovaarte.mjs';

// Texto sintético no formato dos briefings reais (saída do `textutil -convert txt`).
const BRB = `04/01 – Retomada do atendimento: fim do recesso.

Legenda:
Primeiro parágrafo da legenda.
Segundo parágrafo.
#Tag1 #Tag2





6/01 – Assistente virtual: dúvidas de início de ano.

Legenda:
Legenda do dia seis.
#Tag3
19/01 – Expresso nº 70 | Pagamento de benefícios
PROVA PARA REVISÃO   •   Data aguarda confirmação.

21/01 – Informativo do mês.
${'\u00a0'.repeat(5)}
Legenda:
O informativo de dezembro está disponível em XX/01.
#Tag4
`;

const VWPP = `PAUTA REDES SOCIAIS VWPP – JANEIRO 2027

04/01 (seg.) – Janeiro Branco: saúde emocional

Legenda:
Texto do Janeiro Branco.
#JaneiroBranco
08/01 (sex.) – Generosidade

Legenda:
Texto da generosidade.
#Generosidade
`;

describe('lerEntradas', () => {
  it('lê data, tema, legenda e hashtags; aceita dia com um dígito e "(seg.)"', () => {
    const e = lerEntradas(BRB);
    expect(e.map((x) => [x.dia, x.mes])).toEqual([
      [4, 1],
      [6, 1],
      [19, 1],
      [21, 1],
    ]);
    expect(e[0]).toMatchObject({
      tema: 'Retomada do atendimento: fim do recesso.',
      legenda: 'Primeiro parágrafo da legenda.\nSegundo parágrafo.',
      hashtags: '#Tag1 #Tag2',
      temLegenda: true,
    });
    expect(e[2]).toMatchObject({ expresso: 70, temLegenda: false });
    expect(e[2].observacao).toMatch(/PROVA PARA REVISÃO/);
    expect(lerEntradas(VWPP)[0].tema).toBe('Janeiro Branco: saúde emocional');
  });

  it('título: primeira linha quando não é peça', () => {
    expect(tituloDoTexto(VWPP)).toBe('PAUTA REDES SOCIAIS VWPP – JANEIRO 2027');
    expect(tituloDoTexto(BRB)).toBeNull();
  });
});

describe('classificarArquivo', () => {
  it('padrões BRB e VWPP', () => {
    expect(classificarArquivo('7767-15-01-feed.png')).toMatchObject({
      dia: 15,
      mes: 1,
      formato: 'feed',
    });
    expect(classificarArquivo('7767-28-01-story.png')).toMatchObject({
      dia: 28,
      mes: 1,
      formato: 'story',
    });
    expect(classificarArquivo('7767-Expresso-70-PROVA.png')).toMatchObject({
      expresso: 70,
      formato: 'email',
    });
    // o 03 é a ordem do card, não o dia
    expect(classificarArquivo('card-03_08-01_generosidade.png')).toMatchObject({ dia: 8, mes: 1 });
  });

  it('ignora prévia, zip, docx e arquivos ocultos', () => {
    for (const n of [
      '7767-Previa.jpg',
      'Previa-VWPP-v2.png',
      'VWPP.zip',
      'Posts.docx',
      '.DS_Store',
      '~$Posts.docx',
    ])
      expect(classificarArquivo(n)).toEqual({ ignorar: true });
  });
});

describe('montarManifesto', () => {
  const arquivosBrb = [
    '7767-04-01-feed.png',
    '7767-06-01-feed.png',
    '7767-Expresso-70-PROVA.png',
    '7767-21-01-feed.png',
    '7767-21-01-story.png',
    '7767-Previa.jpg',
    'Posts.docx',
  ];

  it('BRB: casa cada peça com a arte, separa feed e story e trata o Expresso como e-mail', () => {
    const { manifesto, erros, avisos } = montarManifesto({
      texto: BRB,
      arquivos: arquivosBrb,
      ano: 2027,
      cliente: 'brb',
      titulo: 'Redes sociais janeiro',
    });
    expect(erros).toEqual([]);
    expect(manifesto.pecas.map((p) => [p.id, p.data, p.tipo, p.arquivos.join(',')])).toEqual([
      ['P01', '2027-01-04', 'estatico', '7767-04-01-feed.png'],
      ['P02', '2027-01-06', 'estatico', '7767-06-01-feed.png'],
      ['P03', '2027-01-19', 'email', '7767-Expresso-70-PROVA.png'],
      ['P04', '2027-01-21', 'estatico', '7767-21-01-feed.png'],
      ['P05', '2027-01-21', 'story', '7767-21-01-story.png'],
    ]);
    expect(manifesto.pecas[2].legenda).toMatch(/PROVA PARA REVISÃO/);
    // o story não repete a legenda do feed
    expect(manifesto.pecas[3].legenda).toMatch(/informativo de dezembro/);
    expect(manifesto.pecas[4]).toMatchObject({ tipo: 'story', legenda: '', hashtags: '' });
    expect(avisos.join('\n')).toMatch(/Expresso nº 70.*observação/);
    expect(avisos.join('\n')).toMatch(/"XX"/);
    // o manifesto gerado passa pela mesma validação do manifesto escrito à mão
    expect(validarManifesto(manifesto).erros).toEqual([]);
  });

  it('VWPP: um card por data', () => {
    const { manifesto, erros } = montarManifesto({
      texto: VWPP,
      arquivos: [
        'card-01_04-01_janeiro-branco.png',
        'card-03_08-01_generosidade.png',
        'Previa-VWPP-v2.png',
      ],
      ano: 2027,
      cliente: 'vwpp',
      titulo: null,
    });
    expect(erros).toEqual([]);
    expect(manifesto.titulo).toBe('PAUTA REDES SOCIAIS VWPP – JANEIRO 2027');
    expect(manifesto.pecas.map((p) => p.arquivos[0])).toEqual([
      'card-01_04-01_janeiro-branco.png',
      'card-03_08-01_generosidade.png',
    ]);
  });

  it('vários feeds do mesmo dia viram carrossel na ordem dos slides', () => {
    const { manifesto } = montarManifesto({
      texto: VWPP,
      arquivos: ['x-04-01-feed-2.png', 'x-04-01-feed-1.png', 'card-03_08-01_generosidade.png'],
      ano: 2027,
      cliente: 'vwpp',
      titulo: 't',
    });
    expect(manifesto.pecas[0]).toMatchObject({
      tipo: 'carrossel',
      arquivos: ['x-04-01-feed-1.png', 'x-04-01-feed-2.png'],
    });
  });

  it('para com erro: peça sem arte, arte sem peça, peça sem legenda, sem cliente/ano', () => {
    const texto = `${VWPP}\n10/01 – Sem legenda nenhuma\n`;
    const { erros } = montarManifesto({
      texto,
      arquivos: [
        'card-01_04-01_janeiro-branco.png',
        'card-99_31-01_extra.png',
        'card-07_10-01_x.png',
      ],
      ano: null,
      cliente: null,
      titulo: null,
    });
    const tudo = erros.join('\n');
    expect(tudo).toMatch(/08\/01 – Generosidade: sem arte na pasta/);
    expect(tudo).toMatch(/card-99_31-01_extra.png: arte de 31\/01 sem peça/);
    expect(tudo).toMatch(/10\/01 – Sem legenda nenhuma: sem legenda no docx/);
    expect(tudo).toMatch(/--cliente/);
    expect(tudo).toMatch(/--ano/);
  });

  it('Expresso sem arte na pasta fica de fora com aviso, sem erro', () => {
    const { manifesto, erros, avisos } = montarManifesto({
      texto: BRB,
      arquivos: ['7767-04-01-feed.png', '7767-06-01-feed.png', '7767-21-01-feed.png'],
      ano: 2027,
      cliente: 'brb',
      titulo: 't',
    });
    expect(erros).toEqual([]);
    expect(manifesto.pecas.some((p) => p.tipo === 'email')).toBe(false);
    expect(avisos.join('\n')).toMatch(/Expresso nº 70.*sem arte na pasta; ficou de fora/);
  });

  it('story com texto próprio no docx usa esse texto', () => {
    const texto =
      '28/01 – Proteção de dados\n\nLegenda:\nLegenda do feed.\n#Feed\nStory:\nTexto curto do story.\n#Story\n';
    const { manifesto, erros } = montarManifesto({
      texto,
      arquivos: ['x-28-01-feed.png', 'x-28-01-story.png'],
      ano: 2027,
      cliente: 'c',
      titulo: 't',
    });
    expect(erros).toEqual([]);
    expect(manifesto.pecas.map((p) => [p.tipo, p.legenda, p.hashtags])).toEqual([
      ['estatico', 'Legenda do feed.', '#Feed'],
      ['story', 'Texto curto do story.', '#Story'],
    ]);
  });

  it('entrada só com story não exige legenda', () => {
    const { erros, manifesto } = montarManifesto({
      texto: '30/01 – Só story\n',
      arquivos: ['x-30-01-story.png'],
      ano: 2027,
      cliente: 'c',
      titulo: 't',
    });
    expect(erros).toEqual([]);
    expect(resumoDoManifesto(manifesto)).toContain('(sem legenda)');
  });

  it('duas peças não-Expresso no mesmo dia com arte: ambíguo', () => {
    const texto = '05/01 – A\n\nLegenda:\na\n05/01 – B\n\nLegenda:\nb\n';
    const { erros } = montarManifesto({
      texto,
      arquivos: ['x-05-01-feed.png'],
      ano: 2027,
      cliente: 'c',
      titulo: 't',
    });
    expect(erros.join('\n')).toMatch(/2 peças no docx com a mesma data/);
  });
});

describe('resumo e caminho', () => {
  it('resumo mostra peça, data, arquivo e começo da legenda', () => {
    const { manifesto } = montarManifesto({
      texto: VWPP,
      arquivos: ['card-01_04-01_a.png', 'card-03_08-01_b.png'],
      ano: 2027,
      cliente: 'vwpp',
      titulo: 'Jan',
    });
    const r = resumoDoManifesto(manifesto, { largura: 10 });
    expect(r).toContain('Jan — cliente: vwpp — 2 peça(s)');
    expect(r).toContain('P01  2027-01-04  estatico  card-01_04-01_a.png');
    expect(r).toContain('“Texto do J…”  1 hashtag(s)');
  });

  it('cliente, ano e job pelo caminho do OneDrive', () => {
    expect(
      pistasDoCaminho(
        '/Users/x/OneDrive/@CRIAÇÃO MIRADOR/2027/BRB/7767 - Redes sociais janeiro/04 Enviar/V2',
      ),
    ).toEqual({ ano: 2027, cliente: 'brb', job: '7767 - Redes sociais janeiro' });
    expect(pistasDoCaminho('/tmp/qualquer')).toEqual({ ano: null, cliente: null, job: null });
  });
});
