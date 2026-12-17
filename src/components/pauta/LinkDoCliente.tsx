import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Copy, Link2Off, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { supabaseUntyped } from '@/integrations/supabase/untyped';
import {
  PRAZOS,
  situacaoDoLink,
  type EstadoDoLink,
  type SituacaoDoLink,
} from '@/lib/linkDoCliente';

/**
 * O link que o cliente recebe, com validade e revogação.
 *
 * O link nasce no squad, que o mantém igual entre republicações. Daqui a
 * equipe pode cortá-lo (revogar) ou trocá-lo por outro com prazo (renovar).
 * Renovar invalida o anterior no mesmo instante: quem tinha o link velho para
 * de conseguir abrir e gravar.
 */

const formatar = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

export const LinkDoCliente = ({
  pauta,
  naoPublicada = false,
}: {
  pauta: EstadoDoLink;
  /** Nenhuma versão no ar: o link existe, mas ainda não abre nada. */
  naoPublicada?: boolean;
}) => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [dias, setDias] = useState<number | null>(30);
  const situacao = situacaoDoLink(pauta);
  const link = pauta.token_publico
    ? `${window.location.origin}/aprovacao/${pauta.token_publico}`
    : '';

  const atualizar = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['pauta', pauta.id] }),
      queryClient.invalidateQueries({ queryKey: ['montar-pauta', pauta.id] }),
    ]);

  const revogar = useMutation({
    mutationFn: async () => {
      const { error } = await supabaseUntyped.rpc('revogar_link', { p_pauta: pauta.id });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({
        title: 'Link revogado',
        description: 'O cliente não consegue mais abrir nem responder.',
      });
      void atualizar();
    },
    onError: () => toast({ title: 'Não foi possível revogar', variant: 'destructive' }),
  });

  const renovar = useMutation({
    mutationFn: async () => {
      const expira = dias ? new Date(Date.now() + dias * 86_400_000).toISOString() : null;
      const { error } = await supabaseUntyped.rpc('renovar_link', {
        p_pauta: pauta.id,
        p_expira_em: expira,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({
        title: 'Novo link gerado',
        description: 'O link anterior deixou de valer. Envie o novo ao cliente.',
      });
      void atualizar();
    },
    onError: () => toast({ title: 'Não foi possível gerar o link', variant: 'destructive' }),
  });

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast({ title: 'Link copiado' });
    } catch {
      toast({ title: 'Copie o link manualmente', variant: 'destructive' });
    }
  };

  const legenda: Record<SituacaoDoLink, string> = {
    sem_link: 'Esta pauta ainda não tem link para o cliente.',
    revogado: `Revogado em ${pauta.token_revogado_em ? formatar(pauta.token_revogado_em) : ''}. Gere um novo para reenviar.`,
    vencido: `Venceu em ${pauta.token_expira_em ? formatar(pauta.token_expira_em) : ''}. Gere um novo para reenviar.`,
    ativo: pauta.token_expira_em
      ? `Ativo até ${formatar(pauta.token_expira_em)}.`
      : 'Ativo, sem prazo de validade.',
  };

  return (
    <section className="p-4 border-b space-y-3" aria-labelledby="link-do-cliente">
      <h2 id="link-do-cliente" className="text-sm font-semibold">
        Link do cliente
      </h2>
      <p className="text-xs text-muted-foreground" data-testid="situacao-link">
        {legenda[situacao]}
      </p>

      {situacao === 'ativo' && naoPublicada && (
        <p
          className="rounded-md border border-warning/50 bg-warning/10 px-2 py-1.5 text-xs"
          data-testid="link-nao-publicado"
        >
          <strong>Ainda não publicada.</strong> O link só abre depois de “Publicar para o cliente”;
          antes disso o cliente vê “Este link não abre nenhuma pauta”.
        </p>
      )}

      {situacao === 'ativo' && (
        <div className="flex items-center gap-2">
          <Input value={link} readOnly className="flex-1 text-xs" aria-label="Link do cliente" />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={copiar}
            aria-label="Copiar link"
          >
            <Copy className="h-4 w-4" />
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs text-muted-foreground" htmlFor="prazo-link">
          Validade do novo link
        </label>
        <select
          id="prazo-link"
          className="h-8 rounded-md border bg-background px-2 text-xs"
          value={dias ?? ''}
          onChange={(e) => setDias(e.target.value ? Number(e.target.value) : null)}
        >
          {PRAZOS.map((p) => (
            <option key={p.rotulo} value={p.dias ?? ''}>
              {p.rotulo}
            </option>
          ))}
        </select>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => renovar.mutate()}
          disabled={renovar.isPending}
        >
          <RefreshCw className="h-4 w-4 mr-1" />
          Gerar novo link
        </Button>
        {situacao === 'ativo' && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="text-destructive"
            onClick={() => {
              if (window.confirm('Revogar o link? O cliente deixa de conseguir abrir e responder.'))
                revogar.mutate();
            }}
            disabled={revogar.isPending}
          >
            <Link2Off className="h-4 w-4 mr-1" />
            Revogar
          </Button>
        )}
      </div>
    </section>
  );
};
