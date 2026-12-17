import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ImagePlus, Loader2, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  DECISAO_ROTULO,
  mover,
  TIPOS_DE_PECA,
  type DadosPeca,
  type Peca,
  type TipoPeca,
} from '@/lib/montarPauta';

/**
 * Uma peça no painel: tipo, data, legenda, hashtags e as artes (slides).
 *
 * Peça nova guarda os arquivos aqui até "Adicionar peça". Peça existente
 * sobe arte nova na hora e grava a ordem a cada arrasto — uma coisa a menos
 * para esquecer de salvar.
 */

const soImagens = (lista: FileList | File[] | null) =>
  Array.from(lista ?? []).filter((f) => f.type.startsWith('image/'));

export const ZonaDeArtes = ({
  onArquivos,
  desabilitada,
  enviando,
}: {
  onArquivos: (arquivos: File[]) => void;
  desabilitada?: boolean;
  enviando?: boolean;
}) => {
  const input = useRef<HTMLInputElement>(null);
  const [sobre, setSobre] = useState(false);
  return (
    <div
      role="button"
      tabIndex={desabilitada ? -1 : 0}
      aria-disabled={desabilitada}
      aria-label="Adicionar artes: arraste imagens ou clique para escolher"
      data-testid="zona-artes"
      onClick={() => !desabilitada && input.current?.click()}
      onKeyDown={(e) => {
        if (!desabilitada && (e.key === 'Enter' || e.key === ' ')) input.current?.click();
      }}
      onDragOver={(e) => {
        if (desabilitada || !e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setSobre(true);
      }}
      onDragLeave={() => setSobre(false)}
      onDrop={(e) => {
        if (desabilitada || !e.dataTransfer.files.length) return;
        e.preventDefault();
        setSobre(false);
        const imagens = soImagens(e.dataTransfer.files);
        if (imagens.length) onArquivos(imagens);
      }}
      className={`flex min-h-[96px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed p-4 text-center text-sm transition-colors ${
        sobre ? 'border-primary bg-primary/5' : 'border-border'
      } ${desabilitada ? 'cursor-not-allowed opacity-50' : 'hover:border-primary/60'}`}
    >
      {enviando ? (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      ) : (
        <ImagePlus className="h-5 w-5 text-muted-foreground" />
      )}
      <span className="font-medium">
        {enviando ? 'Preparando e enviando…' : 'Arraste as artes aqui ou clique para escolher'}
      </span>
      <span className="text-xs text-muted-foreground">
        PNG ou JPG. Redimensionadas no navegador para 1400 px, JPEG 90.
      </span>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        data-testid="input-artes"
        onChange={(e) => {
          const imagens = soImagens(e.target.files);
          if (imagens.length) onArquivos(imagens);
          e.target.value = '';
        }}
      />
    </div>
  );
};

interface Miniatura {
  id: string;
  url: string;
  nome: string;
}

/** Slides com arrastar para reordenar e botões ◀ ▶ (teclado/celular). */
export const FilaDeSlides = ({
  itens,
  desabilitada,
  onOrdenar,
  onRemover,
}: {
  itens: Miniatura[];
  desabilitada?: boolean;
  onOrdenar: (ids: string[]) => void;
  onRemover: (id: string) => void;
}) => {
  const [arrastando, setArrastando] = useState<number | null>(null);
  if (itens.length === 0) return null;
  const mudar = (de: number, para: number) => onOrdenar(mover(itens, de, para).map((i) => i.id));

  return (
    <ol className="flex gap-3 overflow-x-auto pb-1" aria-label="Ordem dos slides">
      {itens.map((item, i) => (
        <li
          key={item.id}
          draggable={!desabilitada}
          onDragStart={() => setArrastando(i)}
          onDragOver={(e) => arrastando !== null && e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (arrastando !== null) mudar(arrastando, i);
            setArrastando(null);
          }}
          onDragEnd={() => setArrastando(null)}
          className={`relative w-28 flex-none rounded-lg border bg-card p-1 ${
            arrastando === i ? 'opacity-50' : ''
          } ${desabilitada ? '' : 'cursor-grab'}`}
          data-testid="slide"
        >
          <img
            src={item.url}
            alt={`Slide ${i + 1}: ${item.nome}`}
            className="aspect-[4/5] w-full rounded-md bg-muted object-cover"
          />
          <span className="absolute left-2 top-2 rounded bg-black/70 px-1.5 text-xs font-semibold text-white">
            {i + 1}
          </span>
          {!desabilitada && (
            <div className="mt-1 flex items-center justify-between">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                disabled={i === 0}
                onClick={() => mudar(i, i - 1)}
                aria-label={`Mover slide ${i + 1} para a esquerda`}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-destructive"
                onClick={() => onRemover(item.id)}
                aria-label={`Remover slide ${i + 1}`}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                disabled={i === itens.length - 1}
                onClick={() => mudar(i, i + 1)}
                aria-label={`Mover slide ${i + 1} para a direita`}
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
        </li>
      ))}
    </ol>
  );
};

export interface EditorPecaProps {
  /** Ausente: peça nova. */
  peca?: Peca;
  somenteLeitura?: boolean;
  salvando?: boolean;
  enviandoArtes?: boolean;
  onSalvar: (dados: DadosPeca, arquivos: File[]) => void;
  onEnviarArtes?: (arquivos: File[]) => void;
  onOrdenar?: (ids: string[]) => void;
  onRemoverArte?: (id: string) => void;
  onRemover?: () => void;
  onCancelar?: () => void;
}

const dadosDe = (peca?: Peca): DadosPeca => ({
  tipo: peca?.tipo_material ?? 'estatico',
  data: peca?.data_postagem ?? '',
  legenda: peca?.legenda ?? '',
  hashtags: peca?.hashtags ?? '',
});

export const EditorPeca = ({
  peca,
  somenteLeitura,
  salvando,
  enviandoArtes,
  onSalvar,
  onEnviarArtes,
  onOrdenar,
  onRemoverArte,
  onRemover,
  onCancelar,
}: EditorPecaProps) => {
  const [dados, setDados] = useState<DadosPeca>(() => dadosDe(peca));
  const [pendentes, setPendentes] = useState<Array<{ id: string; arquivo: File; url: string }>>([]);
  const nova = !peca;
  const id = peca?.id ?? 'nova';

  useEffect(() => setDados(dadosDe(peca)), [peca]);
  // Libera as prévias locais ao sair (não a cada mudança: estão na tela).
  const previas = useRef(pendentes);
  previas.current = pendentes;
  useEffect(() => () => previas.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  const mudou = useMemo(() => {
    const base = dadosDe(peca);
    return (Object.keys(base) as Array<keyof DadosPeca>).some(
      (k) => (base[k] ?? '') !== (dados[k] ?? ''),
    );
  }, [dados, peca]);

  const receber = (arquivos: File[]) => {
    if (nova) {
      setPendentes((atual) => [
        ...atual,
        ...arquivos.map((arquivo, i) => ({
          id: `${Date.now()}-${i}-${arquivo.name}`,
          arquivo,
          url: URL.createObjectURL(arquivo),
        })),
      ]);
    } else onEnviarArtes?.(arquivos);
  };

  const decisao = peca ? DECISAO_ROTULO[peca.decisao_status] : null;

  return (
    <article
      className="space-y-4 rounded-2xl border bg-card p-4 md:p-5"
      aria-label={nova ? 'Nova peça' : `Peça ${peca.origem_peca_id ?? ''}`}
      data-testid={nova ? 'editor-nova-peca' : 'editor-peca'}
    >
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold">
          {nova ? 'Nova peça' : (peca.origem_peca_id ?? 'Peça')}
        </h3>
        {decisao && <Badge className={decisao.classe}>{decisao.texto}</Badge>}
        {peca?.decisao_nota && (
          <span className="text-xs text-muted-foreground">“{peca.decisao_nota}”</span>
        )}
        {!nova && !somenteLeitura && onRemover && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ml-auto text-destructive"
            onClick={() => {
              if (window.confirm('Remover esta peça da versão?')) onRemover();
            }}
          >
            <Trash2 className="mr-1 h-4 w-4" />
            Remover peça
          </Button>
        )}
      </header>

      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor={`tipo-${id}`}>Tipo</Label>
              <select
                id={`tipo-${id}`}
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                value={dados.tipo}
                disabled={somenteLeitura}
                onChange={(e) => setDados({ ...dados, tipo: e.target.value as TipoPeca })}
              >
                {TIPOS_DE_PECA.map((t) => (
                  <option key={t.valor} value={t.valor}>
                    {t.rotulo}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor={`data-${id}`}>Publicação</Label>
              <Input
                id={`data-${id}`}
                type="date"
                value={dados.data ?? ''}
                disabled={somenteLeitura}
                onChange={(e) => setDados({ ...dados, data: e.target.value })}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`legenda-${id}`}>Legenda</Label>
            <Textarea
              id={`legenda-${id}`}
              rows={6}
              value={dados.legenda}
              disabled={somenteLeitura}
              onChange={(e) => setDados({ ...dados, legenda: e.target.value })}
              placeholder="O texto que acompanha a peça."
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`hashtags-${id}`}>Hashtags</Label>
            <Input
              id={`hashtags-${id}`}
              value={dados.hashtags}
              disabled={somenteLeitura}
              onChange={(e) => setDados({ ...dados, hashtags: e.target.value })}
              placeholder="#previdencia #planejamento"
            />
          </div>
        </div>

        <div className="space-y-3">
          <Label>Artes {nova ? '' : `(${peca.artes.length})`}</Label>
          {nova ? (
            <FilaDeSlides
              itens={pendentes.map((p) => ({ id: p.id, url: p.url, nome: p.arquivo.name }))}
              onOrdenar={(ids) =>
                setPendentes((atual) =>
                  ids.map((i) => atual.find((p) => p.id === i)!).filter(Boolean),
                )
              }
              onRemover={(rid) =>
                setPendentes((atual) => {
                  const sai = atual.find((p) => p.id === rid);
                  if (sai) URL.revokeObjectURL(sai.url);
                  return atual.filter((p) => p.id !== rid);
                })
              }
            />
          ) : (
            <FilaDeSlides
              itens={peca.artes.map((a) => ({ id: a.id, url: a.url, nome: a.nome_arquivo }))}
              desabilitada={somenteLeitura}
              onOrdenar={(ids) => onOrdenar?.(ids)}
              onRemover={(rid) => onRemoverArte?.(rid)}
            />
          )}
          {!somenteLeitura && (
            <ZonaDeArtes
              onArquivos={receber}
              enviando={enviandoArtes}
              desabilitada={enviandoArtes}
            />
          )}
        </div>
      </div>

      {!somenteLeitura && (
        <footer className="flex flex-wrap items-center justify-end gap-2">
          {!nova && peca.decisao_status !== 'pendente' && mudou && (
            <span className="mr-auto text-xs text-muted-foreground">
              Salvar volta esta peça para “aguardando cliente”.
            </span>
          )}
          {onCancelar && (
            <Button type="button" variant="ghost" onClick={onCancelar}>
              Cancelar
            </Button>
          )}
          <Button
            type="button"
            disabled={salvando || (!nova && !mudou)}
            onClick={() => {
              onSalvar(
                dados,
                pendentes.map((p) => p.arquivo),
              );
              if (nova) setPendentes([]);
            }}
          >
            {salvando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
            {nova ? 'Adicionar peça' : 'Salvar alterações'}
          </Button>
        </footer>
      )}
    </article>
  );
};
