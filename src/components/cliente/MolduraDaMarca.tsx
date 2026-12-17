import type { ReactNode } from 'react';
import { estiloDoTema, resolverTema, type MarcaCliente } from '@/lib/temasCliente';

/**
 * A moldura das telas que o cliente vê (portal e pauta): topo "Mirador × logo
 * do cliente" e as variáveis de cor/fonte do tema dele. Sem marca, tema
 * padrão (mockup A).
 */

export const TopoDaMarca = ({
  marca,
  direita,
}: {
  marca: MarcaCliente | null | undefined;
  direita?: ReactNode;
}) => {
  const tema = resolverTema(marca);
  return (
    <header
      className="sticky top-0 z-20 border-b"
      style={{ backgroundColor: tema.topoFundo, color: tema.topoTinta }}
      data-testid="topo-marca"
      data-tema={tema.id}
    >
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 md:px-6">
        <span className="flex items-center gap-2 font-semibold">
          <span
            className="flex h-7 items-center rounded-md px-1.5"
            style={{ backgroundColor: tema.id === 'padrao' ? 'transparent' : '#FFFFFF' }}
          >
            <img src="/miracheck.svg" alt="Mirador" className="h-5 w-auto" />
          </span>
          {marca && (
            <>
              <span className="opacity-50" aria-hidden>
                ×
              </span>
              {marca.logo_url ? (
                <span className="flex h-8 items-center rounded-md bg-white px-2">
                  <img
                    src={marca.logo_url}
                    alt={marca.nome}
                    className="h-6 w-auto max-w-[140px] object-contain"
                  />
                </span>
              ) : (
                <span className="rounded-md border border-current px-2 py-0.5 text-sm">
                  {marca.nome}
                </span>
              )}
            </>
          )}
        </span>
        {direita && <div className="ml-auto text-sm">{direita}</div>}
      </div>
    </header>
  );
};

export const MolduraDaMarca = ({
  marca,
  direita,
  children,
}: {
  marca: MarcaCliente | null | undefined;
  direita?: ReactNode;
  children: ReactNode;
}) => {
  const tema = resolverTema(marca);
  return (
    <div
      className={`min-h-screen ${tema.semItalico ? 'sem-italico' : ''}`}
      style={estiloDoTema(tema)}
      data-tema={tema.id}
    >
      <TopoDaMarca marca={marca} direita={direita} />
      <div className="mx-auto max-w-7xl px-4 py-6 md:px-6 md:py-8">{children}</div>
    </div>
  );
};

/** Os três passos, curtos. Mockups A e B. */
export const ComoRevisar = () => (
  <ol className="grid gap-2 text-sm sm:grid-cols-3" aria-label="Como revisar">
    {[
      'Veja cada peça. Em carrossel, passe para ver todos os slides.',
      'Toque na arte para marcar um ponto e dizer o que mudar. Ou aprove a peça.',
      'Com todas decididas, toque em Entregar minha revisão. A equipe é avisada.',
    ].map((texto, i) => (
      <li key={i} className="flex items-start gap-2 rounded-xl border bg-card p-3">
        <span
          className="flex h-6 w-6 flex-none items-center justify-center rounded-full text-xs font-bold"
          style={{
            backgroundColor: 'var(--tema-secundaria)',
            color: 'var(--tema-secundaria-tinta)',
          }}
        >
          {i + 1}
        </span>
        <span>{texto}</span>
      </li>
    ))}
  </ol>
);

/** Aviso LGPD do rodapé. Textos de prazo a validar com o jurídico. */
export const AvisoDePrivacidade = ({ cliente }: { cliente?: string }) => (
  <details
    className="mt-10 border-t pt-4 text-xs text-muted-foreground"
    data-testid="aviso-privacidade"
  >
    <summary className="cursor-pointer font-semibold text-foreground">
      Aviso de privacidade (LGPD)
    </summary>
    <ul className="mt-2 list-disc space-y-1 pl-5">
      <li>
        <b>O que coletamos:</b> o nome que você informa, suas decisões e comentários, com data e
        hora.
      </li>
      <li>
        <b>Para quê:</b> registrar a aprovação do material entre {cliente ?? 'o cliente'} e a
        Mirador (execução de contrato).
      </li>
      <li>
        <b>Sigilo:</b> o material é confidencial. Não encaminhe este link. As imagens são exibidas
        por endereço temporário.
      </li>
      <li>
        <b>Seus direitos:</b> acesso, correção e exclusão pelo contato da Mirador que enviou o link.
      </li>
    </ul>
  </details>
);
