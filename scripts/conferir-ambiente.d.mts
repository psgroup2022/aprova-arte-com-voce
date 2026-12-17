/** Tipos do script de prebuild (JS puro), para o teste importar sem `any`. */

export interface Ambiente {
  url: string;
  temChave: boolean;
  papel: string;
  origemDaChave: string;
  origem: string;
}

export interface EntradaVeredito {
  url?: string;
  temChave?: boolean;
  papel?: string;
  origem?: string;
  origemDaChave?: string;
  modo: string;
  permitirLocal?: boolean;
}

export interface Veredito {
  ok: boolean;
  mensagem?: string;
  url?: string;
}

export function lerEnv(texto: string): Record<string, string>;
export function ordemDoVite(modo: string): string[];
export function resolverAmbiente(args: {
  modo: string;
  arquivos: Record<string, Record<string, string> | undefined>;
  shell?: Record<string, string | undefined>;
}): Ambiente;
export function papelDaChave(token: string | undefined): string;
export function ehLocal(url: string | undefined): boolean;
export function veredito(args: EntradaVeredito): Veredito;
