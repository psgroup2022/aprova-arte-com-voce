import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { AlertTriangle, FileText, Images, Loader2, Replace } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { lerDocx } from '@/lib/lerDocx';
import { TIPOS_DE_PECA, type TipoPeca } from '@/lib/montarPauta';
import {
  desmarcarFeitas,
  ErroDoLote,
  montarDeArquivos,
  montarDoDocx,
  paraGravar,
  trocarPorOriginais,
  type Lote,
  type PecaDoLote,
  type PecaProposta,
} from '@/lib/lotePauta';

/**
 * "Várias peças de uma vez": lê o docx de briefing (ou várias artes soltas),
 * mostra a prévia de todas as peças e só grava quando a equipe confirmar.
 * Até lá nada sai do navegador.
 */

const ehDocx = (f: File) => /\.docx$/i.test(f.name) && !f.name.startsWith('~$');
const ehImagem = (f: File) => f.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(f.name);

type Origem = { tipo: 'docx'; nome: string } | { tipo: 'artes'; quantas: number };

export interface ImportarLoteProps {
  /** Referência para o ano das datas "DD/MM" (o prazo da pauta, ou hoje). */
  referencia?: Date;
  /** As peças entram na versão que o cliente já vê (não há rascunho). */
  entraNoAr?: boolean;
  progresso?: { feitas: number; total: number } | null;
  onCriar: (pecas: PecaDoLote[]) => Promise<void>;
  /** Para testes: lê o docx sem o File.arrayBuffer do navegador. */
  lerArquivo?: (f: File) => Promise<Uint8Array>;
}

const lerBytes = async (f: File) => new Uint8Array(await f.arrayBuffer());

const Soltar = ({
  onArquivos,
  children,
  className = '',
  testId,
}: {
  onArquivos: (arquivos: File[]) => void;
  children: ReactNode;
  className?: string;
  testId?: string;
}) => {
  const [sobre, setSobre] = useState(false);
  return (
    <div
      data-testid={testId}
      onDragOver={(e: DragEvent) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setSobre(true);
      }}
      onDragLeave={() => setSobre(false)}
      onDrop={(e: DragEvent) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setSobre(false);
        onArquivos(Array.from(e.dataTransfer.files));
      }}
      className={`${className} ${sobre ? 'border-primary bg-primary/5' : ''}`}
    >
      {children}
    </div>
  );
};

const Escolher = ({
  aceita,
  multiplo,
  rotulo,
  testId,
  onArquivos,
  children,
  variante = 'outline',
  desabilitado,
}: {
  aceita: string;
  multiplo?: boolean;
  rotulo: string;
  testId: string;
  onArquivos: (arquivos: File[]) => void;
  children: ReactNode;
  variante?: 'outline' | 'default' | 'ghost';
  desabilitado?: boolean;
}) => {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        type="button"
        variant={variante}
        aria-label={rotulo}
        disabled={desabilitado}
        onClick={() => input.current?.click()}
      >
        {children}
      </Button>
      <input
        ref={input}
        type="file"
        hidden
        accept={aceita}
        multiple={multiplo}
        data-testid={testId}
        onChange={(e) => {
          const lista = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (lista.length) onArquivos(lista);
        }}
      />
    </>
  );
};

const PecaNaPrevia = ({
  peca,
  numero,
  urls,
  desabilitada,
  onMudar,
}: {
  peca: PecaProposta;
  numero: number;
  urls: Map<Blob, string>;
  desabilitada?: boolean;
  onMudar: (p: PecaProposta) => void;
}) => {
  const id = `lote-${peca.chave}`;
  return (
    <li
      className={`grid gap-4 rounded-xl border p-3 md:grid-cols-[180px_minmax(0,1fr)] ${
        peca.incluir ? 'bg-card' : 'bg-muted/40 opacity-60'
      }`}
      data-testid="peca-previa"
      aria-label={`Peça ${numero}${peca.tema ? `: ${peca.tema}` : ''}`}
    >
      <div className="space-y-2">
        <label className="flex items-center gap-2 text-sm font-medium">
          <Checkbox
            checked={peca.incluir}
            disabled={desabilitada}
            onCheckedChange={(v) => onMudar({ ...peca, incluir: v === true })}
            aria-label={`Incluir a peça ${numero}`}
          />
          P{String(numero).padStart(2, '0')}
        </label>
        {peca.artes.length ? (
          <div className="flex gap-1 overflow-x-auto">
            {peca.artes.map((a, i) => (
              <img
                key={`${a.nome}-${i}`}
                src={urls.get(a.blob)}
                alt={`${a.nome} (slide ${i + 1})`}
                className={`${peca.artes.length > 1 ? 'w-20' : 'w-full'} flex-none rounded-md border bg-muted object-cover ${
                  peca.tipo === 'story' || peca.tipo === 'email' ? 'aspect-[9/16]' : 'aspect-[4/5]'
                }`}
              />
            ))}
          </div>
        ) : (
          <div className="flex aspect-[4/5] items-center justify-center rounded-md border border-dashed text-center text-xs text-muted-foreground">
            sem arte
          </div>
        )}
        {peca.artes.length > 1 && (
          <p className="text-xs text-muted-foreground">{peca.artes.length} slides</p>
        )}
      </div>

      <div className="min-w-0 space-y-2">
        {peca.tema && <p className="truncate text-sm font-semibold">{peca.tema}</p>}
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor={`${id}-tipo`} className="text-xs">
              Tipo
            </Label>
            <select
              id={`${id}-tipo`}
              className="h-9 w-full rounded-md border bg-background px-2 text-sm"
              value={peca.tipo}
              disabled={desabilitada}
              onChange={(e) => onMudar({ ...peca, tipo: e.target.value as TipoPeca })}
            >
              {TIPOS_DE_PECA.map((t) => (
                <option key={t.valor} value={t.valor}>
                  {t.rotulo}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${id}-data`} className="text-xs">
              Publicação
            </Label>
            <Input
              id={`${id}-data`}
              type="date"
              className="h-9"
              value={peca.data ?? ''}
              disabled={desabilitada}
              onChange={(e) => onMudar({ ...peca, data: e.target.value || null })}
            />
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${id}-legenda`} className="text-xs">
            Legenda
          </Label>
          <Textarea
            id={`${id}-legenda`}
            rows={4}
            value={peca.legenda}
            disabled={desabilitada}
            placeholder={
              peca.tipo === 'story' ? 'Story pode ir sem legenda.' : 'O texto que acompanha a peça.'
            }
            onChange={(e) => onMudar({ ...peca, legenda: e.target.value })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${id}-hashtags`} className="text-xs">
            Hashtags
          </Label>
          <Input
            id={`${id}-hashtags`}
            className="h-9"
            value={peca.hashtags}
            disabled={desabilitada}
            onChange={(e) => onMudar({ ...peca, hashtags: e.target.value })}
          />
        </div>
        {peca.avisos.length > 0 && (
          <ul className="space-y-1">
            {peca.avisos.map((a) => (
              <li key={a} className="flex items-start gap-1 text-xs text-muted-foreground">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none text-warning" />
                <span>{a}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
};

export const ImportarLote = ({
  referencia,
  entraNoAr,
  progresso,
  onCriar,
  lerArquivo = lerBytes,
}: ImportarLoteProps) => {
  const [lote, setLote] = useState<(Lote & { origem: Origem }) | null>(null);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [troca, setTroca] = useState<string | null>(null);
  const criando = Boolean(progresso);

  // Uma URL por imagem enquanto a prévia estiver aberta.
  const urls = useMemo(() => {
    const m = new Map<Blob, string>();
    for (const p of lote?.pecas ?? [])
      for (const a of p.artes) if (!m.has(a.blob)) m.set(a.blob, URL.createObjectURL(a.blob));
    return m;
  }, [lote?.pecas]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  const ref = referencia ?? new Date();

  const receber = async (arquivos: File[]) => {
    setErro(null);
    setTroca(null);
    const docx = arquivos.find(ehDocx);
    const imagens = arquivos.filter(ehImagem);
    if (docx) {
      setLendo(true);
      try {
        const blocos = lerDocx(await lerArquivo(docx));
        const r = montarDoDocx(blocos, { referencia: ref });
        if (!r.pecas.length) {
          setErro(r.avisos[0] ?? 'Não achei peças no docx.');
          return;
        }
        // PNG soltos junto com o docx: já trocam pelas originais.
        if (imagens.length) {
          const t = trocarPorOriginais(r.pecas, imagens);
          r.pecas = t.pecas;
          setTroca(resumoDaTroca(t));
        }
        setLote({ ...r, origem: { tipo: 'docx', nome: docx.name } });
      } catch (e) {
        setErro(e instanceof Error ? e.message : 'Não consegui ler o docx.');
      } finally {
        setLendo(false);
      }
      return;
    }
    if (imagens.length) {
      const r = montarDeArquivos(imagens, { referencia: ref });
      if (!r.pecas.length) {
        setErro(r.avisos[0] ?? 'Nenhuma arte reconhecida.');
        return;
      }
      setLote({ ...r, origem: { tipo: 'artes', quantas: imagens.length } });
      return;
    }
    setErro('Solte o .docx do briefing ou imagens (PNG, JPG).');
  };

  const trocarOriginais = (arquivos: File[]) => {
    if (!lote) return;
    const t = trocarPorOriginais(lote.pecas, arquivos.filter(ehImagem));
    setLote({ ...lote, pecas: t.pecas });
    setTroca(resumoDaTroca(t));
  };

  if (!lote)
    return (
      <Soltar
        onArquivos={(a) => void receber(a)}
        testId="importar-lote"
        className="rounded-2xl border border-dashed bg-card p-4 md:p-5"
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <h3 className="text-base font-semibold">Várias peças de uma vez</h3>
            <p className="max-w-xl text-sm text-muted-foreground">
              Solte aqui o <strong>docx do briefing</strong>: cada “DD/MM – tema” vira uma peça, com
              data, legenda, hashtags e as imagens dele. Ou solte <strong>várias artes</strong>: a
              data sai do nome do arquivo e artes do mesmo dia viram carrossel. Você confere tudo
              antes de criar.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {lendo ? (
              <span className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Lendo o docx…
              </span>
            ) : (
              <>
                <Escolher
                  aceita=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  rotulo="Ler o docx do briefing"
                  testId="input-docx"
                  variante="default"
                  onArquivos={(a) => void receber(a)}
                >
                  <FileText className="mr-1 h-4 w-4" /> Ler o docx
                </Escolher>
                <Escolher
                  aceita="image/*"
                  multiplo
                  rotulo="Subir várias artes"
                  testId="input-lote-artes"
                  onArquivos={(a) => void receber(a)}
                >
                  <Images className="mr-1 h-4 w-4" /> Várias artes
                </Escolher>
              </>
            )}
          </div>
        </div>
        {erro && (
          <Alert variant="destructive" className="mt-3">
            <AlertDescription>{erro}</AlertDescription>
          </Alert>
        )}
      </Soltar>
    );

  const incluidas = lote.pecas.filter((p) => p.incluir);
  const artes = incluidas.reduce((n, p) => n + p.artes.length, 0);
  const mudar = (nova: PecaProposta) =>
    setLote({ ...lote, pecas: lote.pecas.map((p) => (p.chave === nova.chave ? nova : p)) });

  return (
    <section
      className="space-y-4 rounded-2xl border-2 border-primary/40 bg-card p-4 md:p-5"
      aria-label="Prévia das peças"
      data-testid="previa-lote"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-base font-semibold">
            Prévia ·{' '}
            {lote.origem.tipo === 'docx' ? lote.origem.nome : `${lote.origem.quantas} artes`}
          </h3>
          <p className="text-sm text-muted-foreground">
            {lote.pecas.length} peça(s) lida(s). Confira e ajuste o que precisar.{' '}
            <strong>Nada foi gravado ainda.</strong>{' '}
            {entraNoAr
              ? 'Ao criar, as peças entram na versão que o cliente já vê.'
              : 'Ao criar, as peças entram no rascunho; o cliente só vê depois de Publicar.'}
          </p>
        </div>
        <Badge variant="outline">
          {incluidas.length} de {lote.pecas.length} marcadas · {artes} arte(s)
        </Badge>
      </header>

      {lote.avisos.length > 0 && (
        <Alert>
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            <ul className="list-disc pl-4">
              {lote.avisos.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {lote.origem.tipo === 'docx' && (
        <Soltar
          onArquivos={trocarOriginais}
          testId="trocar-originais"
          className="flex flex-col gap-2 rounded-xl border border-dashed p-3 text-sm md:flex-row md:items-center md:justify-between"
        >
          <span className="text-muted-foreground">
            O Word comprime as imagens do docx. Tem os PNG da pasta? Solte aqui e cada um entra no
            lugar da imagem da peça com a mesma data (ou do mesmo Expresso).
            {troca && <span className="mt-1 block font-medium text-foreground">{troca}</span>}
          </span>
          <Escolher
            aceita="image/*"
            multiplo
            rotulo="Usar as artes originais da pasta"
            testId="input-originais"
            variante="outline"
            desabilitado={criando}
            onArquivos={trocarOriginais}
          >
            <Replace className="mr-1 h-4 w-4" /> Usar as originais
          </Escolher>
        </Soltar>
      )}

      <ol className="space-y-3">
        {lote.pecas.map((p, i) => (
          <PecaNaPrevia
            key={p.chave}
            peca={p}
            numero={i + 1}
            urls={urls}
            desabilitada={criando}
            onMudar={mudar}
          />
        ))}
      </ol>

      {erro && (
        <Alert variant="destructive">
          <AlertDescription>{erro}</AlertDescription>
        </Alert>
      )}

      <footer className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-end gap-2 border-t bg-card/95 px-4 pt-3 backdrop-blur md:-mx-5 md:px-5">
        {progresso && (
          <span className="mr-auto flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Criando peça {Math.min(progresso.feitas + 1, progresso.total)} de {progresso.total}…
          </span>
        )}
        <Button
          type="button"
          variant="ghost"
          disabled={criando}
          onClick={() => {
            setLote(null);
            setErro(null);
            setTroca(null);
          }}
        >
          Cancelar
        </Button>
        <Button
          type="button"
          disabled={criando || incluidas.length === 0}
          onClick={async () => {
            setErro(null);
            try {
              await onCriar(paraGravar(lote.pecas));
              setLote(null);
              setTroca(null);
            } catch (e) {
              if (e instanceof ErroDoLote && e.feitas)
                setLote({ ...lote, pecas: desmarcarFeitas(lote.pecas, e.feitas) });
              setErro(e instanceof Error ? e.message : 'Não consegui criar as peças.');
            }
          }}
        >
          {criando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
          Criar {incluidas.length} peça{incluidas.length === 1 ? '' : 's'}
        </Button>
      </footer>
    </section>
  );
};

const resumoDaTroca = (t: { trocadas: number; sobrando: string[]; ignorados: string[] }) =>
  [
    `${t.trocadas} peça(s) com a arte original.`,
    t.sobrando.length ? `Sem peça correspondente: ${t.sobrando.join(', ')}.` : '',
    t.ignorados.length ? `Ignorados (prévia, apoio): ${t.ignorados.join(', ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
