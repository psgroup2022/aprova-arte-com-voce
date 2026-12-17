import { ArrowRight, CalendarClock, CheckCircle2, Clock, PenLine } from 'lucide-react';
import { Progress } from '@/components/ui/progress';
import type { MarcaCliente } from '@/lib/temasCliente';
import { situacaoDaPauta, type PautaDoPortal, type SituacaoPauta } from '@/types/portal';
import { AvisoDePrivacidade } from './MolduraDaMarca';

const ROTULO: Record<SituacaoPauta, { texto: string; icone: typeof Clock; classe: string }> = {
  revisar: {
    texto: 'Aguardando sua revisão',
    icone: Clock,
    classe: 'bg-primary text-primary-foreground',
  },
  entregue: { texto: 'Revisão entregue', icone: CheckCircle2, classe: 'bg-muted text-foreground' },
  aprovada: {
    texto: 'Aprovada',
    icone: CheckCircle2,
    classe: 'bg-success text-success-foreground',
  },
  ajustes: {
    texto: 'Em ajuste pela equipe',
    icone: PenLine,
    classe: 'bg-warning text-warning-foreground',
  },
};

const data = (iso: string | null) => {
  if (!iso) return null;
  const [a, m, d] = iso.slice(0, 10).split('-');
  return a && m && d ? `${d}/${m}` : null;
};

export interface PortalClienteViewProps {
  cliente: MarcaCliente;
  pautas: PautaDoPortal[];
  onAbrir: (token: string) => void;
}

/** A lista de pautas do cliente: abertas primeiro, depois as já respondidas. */
export const PortalClienteView = ({ cliente, pautas, onAbrir }: PortalClienteViewProps) => {
  const abertas = pautas.filter((p) => situacaoDaPauta(p) === 'revisar');
  const outras = pautas.filter((p) => situacaoDaPauta(p) !== 'revisar');

  const Cartao = ({ p }: { p: PautaDoPortal }) => {
    const s = ROTULO[situacaoDaPauta(p)];
    const Icone = s.icone;
    const prazo = data(p.data_prazo);
    return (
      <li>
        <button
          onClick={() => onAbrir(p.token)}
          className="group flex w-full gap-4 rounded-2xl border bg-card p-3 text-left transition hover:shadow-md focus:outline-none focus:ring-2 focus:ring-ring"
          data-testid="pauta-portal"
        >
          <span className="h-28 w-24 flex-none overflow-hidden rounded-xl bg-muted">
            {p.capa && <img src={p.capa} alt="" className="h-full w-full object-cover" />}
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-2 py-1">
            <span
              className={`inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${s.classe}`}
            >
              <Icone className="h-3.5 w-3.5" /> {s.texto}
            </span>
            <span className="font-semibold leading-tight">{p.titulo}</span>
            <span className="flex items-center gap-3 text-xs text-muted-foreground">
              {prazo && (
                <span className="flex items-center gap-1">
                  <CalendarClock className="h-3.5 w-3.5" /> até {prazo}
                </span>
              )}
              <span>
                {p.decididas} de {p.total} decididas
              </span>
            </span>
            <Progress value={p.total ? (p.decididas / p.total) * 100 : 0} className="h-1.5" />
          </span>
          <ArrowRight className="mt-1 h-5 w-5 flex-none text-muted-foreground transition group-hover:translate-x-0.5" />
        </button>
      </li>
    );
  };

  return (
    <div className="mx-auto max-w-3xl space-y-8" data-testid="portal-cliente">
      <header>
        <h1 className="text-2xl font-bold md:text-3xl">Aprovações {cliente.nome}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Toque numa pauta para ver as peças, aprovar ou pedir ajuste.
        </p>
      </header>

      <section aria-labelledby="abertas" className="space-y-3">
        <h2
          id="abertas"
          className="text-sm font-semibold uppercase tracking-wide text-muted-foreground"
        >
          Para revisar ({abertas.length})
        </h2>
        {abertas.length ? (
          <ul className="space-y-3">
            {abertas.map((p) => (
              <Cartao key={p.token} p={p} />
            ))}
          </ul>
        ) : (
          <p className="rounded-2xl border bg-card p-6 text-center text-sm text-muted-foreground">
            Nada esperando por você agora.
          </p>
        )}
      </section>

      {outras.length > 0 && (
        <section aria-labelledby="anteriores" className="space-y-3">
          <h2
            id="anteriores"
            className="text-sm font-semibold uppercase tracking-wide text-muted-foreground"
          >
            Já respondidas
          </h2>
          <ul className="space-y-3">
            {outras.map((p) => (
              <Cartao key={p.token} p={p} />
            ))}
          </ul>
        </section>
      )}

      <AvisoDePrivacidade cliente={cliente.nome} />
    </div>
  );
};
