import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { MolduraDaMarca } from '@/components/cliente/MolduraDaMarca';
import { PortalClienteView } from '@/components/cliente/PortalClienteView';
import { usePortalCliente } from '@/hooks/usePortalCliente';
import { chaveDoFragmento } from '@/lib/clientes';

/**
 * /:slug — o endereço de cada cliente (aprova.../brb).
 *
 * A chave vem depois do `#`. Sem ela, ou com ela errada, a página só diz para
 * pedir o link completo: não confirma nem que o cliente existe.
 */
export const PortalCliente = () => {
  const { slug = '' } = useParams();
  const { hash } = useLocation();
  const navigate = useNavigate();
  const chave = chaveDoFragmento(hash);
  const p = usePortalCliente(slug.toLowerCase(), chave);

  if (p.carregando)
    return (
      <MolduraDaMarca marca={null}>
        <div className="mx-auto max-w-3xl space-y-3">
          <Skeleton className="h-9 w-2/3" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      </MolduraDaMarca>
    );

  if (p.semChave || p.negado || p.erro || !p.cliente)
    return (
      <MolduraDaMarca marca={null}>
        <div
          className="mx-auto max-w-md space-y-3 rounded-2xl border bg-card p-8 text-center"
          data-testid="portal-negado"
        >
          <KeyRound className="mx-auto h-8 w-8 text-muted-foreground" />
          <h1 className="text-lg font-semibold">
            {p.erro ? 'Não consegui abrir agora' : 'Use o link completo que a Mirador enviou'}
          </h1>
          <p className="text-sm text-muted-foreground">
            {p.erro
              ? 'Verifique a conexão e tente de novo.'
              : 'Este endereço só abre com a chave de acesso que vem no link. Se ele não funcionar mais, peça um novo à equipe.'}
          </p>
        </div>
      </MolduraDaMarca>
    );

  return (
    <MolduraDaMarca marca={p.cliente}>
      <PortalClienteView
        cliente={p.cliente}
        pautas={p.pautas}
        onAbrir={(token) =>
          navigate(`/aprovacao/${token}`, { state: { portal: `/${slug}${hash}` } })
        }
      />
    </MolduraDaMarca>
  );
};

export default PortalCliente;
