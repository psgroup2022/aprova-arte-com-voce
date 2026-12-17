import { useParams } from 'react-router-dom';
import { Layout } from '@/components/Layout';
import { Skeleton } from '@/components/ui/skeleton';
import { LinkDoCliente } from '@/components/pauta/LinkDoCliente';
import { MontarPautaView } from '@/components/montar/MontarPautaView';
import { useMontarPauta } from '@/hooks/useMontarPauta';
import { situacaoDoLink } from '@/lib/linkDoCliente';

/** /montar/:id — liga a tela de montagem ao banco. */
export const MontarPauta = () => {
  const { id = '' } = useParams();
  const m = useMontarPauta(id);

  if (m.carregando)
    return (
      <Layout>
        <div className="space-y-4">
          <Skeleton className="h-10 w-1/2" />
          <Skeleton className="h-72 w-full" />
        </div>
      </Layout>
    );

  if (m.erro || !m.dados)
    return (
      <Layout>
        <p className="py-24 text-center text-muted-foreground">
          {m.erro ? 'Não consegui carregar a pauta.' : 'Pauta não encontrada.'}
        </p>
      </Layout>
    );

  const d = m.dados;
  const mutacoes = [
    m.criarVersao,
    m.publicar,
    m.novaPeca,
    m.salvarPeca,
    m.excluirPeca,
    m.enviarArtes,
    m.ordenarArtes,
    m.excluirArte,
    m.resolver,
  ];
  const erro = mutacoes.find((x) => x.error)?.error?.message ?? null;
  const link =
    d.pauta.token_publico && situacaoDoLink(d.pauta) === 'ativo'
      ? `${window.location.origin}/aprovacao/${d.pauta.token_publico}`
      : null;

  return (
    <Layout>
      <MontarPautaView
        pauta={d.pauta}
        versoes={d.versoes}
        ativa={d.ativa}
        modo={d.modo}
        pecasEmEdicao={d.pecasEmEdicao}
        pecasAtivas={d.pecasAtivas}
        apontamentos={d.apontamentos}
        cartaoDoLink={<LinkDoCliente pauta={d.pauta} naoPublicada={!d.ativa} />}
        linkDoCliente={link}
        erro={erro}
        ocupado={{
          publicando: m.publicar.isPending,
          criandoVersao: m.criarVersao.isPending,
          novaPeca: m.novaPeca.isPending,
          pecaId: m.salvarPeca.isPending ? m.salvarPeca.variables?.peca.id : null,
          artesPecaId: m.enviarArtes.isPending ? m.enviarArtes.variables?.peca.id : null,
          apontamentoId: m.resolver.isPending ? m.resolver.variables?.id : null,
        }}
        onNovaVersao={() => m.criarVersao.mutate()}
        onPublicar={() => {
          if (window.confirm('Publicar esta versão? O cliente passa a ver estas peças no link.'))
            m.publicar.mutate();
        }}
        onNovaPeca={(dados, arquivos) => m.novaPeca.mutate({ dados, arquivos })}
        onCriarLote={async (pecas) => {
          await m.criarLote.mutateAsync(pecas);
        }}
        progressoLote={m.progressoLote}
        onSalvarPeca={(peca, dados) => m.salvarPeca.mutate({ peca, dados })}
        onRemoverPeca={(peca) => m.excluirPeca.mutate(peca)}
        onEnviarArtes={(peca, arquivos) => m.enviarArtes.mutate({ peca, arquivos })}
        onOrdenarArtes={(peca, ids) => m.ordenarArtes.mutate({ peca, ids })}
        onRemoverArte={(peca, arteId) => m.excluirArte.mutate({ peca, arteId })}
        onResolver={(rid, resolvido, resposta) =>
          m.resolver.mutate({ id: rid, resolvido, resposta })
        }
      />
    </Layout>
  );
};

export default MontarPauta;
