import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { Layout } from '@/components/Layout';
import { Button } from '@/components/ui/button';
import { ClienteForm, PortalCard } from '@/components/clientes/ClienteForm';
import { useToast } from '@/hooks/use-toast';
import { supabaseUntyped } from '@/integrations/supabase/untyped';
import {
  enviarLogo,
  gerarChavePortal,
  linkDoPortal,
  revogarChavePortal,
  salvarCliente,
  type DadosCliente,
} from '@/lib/clientes';
import { resolverTema, TEMAS } from '@/lib/temasCliente';
import type { Cliente } from '@/types/database';

/** /clientes — cadastro, marca e portal de cada cliente. */
export const Clientes = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [selecionado, setSelecionado] = useState<string | null>(null);

  const { data: clientes = [] } = useQuery({
    queryKey: ['clientes-portal'],
    queryFn: async () => {
      const { data, error } = await supabaseUntyped
        .from('clientes')
        .select('*')
        .eq('ativo', true)
        .order('nome');
      if (error) throw new Error(error.message);
      return (data ?? []) as Cliente[];
    },
  });
  const atual = clientes.find((c) => c.id === selecionado) ?? null;
  const recarregar = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['clientes-portal'] }),
      queryClient.invalidateQueries({ queryKey: ['clientes'] }),
    ]);

  const salvar = useMutation({
    mutationFn: (dados: DadosCliente) => salvarCliente(supabaseUntyped, dados),
    onSuccess: async (c) => {
      await recarregar();
      setSelecionado(c.id);
      toast({ title: 'Cliente salvo' });
    },
  });
  const logo = useMutation({ mutationFn: (f: File) => enviarLogo(supabaseUntyped, f) });
  const gerar = useMutation({
    mutationFn: (id: string) => gerarChavePortal(supabaseUntyped, id),
    onSuccess: recarregar,
  });
  const revogar = useMutation({
    mutationFn: (id: string) => revogarChavePortal(supabaseUntyped, id),
    onSuccess: recarregar,
  });

  return (
    <Layout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold">Clientes</h1>
            <p className="mt-1 text-muted-foreground">
              Marca na tela do cliente e o portal de cada um.
            </p>
          </div>
          <Button onClick={() => setSelecionado('novo')}>
            <Plus className="mr-1 h-4 w-4" /> Novo cliente
          </Button>
        </div>

        <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
          <ul className="space-y-2" aria-label="Clientes">
            {clientes.map((c) => {
              const tema = resolverTema({
                ...c,
                logo_url: c.logo_url ?? null,
                tema: c.tema ?? null,
                cor_primaria: c.cor_primaria ?? null,
                cor_secundaria: c.cor_secundaria ?? null,
              });
              return (
                <li key={c.id}>
                  <button
                    onClick={() => setSelecionado(c.id)}
                    className={`flex w-full items-center gap-3 rounded-xl border bg-card p-3 text-left ${
                      selecionado === c.id ? 'ring-2 ring-primary' : ''
                    }`}
                  >
                    <span
                      className="h-8 w-8 flex-none rounded-lg"
                      style={{ backgroundColor: tema.primaria }}
                      aria-hidden
                    />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{c.nome}</span>
                      <span className="block text-xs text-muted-foreground">
                        {c.slug ? `/${c.slug}` : 'sem portal'} · {TEMAS[tema.id].rotulo}
                        {c.portal_chave ? ' · portal aberto' : ''}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
            {clientes.length === 0 && (
              <li className="text-sm text-muted-foreground">Nenhum cliente cadastrado.</li>
            )}
          </ul>

          {selecionado ? (
            <div className="space-y-6">
              <section className="rounded-2xl border bg-card p-5">
                <h2 className="mb-4 text-lg font-semibold">
                  {atual ? atual.nome : 'Novo cliente'}
                </h2>
                <ClienteForm
                  cliente={atual}
                  salvando={salvar.isPending}
                  enviandoLogo={logo.isPending}
                  erro={salvar.error?.message ?? logo.error?.message ?? null}
                  onSalvar={(d) => salvar.mutate(d)}
                  onLogo={(f) => logo.mutateAsync(f)}
                />
              </section>
              {atual && (
                <section className="rounded-2xl border bg-card p-5">
                  <h2 className="mb-3 text-lg font-semibold">Portal do cliente</h2>
                  <PortalCard
                    cliente={atual}
                    link={
                      atual.slug && atual.portal_chave
                        ? linkDoPortal(window.location.origin, atual.slug, atual.portal_chave)
                        : null
                    }
                    ocupado={gerar.isPending || revogar.isPending}
                    onGerar={() => gerar.mutate(atual.id)}
                    onRevogar={() => revogar.mutate(atual.id)}
                    onCopiar={(l) =>
                      void navigator.clipboard
                        .writeText(l)
                        .then(() => toast({ title: 'Link do portal copiado' }))
                        .catch(() => toast({ title: 'Copie manualmente', variant: 'destructive' }))
                    }
                  />
                </section>
              )}
            </div>
          ) : (
            <p className="rounded-2xl border bg-card p-8 text-center text-sm text-muted-foreground">
              Escolha um cliente para editar a marca e o portal.
            </p>
          )}
        </div>
      </div>
    </Layout>
  );
};

export default Clientes;
