/**
 * Um Supabase de mentira, em memória, para testar a lógica que conversa com o
 * banco (scripts dos bots, montagem de pauta) sem rede.
 *
 * Cobre o pedaço do query builder que o código usa: from().select/insert/
 * update/delete com eq/in/order/maybeSingle/single, rpc, storage e auth.
 * `select` com relações aninhadas (`bloco_itens(...)`) é resolvido pelas
 * chaves estrangeiras conhecidas abaixo.
 */

type Linha = Record<string, unknown>;

const FILHOS: Record<string, { tabela: string; chave: string }> = {
  bloco_itens: { tabela: 'bloco_itens', chave: 'bloco_id' },
  bloco_arquivos: { tabela: 'bloco_arquivos', chave: 'item_id' },
};

export interface FakeSupabase {
  tabelas: Record<string, Linha[]>;
  arquivos: Map<string, { bytes: unknown; contentType?: string }>;
  rpcs: Array<{ nome: string; args: Record<string, unknown> }>;
  client: unknown;
}

let seq = 0;
const novoId = () => `00000000-0000-0000-0000-${String(++seq).padStart(12, '0')}`;

export function fakeSupabase(
  inicial: Record<string, Linha[]> = {},
  rpc: Record<string, (args: Record<string, unknown>, f: FakeSupabase) => unknown> = {},
  usuarioId = 'usuario-1',
): FakeSupabase {
  const f: FakeSupabase = {
    tabelas: Object.fromEntries(
      Object.entries(inicial).map(([k, v]) => [k, v.map((l) => ({ ...l }))]),
    ),
    arquivos: new Map(),
    rpcs: [],
    client: null,
  };
  const tabela = (nome: string) => (f.tabelas[nome] ??= []);

  const aninhar = (linha: Linha, colunas: string): Linha => {
    const saida = { ...linha };
    const re = /(\w+)\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(colunas))) {
      const rel = FILHOS[m[1]];
      if (!rel) continue;
      saida[m[1]] = tabela(rel.tabela)
        .filter((l) => l[rel.chave] === linha.id)
        .map((l) => aninhar(l, m![2]));
    }
    return saida;
  };

  const builder = (nome: string) => {
    let op: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let colunas = '*';
    let payload: Linha | Linha[] | null = null;
    const filtros: Array<(l: Linha) => boolean> = [];
    let ordem: { col: string; asc: boolean } | null = null;
    let modo: 'lista' | 'single' | 'maybe' = 'lista';
    let devolver = false;

    const executar = () => {
      const t = tabela(nome);
      if (op === 'insert') {
        const linhas = (Array.isArray(payload) ? payload : [payload!]).map((l) => ({
          id: novoId(),
          ...l,
        }));
        t.push(...linhas);
        return finalizar(linhas);
      }
      const alvo = t.filter((l) => filtros.every((fn) => fn(l)));
      if (op === 'update') {
        alvo.forEach((l) => Object.assign(l, payload));
        return devolver ? finalizar(alvo) : { data: null, error: null };
      }
      if (op === 'delete') {
        f.tabelas[nome] = t.filter((l) => !alvo.includes(l));
        return { data: null, error: null };
      }
      let lista = alvo.map((l) => aninhar(l, colunas));
      if (ordem) {
        const { col, asc } = ordem;
        lista = [...lista].sort(
          (a, b) => ((a[col] as number) > (b[col] as number) ? 1 : -1) * (asc ? 1 : -1),
        );
      }
      return finalizar(lista);
    };
    const finalizar = (lista: Linha[]) => {
      if (modo === 'lista') return { data: lista, error: null };
      if (modo === 'single' && lista.length !== 1)
        return {
          data: null,
          error: { message: `esperava 1 linha em ${nome}, veio ${lista.length}` },
        };
      return { data: lista[0] ?? null, error: null };
    };

    const b = {
      select(c = '*') {
        if (op === 'select') colunas = c;
        else devolver = true;
        return b;
      },
      insert(p: Linha | Linha[]) {
        op = 'insert';
        payload = p;
        return b;
      },
      update(p: Linha) {
        op = 'update';
        payload = p;
        return b;
      },
      delete() {
        op = 'delete';
        return b;
      },
      eq(col: string, v: unknown) {
        filtros.push((l) => l[col] === v);
        return b;
      },
      in(col: string, vs: unknown[]) {
        filtros.push((l) => vs.includes(l[col]));
        return b;
      },
      order(col: string, o?: { ascending?: boolean }) {
        ordem = { col, asc: o?.ascending !== false };
        return b;
      },
      single() {
        modo = 'single';
        return b;
      },
      maybeSingle() {
        modo = 'maybe';
        return b;
      },
      then<R>(ok: (v: { data: unknown; error: unknown }) => R) {
        return Promise.resolve(executar()).then(ok);
      },
    };
    return b;
  };

  f.client = {
    from: builder,
    rpc: (nome: string, args: Record<string, unknown>) => {
      f.rpcs.push({ nome, args });
      const fn = rpc[nome];
      if (!fn)
        return Promise.resolve({ data: null, error: { message: `rpc ${nome} não preparada` } });
      try {
        return Promise.resolve({ data: fn(args, f) ?? null, error: null });
      } catch (e) {
        return Promise.resolve({ data: null, error: { message: (e as Error).message } });
      }
    },
    auth: { getUser: () => Promise.resolve({ data: { user: { id: usuarioId } } }) },
    storage: {
      from: (bucket: string) => ({
        upload: (caminho: string, bytes: unknown, o?: { contentType?: string }) => {
          const chave = `${bucket}/${caminho}`;
          if (f.arquivos.has(chave))
            return Promise.resolve({
              data: null,
              error: { message: 'The resource already exists' },
            });
          f.arquivos.set(chave, { bytes, contentType: o?.contentType });
          return Promise.resolve({ data: { path: caminho }, error: null });
        },
        getPublicUrl: (caminho: string) => ({
          data: {
            publicUrl: `https://x.supabase.co/storage/v1/object/public/${bucket}/${caminho}`,
          },
        }),
      }),
    },
  };
  return f;
}
