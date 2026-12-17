import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { PRAZOS } from '@/lib/linkDoCliente';
import type { NovaPauta } from '@/lib/montarPauta';

export interface ClienteOpcao {
  id: string;
  nome: string;
}

export interface CriarPautaFormProps {
  clientes: ClienteOpcao[];
  enviando?: boolean;
  erro?: string | null;
  onCriar: (dados: NovaPauta) => void;
}

/** Cliente do cadastro, título, prazo e validade do link. As peças vêm depois. */
export const CriarPautaForm = ({ clientes, enviando, erro, onCriar }: CriarPautaFormProps) => {
  const [clienteId, setClienteId] = useState('');
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [prazo, setPrazo] = useState('');
  const [validade, setValidade] = useState<number | null>(30);
  const cliente = clientes.find((c) => c.id === clienteId);

  return (
    <form
      className="max-w-2xl space-y-5 rounded-2xl border bg-card p-6"
      data-testid="criar-pauta"
      onSubmit={(e) => {
        e.preventDefault();
        if (!cliente || !titulo.trim()) return;
        onCriar({ cliente, titulo, descricao, prazo: prazo || null, validadeDias: validade });
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="cliente">Cliente</Label>
        <select
          id="cliente"
          required
          className="h-10 w-full rounded-md border bg-background px-3 text-sm"
          value={clienteId}
          onChange={(e) => setClienteId(e.target.value)}
        >
          <option value="">Escolha o cliente…</option>
          {clientes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </select>
        <p className="text-xs text-muted-foreground">
          A tela do cliente usa a marca cadastrada.{' '}
          <Link to="/clientes" className="underline">
            Cadastrar ou editar clientes
          </Link>
        </p>
      </div>

      <div className="space-y-1">
        <Label htmlFor="titulo">Título</Label>
        <Input
          id="titulo"
          required
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          placeholder="Redes sociais · janeiro 2027"
        />
      </div>

      <div className="space-y-1">
        <Label htmlFor="descricao">Recado para o cliente (opcional)</Label>
        <Textarea
          id="descricao"
          rows={2}
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          placeholder="Aprove cada peça ou peça ajuste. Toque na arte para apontar um ponto."
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="prazo">Responder até</Label>
          <Input id="prazo" type="date" value={prazo} onChange={(e) => setPrazo(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="validade">Validade do link</Label>
          <select
            id="validade"
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
            value={validade ?? ''}
            onChange={(e) => setValidade(e.target.value ? Number(e.target.value) : null)}
          >
            {PRAZOS.map((p) => (
              <option key={p.rotulo} value={p.dias ?? ''}>
                {p.rotulo}
              </option>
            ))}
          </select>
        </div>
      </div>

      {erro && (
        <Alert variant="destructive">
          <AlertDescription>{erro}</AlertDescription>
        </Alert>
      )}

      <div className="flex justify-end">
        <Button type="submit" disabled={enviando || !cliente || !titulo.trim()}>
          {enviando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
          Criar e adicionar peças
        </Button>
      </div>
    </form>
  );
};
