import { useState, type ReactNode } from 'react';
import { Eye, GitBranchPlus, Lock, Plus, Send } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import type {
  Apontamento,
  DadosPeca,
  ModoEdicao,
  PautaMontagem,
  Peca,
  Versao,
} from '@/lib/montarPauta';
import type { PecaDoLote } from '@/lib/lotePauta';
import { EditorPeca } from './EditorPeca';
import { ImportarLote } from './ImportarLote';
import { RespostasDoCliente } from './RespostasDoCliente';

/**
 * A tela "Montar pauta", sem dados nem rede: tudo entra por props. A página
 * (`pages/MontarPauta`) liga isto ao banco; a prévia de desenvolvimento liga a
 * dados de exemplo.
 */

const STATUS: Record<string, string> = {
  rascunho: 'Rascunho',
  aguardando_aprovacao: 'Com o cliente',
  aprovada: 'Aprovada',
  rejeitada: 'Com ajustes',
};

const formatarData = (iso: string | null) => {
  if (!iso) return null;
  const [a, m, d] = iso.slice(0, 10).split('-');
  return a && m && d ? `${d}/${m}/${a}` : null;
};

export interface MontarPautaViewProps {
  pauta: PautaMontagem;
  versoes: Versao[];
  ativa: Versao | null;
  modo: ModoEdicao;
  pecasEmEdicao: Peca[];
  pecasAtivas: Peca[];
  apontamentos: Apontamento[];
  /** O cartão do link (copiar, renovar, revogar). */
  cartaoDoLink?: ReactNode;
  linkDoCliente?: string | null;
  ocupado?: {
    publicando?: boolean;
    criandoVersao?: boolean;
    novaPeca?: boolean;
    pecaId?: string | null;
    artesPecaId?: string | null;
    apontamentoId?: string | null;
  };
  erro?: string | null;
  abaInicial?: 'pecas' | 'respostas';
  onNovaVersao: () => void;
  onPublicar: () => void;
  onNovaPeca: (dados: DadosPeca, arquivos: File[]) => void;
  /** Várias peças de uma vez (docx do briefing ou várias artes). Sem ela, o painel some. */
  onCriarLote?: (pecas: PecaDoLote[]) => Promise<void>;
  progressoLote?: { feitas: number; total: number } | null;
  onSalvarPeca: (peca: Peca, dados: DadosPeca) => void;
  onRemoverPeca: (peca: Peca) => void;
  onEnviarArtes: (peca: Peca, arquivos: File[]) => void;
  onOrdenarArtes: (peca: Peca, ids: string[]) => void;
  onRemoverArte: (peca: Peca, arteId: string) => void;
  onResolver: (id: string, resolvido: boolean, resposta?: string) => void;
}

export const MontarPautaView = (props: MontarPautaViewProps) => {
  const { pauta, modo, ativa, pecasEmEdicao, pecasAtivas, apontamentos, ocupado = {} } = props;
  const [aba, setAba] = useState<'pecas' | 'respostas'>(props.abaInicial ?? 'pecas');
  const [abrindoNova, setAbrindoNova] = useState(false);

  const editando = modo.modo === 'editando';
  const somenteLeitura = !editando && modo.modo !== 'vazia';
  const pecas = editando ? pecasEmEdicao : pecasAtivas;
  const abertos = apontamentos.filter((a) => !a.resolvido).length;
  const prazo = formatarData(pauta.data_prazo);

  const faixa = (() => {
    if (modo.modo === 'somente_leitura')
      return { icone: <Lock className="h-4 w-4" />, texto: modo.motivo };
    if (modo.modo === 'travada')
      return {
        icone: <Lock className="h-4 w-4" />,
        texto: `O cliente já respondeu à V${modo.versao.numero_versao}. Para mudar arte ou legenda, crie uma nova versão: ele continua vendo a atual até você publicar.`,
      };
    if (modo.modo === 'editando' && modo.rascunho)
      return {
        icone: <GitBranchPlus className="h-4 w-4" />,
        texto: ativa
          ? `Editando o rascunho V${modo.versao.numero_versao}. O cliente ainda vê a V${ativa.numero_versao}. Peça alterada volta para “aguardando cliente”; as outras mantêm a decisão.`
          : `Rascunho V${modo.versao.numero_versao}: o cliente ainda não vê nada, e o link dele ainda não abre. Publique quando as peças estiverem prontas.`,
      };
    if (modo.modo === 'vazia')
      return {
        icone: <Plus className="h-4 w-4" />,
        texto: 'Pauta sem peças. Adicione as peças e publique para o cliente.',
      };
    return null;
  })();

  return (
    <div className="space-y-6" data-testid="montar-pauta">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">{pauta.cliente}</p>
          <h1 className="text-2xl font-semibold">{pauta.titulo}</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Badge variant="outline">{STATUS[pauta.status] ?? pauta.status}</Badge>
            {ativa && <span>No ar: V{ativa.numero_versao}</span>}
            {modo.modo === 'editando' && modo.rascunho && (
              <Badge className="bg-warning text-warning-foreground">
                Rascunho V{modo.versao.numero_versao}
              </Badge>
            )}
            {prazo && <span>· Responder até {prazo}</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {props.linkDoCliente && ativa && (
            <Button variant="outline" asChild>
              <a href={props.linkDoCliente} target="_blank" rel="noreferrer">
                <Eye className="mr-1 h-4 w-4" /> Ver como o cliente
              </a>
            </Button>
          )}
          {modo.modo === 'travada' && (
            <Button onClick={props.onNovaVersao} disabled={ocupado.criandoVersao}>
              <GitBranchPlus className="mr-1 h-4 w-4" /> Criar nova versão
            </Button>
          )}
          {editando && (modo.rascunho || !ativa) && (
            <Button
              onClick={props.onPublicar}
              disabled={ocupado.publicando || pecasEmEdicao.length === 0}
            >
              <Send className="mr-1 h-4 w-4" />
              {ativa ? `Publicar V${modo.versao.numero_versao}` : 'Publicar para o cliente'}
            </Button>
          )}
        </div>
      </header>

      {props.erro && (
        <Alert variant="destructive">
          <AlertDescription>{props.erro}</AlertDescription>
        </Alert>
      )}

      {faixa && (
        <div
          className="flex items-start gap-2 rounded-xl border bg-muted/50 px-4 py-3 text-sm"
          data-testid="faixa-modo"
        >
          <span className="mt-0.5">{faixa.icone}</span>
          <span className="flex-1">{faixa.texto}</span>
          {modo.modo === 'editando' && !ativa && pecasEmEdicao.length > 0 && (
            <Button
              size="sm"
              className="-my-1 flex-none"
              onClick={props.onPublicar}
              disabled={ocupado.publicando}
              data-testid="publicar-na-faixa"
            >
              <Send className="mr-1 h-4 w-4" /> Publicar para o cliente
            </Button>
          )}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          <div role="tablist" className="inline-flex rounded-lg border bg-card p-1 text-sm">
            {(
              [
                ['pecas', `Peças (${pecas.length})`],
                ['respostas', `Respostas do cliente${abertos ? ` · ${abertos} em aberto` : ''}`],
              ] as const
            ).map(([valor, rotulo]) => (
              <button
                key={valor}
                role="tab"
                aria-selected={aba === valor}
                onClick={() => setAba(valor)}
                className={`rounded-md px-3 py-1.5 ${
                  aba === valor ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                }`}
              >
                {rotulo}
              </button>
            ))}
          </div>

          {aba === 'pecas' ? (
            <div className="space-y-4">
              {!somenteLeitura && props.onCriarLote && (
                <ImportarLote
                  referencia={
                    pauta.data_prazo
                      ? new Date(`${pauta.data_prazo.slice(0, 10)}T12:00:00`)
                      : undefined
                  }
                  entraNoAr={editando && !modo.rascunho && Boolean(ativa)}
                  progresso={props.progressoLote}
                  onCriar={props.onCriarLote}
                />
              )}
              {pecas.map((peca) => (
                <EditorPeca
                  key={peca.id}
                  peca={peca}
                  somenteLeitura={!editando}
                  salvando={ocupado.pecaId === peca.id}
                  enviandoArtes={ocupado.artesPecaId === peca.id}
                  onSalvar={(dados) => props.onSalvarPeca(peca, dados)}
                  onEnviarArtes={(arquivos) => props.onEnviarArtes(peca, arquivos)}
                  onOrdenar={(ids) => props.onOrdenarArtes(peca, ids)}
                  onRemoverArte={(id) => props.onRemoverArte(peca, id)}
                  onRemover={() => props.onRemoverPeca(peca)}
                />
              ))}
              {!somenteLeitura &&
                (abrindoNova || pecas.length === 0 ? (
                  <EditorPeca
                    salvando={ocupado.novaPeca}
                    onSalvar={(dados, arquivos) => {
                      props.onNovaPeca(dados, arquivos);
                      setAbrindoNova(false);
                    }}
                    onCancelar={pecas.length ? () => setAbrindoNova(false) : undefined}
                  />
                ) : (
                  <Button variant="outline" className="w-full" onClick={() => setAbrindoNova(true)}>
                    <Plus className="mr-1 h-4 w-4" /> Adicionar peça
                  </Button>
                ))}
            </div>
          ) : (
            <RespostasDoCliente
              pecas={pecasAtivas}
              apontamentos={apontamentos}
              entregueEm={pauta.revisao_enviada_em}
              entreguePor={pauta.revisao_enviada_por}
              salvandoId={ocupado.apontamentoId}
              onResolver={props.onResolver}
            />
          )}
        </div>

        <aside className="space-y-4">
          {props.cartaoDoLink && (
            <div className="rounded-2xl border bg-card">{props.cartaoDoLink}</div>
          )}
          <div className="rounded-2xl border bg-card p-4 text-sm">
            <h2 className="mb-2 font-semibold">Versões</h2>
            {props.versoes.length === 0 ? (
              <p className="text-muted-foreground">Nenhuma ainda.</p>
            ) : (
              <ol className="space-y-1">
                {[...props.versoes].reverse().map((v) => (
                  <li key={v.id} className="flex items-center justify-between">
                    <span>V{v.numero_versao}</span>
                    <span className="text-xs text-muted-foreground">
                      {v.ativa
                        ? 'no ar'
                        : ativa && v.numero_versao > ativa.numero_versao
                          ? 'rascunho'
                          : 'anterior'}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
