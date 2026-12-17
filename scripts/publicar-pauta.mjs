#!/usr/bin/env node
/**
 * Publica uma pauta no AprovaArte a partir da pasta de entrega de um job.
 *
 *   npm run publicar:pauta -- "<pasta>"                    # lê <pasta>/aprovaarte.json
 *   npm run publicar:pauta -- "<pasta>" --manifesto m.json
 *   npm run publicar:pauta -- "<pasta>" --pauta <id>       # versão nova de pauta existente
 *   npm run publicar:pauta -- "<pasta>" --dry-run          # só confere, não entra no banco
 *   ... --json                                             # saída em JSON (para o bot)
 *
 * Entra como a conta de serviço (papel membro): APROVAARTE_EMAIL + senha do
 * Keychain (serviço "aprovaarte-bot") ou APROVAARTE_SENHA. Ver
 * docs/publicar-pauta.md.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { carregarConteudo, lerArgs, prepararImagem, publicarPauta, validarManifesto } from './lib/aprovaarte.mjs';
import { conectar, executar, falhar } from './lib/cli-comum.mjs';

const { pos, op } = lerArgs(process.argv.slice(2));
const pasta = pos[0];
if (!pasta) falhar('Uso: publicar-pauta <pasta> [--manifesto arquivo.json] [--pauta id] [--dry-run] [--json]');
if (!existsSync(pasta)) falhar(`Pasta não encontrada: ${pasta}`);

const arqManifesto = path.resolve(pasta, typeof op.manifesto === 'string' ? op.manifesto : 'aprovaarte.json');
if (!existsSync(arqManifesto)) falhar(`Manifesto não encontrado: ${arqManifesto}`);

const { manifesto, erros } = validarManifesto(readFileSync(arqManifesto, 'utf-8'));
if (!manifesto) falhar(`Manifesto com problemas:\n  - ${erros.join('\n  - ')}`);

const { pecas, erros: faltando } = await carregarConteudo(manifesto, pasta, {
  existe: async (c) => existsSync(c),
  lerTexto: async (c) => readFileSync(c, 'utf-8'),
});
if (faltando.length) falhar(`Faltam arquivos:\n  - ${faltando.join('\n  - ')}`);

const json = Boolean(op.json);
const log = json ? () => {} : (m) => console.log(m);
log(`${manifesto.titulo} — ${manifesto.cliente} — ${pecas.length} peça(s)`);

if (op['dry-run']) {
  for (const p of pecas) log(`  ${p.id} ${p.tipo} ${p.data ?? ''} · ${p.caminhos.length} arte(s) · legenda ${p.legenda.length} caracteres`);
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
