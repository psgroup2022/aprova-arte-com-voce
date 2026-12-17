import type { CSSProperties } from 'react';

/**
 * A cara da tela do cliente (/aprovacao/:token), por cliente.
 *
 * Cada cliente do cadastro escolhe um `tema` (desenho: fonte, fundo, topo) e
 * pode sobrepor as duas cores. Os temas seguem os mockups da fase 0:
 *   - `padrao`: mockup A, Mirador neutro. Vale para quem não tem tema.
 *   - `brb`:    mockup B, Product Sans, sem itálico, azul + ciano.
 *
 * Trocar o desenho de um tema é mudar só este arquivo. Tema novo: acrescentar
 * aqui e no `check` de `clientes.tema` (migration).
 */

export type TemaId = 'padrao' | 'brb';

export interface MarcaCliente {
  nome: string;
  logo_url: string | null;
  tema: string | null;
  cor_primaria: string | null;
  cor_secundaria: string | null;
}

interface DefinicaoTema {
  rotulo: string;
  fonte: string;
  /** Primária: botões principais, progresso, foco. */
  primaria: string;
  /** Secundária: passos numerados, pinos, detalhes. */
  secundaria: string;
  fundo: string;
  topoFundo: string;
  /** `null` = a cor do topo segue a primária do cliente. */
  topoSegueAPrimaria: boolean;
  /** Proíbe itálico na tela inteira (manual da BRB). */
  semItalico: boolean;
}

const PILHA_SISTEMA = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

export const TEMAS: Record<TemaId, DefinicaoTema> = {
  padrao: {
    rotulo: 'Padrão Mirador (mockup A)',
    fonte: `"DM Sans Variable", ${PILHA_SISTEMA}`,
    // O laranja do painel, escurecido: o #EC5E26 do mockup não chega a 4,5:1
    // com texto branco, e botão é texto.
    primaria: '#AB4A1C',
    secundaria: '#1B1411',
    fundo: '#F6F2EC',
    topoFundo: '#FFFFFF',
    topoSegueAPrimaria: false,
    semItalico: false,
  },
  brb: {
    rotulo: 'BRB (mockup B)',
    // Product Sans é do Google e não tem licença web pública: sem o arquivo
    // licenciado instalado, cai para Google Sans e depois para o sistema.
    fonte: `'Product Sans', 'Google Sans', ${PILHA_SISTEMA}`,
    primaria: '#0047BB',
    secundaria: '#00A3E0',
    fundo: '#F2F6FB',
    topoFundo: '#0047BB',
    topoSegueAPrimaria: true,
    semItalico: true,
  },
};

export const ehTema = (valor: unknown): valor is TemaId =>
  typeof valor === 'string' && valor in TEMAS;

const HEX = /^#([0-9a-f]{6})$/i;

export const ehCorHex = (valor: unknown): valor is string =>
  typeof valor === 'string' && HEX.test(valor);

const canais = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => c / 255);
};

/** "#0047BB" → "217 100% 37%", o formato das variáveis do Tailwind aqui. */
export const hexParaHsl = (hex: string): string => {
  const [r, g, b] = canais(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return `${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
};

/** Luminância relativa (WCAG). */
const luminancia = (hex: string) => {
  const [r, g, b] = canais(hex).map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export const contraste = (a: string, b: string) => {
  const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
};

/** Texto sobre a cor: branco ou quase-preto, o que contrastar mais. */
export const tintaSobre = (fundo: string) =>
  contraste(fundo, '#FFFFFF') >= contraste(fundo, '#14110F') ? '#FFFFFF' : '#14110F';

export interface TemaResolvido {
  id: TemaId;
  primaria: string;
  secundaria: string;
  fundo: string;
  topoFundo: string;
  topoTinta: string;
  fonte: string;
  semItalico: boolean;
}

export const resolverTema = (marca: MarcaCliente | null | undefined): TemaResolvido => {
  const id: TemaId = ehTema(marca?.tema) ? marca.tema : 'padrao';
  const def = TEMAS[id];
  const primaria = ehCorHex(marca?.cor_primaria) ? marca.cor_primaria : def.primaria;
  const secundaria = ehCorHex(marca?.cor_secundaria) ? marca.cor_secundaria : def.secundaria;
  const topoFundo = def.topoSegueAPrimaria ? primaria : def.topoFundo;
  return {
    id,
    primaria,
    secundaria,
    fundo: def.fundo,
    topoFundo,
    topoTinta: tintaSobre(topoFundo),
    fonte: def.fonte,
    semItalico: def.semItalico,
  };
};

/**
 * Variáveis CSS para o elemento raiz da tela do cliente. Os componentes usam
 * `hsl(var(--primary))` via Tailwind, então basta sobrepor as variáveis ali:
 * nada abaixo precisa saber que existe tema.
 */
export const estiloDoTema = (tema: TemaResolvido): CSSProperties =>
  ({
    '--primary': hexParaHsl(tema.primaria),
    '--primary-foreground': hexParaHsl(tintaSobre(tema.primaria)),
    '--ring': hexParaHsl(tema.primaria),
    '--tema-secundaria': tema.secundaria,
    '--tema-secundaria-tinta': tintaSobre(tema.secundaria),
    '--tema-topo-fundo': tema.topoFundo,
    '--tema-topo-tinta': tema.topoTinta,
    backgroundColor: tema.fundo,
    fontFamily: tema.fonte,
  }) as CSSProperties;
