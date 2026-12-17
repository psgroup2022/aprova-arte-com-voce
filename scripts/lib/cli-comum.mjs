// Conexão dos scripts dos bots: ambiente, credencial e login como membro.
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { lerEnv } from '../conferir-ambiente.mjs';
import { obterAmbiente, obterCredenciais } from './aprovaarte.mjs';

const RAIZ = path.resolve(import.meta.dirname, '../..');

export const executar = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] });

/** O .env.production é público por desenho (URL + chave anon do site). */
const envProducao = () => {
  const f = path.join(RAIZ, '.env.production');
  return existsSync(f) ? lerEnv(readFileSync(f, 'utf-8')) : {};
};

export async function conectar() {
  const ambiente = obterAmbiente({ env: process.env, envProducao: envProducao() });
  const cred = obterCredenciais({ env: process.env, executar, plataforma: process.platform });
  const client = createClient(ambiente.url, ambiente.anon, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({ email: cred.email, password: cred.senha });
  if (error) throw new Error(`Login de ${cred.email} falhou: ${error.message}`);
  return { client, ambiente, email: cred.email, origemSenha: cred.origem };
}

export function falhar(e) {
  console.error(`\n✖ ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
