import { useEffect, useState } from 'react';
import { Copy, KeyRound, Link2Off, Loader2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { TopoDaMarca } from '@/components/cliente/MolduraDaMarca';
import { slugValido, sugerirSlug, type DadosCliente } from '@/lib/clientes';
import { ehCorHex, resolverTema, TEMAS, type TemaId } from '@/lib/temasCliente';
import type { Cliente } from '@/types/database';

const vazio = (): DadosCliente => ({
  nome: '',
  slug: '',
  tema: 'padrao',
  cor_primaria: null,
  cor_secundaria: null,
  logo_url: null,
  email: '',
});

const deCliente = (c: Cliente): DadosCliente => ({
  id: c.id,
  nome: c.nome,
  slug: c.slug ?? '',
  tema: c.tema === 'brb' ? 'brb' : 'padrao',
  cor_primaria: c.cor_primaria ?? null,
  cor_secundaria: c.cor_secundaria ?? null,
  logo_url: c.logo_url ?? null,
  email: c.email ?? '',
});

const CampoCor = ({
  id,
  rotulo,
  valor,
  padrao,
  onChange,
}: {
  id: string;
  rotulo: string;
  valor: string | null;
  padrao: string;
  onChange: (v: string | null) => void;
}) => (
  <div className="space-y-1">
    <Label htmlFor={id}>{rotulo}</Label>
    <div className="flex items-center gap-2">
      <input
        type="color"
        aria-label={`${rotulo}: seletor`}
        value={valor ?? padrao}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        className="h-10 w-12 cursor-pointer rounded border bg-background"
      />
      <Input
        id={id}
        value={valor ?? ''}
        placeholder={`${padrao} (do tema)`}
        onChange={(e) => onChange(e.target.value.trim() || null)}
        className="font-mono"
      />
    </div>
    {valor && !ehCorHex(valor) && (
      <p className="text-xs text-destructive">Use o formato #RRGGBB.</p>
    )}
  </div>
);

export interface ClienteFormProps {
  cliente: Cliente | null;
  salvando?: boolean;
  enviandoLogo?: boolean;
  erro?: string | null;
  onSalvar: (dados: DadosCliente) => void;
  onLogo: (arquivo: File) => Promise<string>;
}

/** Nome, endereço do portal, tema, cores e logo, com prévia do topo. */
export const ClienteForm = ({
  cliente,
  salvando,
  enviandoLogo,
  erro,
  onSalvar,
  onLogo,
}: ClienteFormProps) => {
  const [dados, setDados] = useState<DadosCliente>(() => (cliente ? deCliente(cliente) : vazio()));
  useEffect(() => setDados(cliente ? deCliente(cliente) : vazio()), [cliente]);

  const def = TEMAS[dados.tema];
  const slugOk = !dados.slug || slugValido(dados.slug);
  const coresOk =
    (!dados.cor_primaria || ehCorHex(dados.cor_primaria)) &&
    (!dados.cor_secundaria || ehCorHex(dados.cor_secundaria));
  const marca = { ...dados, nome: dados.nome || 'Cliente' };
  const tema = resolverTema(marca);

  return (
    <form
      className="space-y-4"
      data-testid="cliente-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (slugOk && coresOk) onSalvar(dados);
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="cli-nome">Nome</Label>
          <Input
            id="cli-nome"
            required
            value={dados.nome}
            onChange={(e) => {
              const nome = e.target.value;
              setDados((d) => ({
                ...d,
                nome,
                // Sugere o endereço enquanto ninguém mexeu nele.
                slug:
                  !d.id && (!d.slug || d.slug === sugerirSlug(d.nome)) ? sugerirSlug(nome) : d.slug,
              }));
            }}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="cli-slug">Endereço do portal</Label>
          <div className="flex items-center rounded-md border bg-background pl-3 text-sm">
            <span className="text-muted-foreground">{window.location.host}/</span>
            <input
              id="cli-slug"
              className="h-10 flex-1 bg-transparent px-1 outline-none"
              value={dados.slug ?? ''}
              onChange={(e) => setDados({ ...dados, slug: e.target.value.toLowerCase() })}
              placeholder="brb"
            />
          </div>
          {!slugOk && (
            <p className="text-xs text-destructive">
              Minúsculas, números e hífen (2 a 30), sem nomes do painel.
            </p>
          )}
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor="cli-tema">Tela do cliente</Label>
        <select
          id="cli-tema"
          className="h-10 w-full rounded-md border bg-background px-3 text-sm"
          value={dados.tema}
          onChange={(e) => setDados({ ...dados, tema: e.target.value as TemaId })}
        >
          {(Object.keys(TEMAS) as TemaId[]).map((t) => (
            <option key={t} value={t}>
              {TEMAS[t].rotulo}
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <CampoCor
          id="cli-cor1"
          rotulo="Cor primária"
          valor={dados.cor_primaria}
          padrao={def.primaria}
          onChange={(v) => setDados({ ...dados, cor_primaria: v })}
        />
        <CampoCor
          id="cli-cor2"
          rotulo="Cor secundária"
          valor={dados.cor_secundaria}
          padrao={def.secundaria}
          onChange={(v) => setDados({ ...dados, cor_secundaria: v })}
        />
      </div>

      <div className="space-y-1">
        <Label htmlFor="cli-logo">Logo</Label>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" asChild disabled={enviandoLogo}>
            <label htmlFor="cli-logo" className="cursor-pointer">
              {enviandoLogo ? (
                <Loader2 className="mr-1 h-4 w-4 animate-spin" />
              ) : (
                <Upload className="mr-1 h-4 w-4" />
              )}
              Enviar logo
            </label>
          </Button>
          <input
            id="cli-logo"
            type="file"
            accept="image/png,image/svg+xml,image/jpeg,image/webp"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) {
                const url = await onLogo(f);
                setDados((d) => ({ ...d, logo_url: url }));
              }
            }}
          />
          {dados.logo_url && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setDados({ ...dados, logo_url: null })}
            >
              Tirar logo
            </Button>
          )}
        </div>
      </div>

      <div className="space-y-1">
        <p className="text-sm font-medium">Prévia do topo da tela do cliente</p>
        <div className="overflow-hidden rounded-xl border" style={{ fontFamily: tema.fonte }}>
          <TopoDaMarca
            marca={marca}
            direita={<span className="opacity-80">Revisando como Ana</span>}
          />
          <div className="flex items-center gap-3 p-4" style={{ backgroundColor: tema.fundo }}>
            <span
              className="rounded-lg px-4 py-2 text-sm font-semibold"
              style={{ backgroundColor: tema.primaria, color: '#fff' }}
            >
              Aprovar
            </span>
            <span
              className="flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold"
              style={{ backgroundColor: tema.secundaria, color: '#fff' }}
            >
              1
            </span>
            <span className="text-sm">Fonte: {tema.fonte.split(',')[0].replace(/['"]/g, '')}</span>
          </div>
        </div>
      </div>

      {erro && (
        <Alert variant="destructive">
          <AlertDescription>{erro}</AlertDescription>
        </Alert>
      )}

      <div className="flex justify-end">
        <Button type="submit" disabled={salvando || !dados.nome.trim() || !slugOk || !coresOk}>
          {salvando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
          {dados.id ? 'Salvar cliente' : 'Cadastrar cliente'}
        </Button>
      </div>
    </form>
  );
};

export interface PortalCardProps {
  cliente: Cliente;
  link: string | null;
  ocupado?: boolean;
  onGerar: () => void;
  onRevogar: () => void;
  onCopiar: (link: string) => void;
}

/** O endereço do cliente e a chave que abre o material. */
export const PortalCard = ({
  cliente,
  link,
  ocupado,
  onGerar,
  onRevogar,
  onCopiar,
}: PortalCardProps) => {
  if (!cliente.slug)
    return (
      <p className="text-sm text-muted-foreground">
        Defina o endereço do portal (ex.: brb) e salve para gerar o link do cliente.
      </p>
    );
  return (
    <div className="space-y-3" data-testid="portal-card">
      <p className="text-sm text-muted-foreground">
        O cliente vê todas as pautas dele neste endereço. Sem a chave do link, a página não mostra
        nada. Trocar a chave invalida o link anterior na hora.
      </p>
      {link ? (
        <div className="flex items-center gap-2">
          <Input readOnly value={link} className="font-mono text-xs" aria-label="Link do portal" />
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => onCopiar(link)}
            aria-label="Copiar link do portal"
          >
            <Copy className="h-4 w-4" />
          </Button>
        </div>
      ) : (
        <p className="rounded-md bg-muted px-3 py-2 text-sm">
          Portal fechado: nenhuma chave ativa.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" disabled={ocupado} onClick={onGerar}>
          <KeyRound className="mr-1 h-4 w-4" />
          {link ? 'Trocar chave' : 'Gerar link do portal'}
        </Button>
        {link && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="text-destructive"
            disabled={ocupado}
            onClick={() => {
              if (window.confirm('Fechar o portal? O link atual para de abrir.')) onRevogar();
            }}
          >
            <Link2Off className="mr-1 h-4 w-4" /> Fechar portal
          </Button>
        )}
      </div>
    </div>
  );
};
