import { useState } from 'react';
import { CheckCircle2, Circle, MessageSquare } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DECISAO_ROTULO, type Apontamento, type Peca } from '@/lib/montarPauta';

/**
 * O que o cliente respondeu à versão ativa, peça a peça: a decisão, o motivo
 * e cada apontamento sobre a arte, com o pino no lugar. A equipe marca o
 * apontamento como resolvido e pode deixar uma resposta curta, que o cliente
 * vê junto do pino.
 */

const quando = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('pt-BR', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

const LinhaApontamento = ({
  numero,
  apontamento,
  salvando,
  somenteLeitura,
  onResolver,
}: {
  numero: number;
  apontamento: Apontamento;
  salvando: boolean;
  somenteLeitura?: boolean;
  onResolver: (resolvido: boolean, resposta?: string) => void;
}) => {
  const [resposta, setResposta] = useState('');
  return (
    <li className="flex gap-3 border-b border-dashed py-3 last:border-0" data-testid="apontamento">
      <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
        {numero}
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <p
          className={`text-sm ${apontamento.resolvido ? 'text-muted-foreground line-through' : ''}`}
        >
          {apontamento.texto}
        </p>
        <p className="text-xs text-muted-foreground">
          {apontamento.autor ?? 'Cliente'} · {quando(apontamento.criado_em)}
        </p>
        {apontamento.resposta && (
          <p className="rounded-md bg-muted px-2 py-1 text-xs">Equipe: {apontamento.resposta}</p>
        )}
        {!somenteLeitura && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {!apontamento.resolvido && (
              <Input
                value={resposta}
                onChange={(e) => setResposta(e.target.value)}
                placeholder="Resposta para o cliente (opcional)"
                className="h-8 max-w-xs text-xs"
                aria-label={`Resposta ao apontamento ${numero}`}
              />
            )}
            <Button
              type="button"
              size="sm"
              variant={apontamento.resolvido ? 'ghost' : 'outline'}
              disabled={salvando}
              onClick={() => {
                onResolver(!apontamento.resolvido, resposta || undefined);
                setResposta('');
              }}
            >
              {apontamento.resolvido ? (
                <>
                  <Circle className="mr-1 h-3.5 w-3.5" /> Reabrir
                </>
              ) : (
                <>
                  <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Marcar resolvido
                </>
              )}
            </Button>
          </div>
        )}
      </div>
    </li>
  );
};

export interface RespostasDoClienteProps {
  pecas: Peca[];
  apontamentos: Apontamento[];
  entregueEm: string | null;
  entreguePor: string | null;
  salvandoId?: string | null;
  somenteLeitura?: boolean;
  onResolver: (id: string, resolvido: boolean, resposta?: string) => void;
}

export const RespostasDoCliente = ({
  pecas,
  apontamentos,
  entregueEm,
  entreguePor,
  salvandoId,
  somenteLeitura,
  onResolver,
}: RespostasDoClienteProps) => {
  if (pecas.length === 0)
    return (
      <p className="rounded-2xl border bg-card p-8 text-center text-sm text-muted-foreground">
        Nenhuma versão publicada ainda. Publique a pauta para o cliente responder.
      </p>
    );

  const decididas = pecas.filter((p) => p.decisao_status !== 'pendente').length;
  const abertos = apontamentos.filter((a) => !a.resolvido).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4 text-sm">
        <span>
          <b>{decididas}</b> de {pecas.length} peças decididas
        </span>
        <span className="text-muted-foreground">·</span>
        <span>
          <b>{abertos}</b> apontamento(s) em aberto
        </span>
        <span className="ml-auto">
          {entregueEm ? (
            <Badge className="bg-success text-success-foreground">
              Revisão entregue{entreguePor ? ` por ${entreguePor}` : ''} · {quando(entregueEm)}
            </Badge>
          ) : (
            <Badge variant="outline">Cliente ainda não entregou</Badge>
          )}
        </span>
      </div>

      {pecas.map((peca) => {
        const deles = apontamentos.filter((a) => a.bloco_id === peca.id);
        const decisao = DECISAO_ROTULO[peca.decisao_status];
        return (
          <section
            key={peca.id}
            className="grid gap-4 rounded-2xl border bg-card p-4 md:grid-cols-[220px_minmax(0,1fr)]"
            aria-label={`Respostas da peça ${peca.origem_peca_id ?? ''}`}
            data-testid="resposta-peca"
          >
            <div className="space-y-2">
              {peca.artes.slice(0, 1).map((arte) => (
                <div key={arte.id} className="relative overflow-hidden rounded-lg bg-muted">
                  <img
                    src={arte.url}
                    alt={`Arte da peça ${peca.origem_peca_id ?? ''}`}
                    className="aspect-[4/5] w-full object-cover"
                  />
                  {deles
                    .filter((a) => a.arquivo_id === arte.id)
                    .map((a) => (
                      <span
                        key={a.id}
                        className="absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-primary text-xs font-bold text-primary-foreground shadow"
                        style={{ left: `${a.x}%`, top: `${a.y}%` }}
                        aria-hidden
                      >
                        {deles.indexOf(a) + 1}
                      </span>
                    ))}
                </div>
              ))}
              {peca.artes.length > 1 && (
                <p className="text-xs text-muted-foreground">{peca.artes.length} slides</p>
              )}
            </div>
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold">{peca.origem_peca_id ?? 'Peça'}</h3>
                <Badge className={decisao.classe}>{decisao.texto}</Badge>
                {peca.decisao_por && (
                  <span className="text-xs text-muted-foreground">
                    {peca.decisao_por} · {quando(peca.decisao_em)}
                  </span>
                )}
              </div>
              {peca.decisao_nota && (
                <p className="rounded-md border-l-4 border-destructive bg-destructive/5 px-3 py-2 text-sm">
                  {peca.decisao_nota}
                </p>
              )}
              {deles.length > 0 ? (
                <ul aria-label="Apontamentos">
                  {deles.map((a, i) => (
                    <LinhaApontamento
                      key={a.id}
                      numero={i + 1}
                      apontamento={a}
                      salvando={salvandoId === a.id}
                      somenteLeitura={somenteLeitura}
                      onResolver={(resolvido, resposta) => onResolver(a.id, resolvido, resposta)}
                    />
                  ))}
                </ul>
              ) : (
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  <MessageSquare className="h-3.5 w-3.5" /> Sem apontamentos nesta peça.
                </p>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
};
