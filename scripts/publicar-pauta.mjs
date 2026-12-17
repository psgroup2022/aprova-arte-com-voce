#!/usr/bin/env node
/**
 * Publica uma pauta no AprovaArte a partir da pasta de entrega de um job.
 *
 *   npm run publicar:pauta -- "<pasta>"                    # lê <pasta>/aprovaarte.json
 *                                                          # ou, sem ele, o .docx da pasta
 *   npm run publicar:pauta -- "<pasta>" --manifesto m.json
 *
 * Sem manifesto, lê o .docx de briefing com o `textutil` do macOS e casa cada
 * peça com os PNG pelo nome (scripts/lib/pasta-do-job.mjs). Cliente e ano vêm
 * do caminho (".../2027/BRB/...") ou de --cliente e --ano; título, do nome do
 * job ou de --titulo. Opcionais: --prazo AAAA-MM-DD, --validade-dias N,
 * --docx arquivo.docx, --salvar (grava o aprovaarte.json mesmo no --dry-run).
 *   npm run publicar:pauta -- "<pasta>" --pauta <id>       # versão nova de pauta existente
 *   npm run publicar:pauta -- "<pasta>" --dry-run          # só confere, não entra no banco
 *   ... --json                                             # saída em JSON (para o bot)
 *
 * Entra como a conta de serviço (papel membro): APROVAARTE_EMAIL + senha do
 * Keychain (serviço "aprovaarte-bot") ou APROVAARTE_SENHA. Ver
 * docs/publicar-pauta.md.
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { carregarConteudo, lerArgs, prepararImagem, publicarPauta, validarManifesto } from './lib/aprovaarte.mjs';
import { conectar, executar, falhar } from './lib/cli-comum.mjs';
import { montarManifesto, pistasDoCaminho, resumoDoManifesto } from './lib/pasta-do-job.mjs';

const { pos, op } = lerArgs(process.argv.slice(2));
const pasta = pos[0];
if (!pasta)
  falhar('Uso: publicar-pauta <pasta> [--manifesto m.json | --cliente brb --ano 2027] [--pauta id] [--dry-run] [--json]');
if (!existsSync(pasta)) falhar(`Pasta não encontrada: ${pasta}`);

const json = Boolean(op.json);
const log = json ? () => {} : (m) => console.log(m);
const texto = (v) => (typeof v === 'string' ? v : undefined);

const arqManifesto = path.resolve(pasta, texto(op.manifesto) ?? 'aprovaarte.json');
let bruto;
let gerado = false;
if (existsSync(arqManifesto)) {
  bruto = readFileSync(arqManifesto, 'utf-8');
} else if (op.manifesto) {
  falhar(`Manifesto não encontrado: ${arqManifesto}`);
} else {
  // Sem manifesto: monta a partir do docx da pasta.
  const docxs = readdirSync(pasta).filter((f) => /\.docx$/i.test(f) && !f.startsWith('~$'));
  const docx = texto(op.docx) ?? (docxs.length === 1 ? docxs[0] : null);
  if (!docx)
    falhar(
      docxs.length
        ? `Há ${docxs.length} .docx na pasta (${docxs.join(', ')}). Escolha com --docx.`
        : 'Não há aprovaarte.json nem .docx de briefing na pasta.',
    );
  let conteudo;
  try {
    conteudo = executar('textutil', ['-convert', 'txt', '-encoding', 'UTF-8', '-stdout', path.resolve(pasta, docx)]);
  } catch (e) {
    falhar(`Não consegui ler ${docx} com o textutil (macOS): ${e.message}`);
  }
  const pistas = pistasDoCaminho(realpathSync(pasta));
  const job = pistas.job?.replace(/^\d+\s*[-–]\s*/, '');
  const { manifesto: m, erros: problemas, avisos } = montarManifesto({
    texto: conteudo,
    arquivos: readdirSync(pasta),
    ano: Number(texto(op.ano)) || pistas.ano,
    cliente: texto(op.cliente) ?? pistas.cliente,
    titulo: texto(op.titulo) ?? job ?? docx.replace(/\.docx$/i, ''),
  });
  if (texto(op.prazo)) m.prazo = op.prazo;
  if (texto(op['validade-dias'])) m.validade_dias = Number(op['validade-dias']);
  log(`Lido de ${docx}:`);
  log(resumoDoManifesto(m));
  for (const a of avisos) log(`  ⚠ ${a}`);
  if (problemas.length) falhar(`A pasta não está pronta para publicar:\n  - ${problemas.join('\n  - ')}`);
  bruto = JSON.stringify(m, null, 2);
  gerado = true;
}

const { manifesto, erros } = validarManifesto(bruto);
if (!manifesto) falhar(`Manifesto com problemas:\n  - ${erros.join('\n  - ')}`);

const { pecas, erros: faltando } = await carregarConteudo(manifesto, pasta, {
  existe: async (c) => existsSync(c),
  lerTexto: async (c) => readFileSync(c, 'utf-8'),
});
if (faltando.length) falhar(`Faltam arquivos:\n  - ${faltando.join('\n  - ')}`);
// Story pode ir sem legenda; o resto não.
const semLegenda = pecas.filter((p) => !p.legenda && p.tipo !== 'story');
if (semLegenda.length) falhar(`Peças sem legenda: ${semLegenda.map((p) => p.id).join(', ')}`);
const semArte = pecas.filter((p) => !p.caminhos.length);
if (semArte.length) falhar(`Peças sem arte: ${semArte.map((p) => p.id).join(', ')}`);

const gravarManifesto = (extra = {}) => {
  const destino = path.join(pasta, 'aprovaarte.json');
  writeFileSync(destino, `${JSON.stringify({ ...JSON.parse(bruto), ...extra }, null, 2)}\n`);
  log(`Manifesto gravado em ${destino}`);
};

log(`${manifesto.titulo} — ${manifesto.cliente} — ${pecas.length} peça(s)`);

if (op['dry-run']) {
  if (!gerado)
    for (const p of pecas)
      log(`  ${p.id} ${p.tipo} ${p.data ?? ''} · ${p.caminhos.length} arte(s) · legenda ${p.legenda.length} caracteres`);
  if (gerado && op.salvar) gravarManifesto();
  log('Conferido. Nada foi enviado (--dry-run).');
  process.exit(0);
}

const tmp = mkdtempSync(path.join(tmpdir(), 'aprovaarte-'));
try {
  const { client, ambiente, email, origemSenha } = await conectar();
  log(`Entrou como ${email} (senha: ${origemSenha}).`);
  const r = await publicarPauta(client, manifesto, pecas, {
    ambiente,
    pautaId: typeof op.pauta === 'string' ? op.pauta : undefined,
    log,
    preparar: (c) =>
      prepararImagem(c, { executar, lerBytes: (f) => readFileSync(f), tmp, plataforma: process.platform }),
  });
  // Guarda o manifesto com o pauta_id: a próxima rodada vira versão nova.
  if (gerado) gravarManifesto({ pauta_id: r.pautaId });
  if (json) console.log(JSON.stringify(r, null, 2));
  else {
    log(`\n✔ Publicada a V${r.versao}.`);
    log(`Link do cliente: ${r.link}`);
    log(`Painel:          ${r.painel}`);
  }
} catch (e) {
  falhar(e);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
