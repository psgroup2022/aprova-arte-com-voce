#!/usr/bin/env node
/**
 * Lê as respostas do cliente a uma pauta: decisão por peça, motivo e cada
 * apontamento (slide, posição na arte, texto). Para o bot aplicar os ajustes.
 *
 *   npm run respostas:pauta -- <pauta_id>          # texto
 *   npm run respostas:pauta -- <pauta_id> --json   # JSON
 *
 * Mesma credencial do publicar-pauta (conta de serviço, papel membro).
 */
import { coletarRespostas, formatarRespostas, lerArgs } from './lib/aprovaarte.mjs';
import { conectar, falhar } from './lib/cli-comum.mjs';

const { pos, op } = lerArgs(process.argv.slice(2));
if (!pos[0]) falhar('Uso: respostas-pauta <pauta_id> [--json]');

try {
  const { client } = await conectar();
  const r = await coletarRespostas(client, pos[0]);
  console.log(op.json ? JSON.stringify(r, null, 2) : formatarRespostas(r));
} catch (e) {
  falhar(e);
}
