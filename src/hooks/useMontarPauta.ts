import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabaseUntyped } from '@/integrations/supabase/untyped';
import { nomeEmJpeg, redimensionarImagem } from '@/lib/redimensionarImagem';
import {
  adicionarArtes,
  adicionarPeca,
  atualizarPeca,
  carregarApontamentos,
  carregarPecas,
  modoDeEdicao,
  novaVersao,
  publicarVersao,
  removerArte,
  removerPeca,
  reordenarArtes,
  resolverApontamento,
  type Cliente,
  type DadosPeca,
  type Peca,
  type PautaMontagem,
  type Versao,
} from '@/lib/montarPauta';

/**
 * Estado e ações da tela "Montar pauta".
 *
 * Duas versões interessam: a ATIVA (o que o cliente vê e respondeu — vira a
 * aba Respostas) e a EM EDIÇÃO (o rascunho, ou a própria ativa enquanto
 * ninguém respondeu). As regras de qual é qual moram em `modoDeEdicao`.
 */

const COLUNAS_PAUTA =
  'id, titulo, cliente, cliente_id, descricao, data_prazo, status, origem_run_id, token_publico, token_expira_em, token_revogado_em, revisao_enviada_em, revisao_enviada_por';

export const chaveMontagem = (id: string) => ['montar-pauta', id];

const prepararArtes = (arquivos: File[]) =>
  Promise.all(
    arquivos.map(async (f) => ({ blob: await redimensionarImagem(f), nome: nomeEmJpeg(f.name) })),
  );

export const useMontarPauta = (pautaId: string, client: Cliente = supabaseUntyped) => {
  const queryClient = useQueryClient();
  const chave = chaveMontagem(pautaId);

  const consulta = useQuery({
    queryKey: chave,
    enabled: Boolean(pautaId),
    queryFn: async () => {
      const { data: pauta, error } = await client
        .from('pautas')
        .select(COLUNAS_PAUTA)
        .eq('id', pautaId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!pauta) return null;

      const { data: versoes, error: e2 } = await client
        .from('pauta_versoes')
        .select('id, numero_versao, ativa, created_at')
        .eq('pauta_id', pautaId)
        .order('numero_versao', { ascending: true });
      if (e2) throw new Error(e2.message);
      const lista = (versoes ?? []) as Versao[];

      const ativa = lista.find((v) => v.ativa) ?? null;
      const pecasAtivas = ativa ? await carregarPecas(client, ativa.id) : [];
      const apontamentos = await carregarApontamentos(
        client,
        pecasAtivas.map((p) => p.id),
      );
      const respondida =
        pecasAtivas.some((p) => p.decisao_status !== 'pendente') || apontamentos.length > 0;

      const modo = modoDeEdicao(pauta as PautaMontagem, lista, respondida);
      const pecasEmEdicao =
        modo.modo === 'editando' && modo.versao.id !== ativa?.id
          ? await carregarPecas(client, modo.versao.id)
          : pecasAtivas;

      return {
        pauta: pauta as PautaMontagem,
        versoes: lista,
        ativa,
        modo,
        pecasAtivas,
        pecasEmEdicao,
        apontamentos,
      };
    },
  });

  const recarregar = () => queryClient.invalidateQueries({ queryKey: chave });
  const dados = consulta.data;

  /** A versão onde as mudanças caem. Sem nenhuma, cria o rascunho. */
  const versaoParaEditar = async () => {
    if (!dados) throw new Error('A pauta ainda não carregou.');
    if (dados.modo.modo === 'editando') return dados.modo.versao.id;
    if (dados.modo.modo === 'somente_leitura') throw new Error(dados.modo.motivo);
    return novaVersao(client, pautaId);
  };

  const criarVersao = useMutation({
    mutationFn: () => novaVersao(client, pautaId),
    onSuccess: recarregar,
  });

  const publicar = useMutation({
    mutationFn: async () => {
      if (dados?.modo.modo !== 'editando') throw new Error('Nada para publicar.');
      await publicarVersao(client, dados.modo.versao.id);
    },
    onSuccess: recarregar,
  });

  const novaPeca = useMutation({
    mutationFn: async (args: { dados: DadosPeca; arquivos: File[] }) => {
      const versaoId = await versaoParaEditar();
      const atuais = dados?.modo.modo === 'editando' ? dados.pecasEmEdicao : [];
      const { blocoId, itemId } = await adicionarPeca(client, versaoId, atuais, args.dados);
      if (args.arquivos.length) {
        await adicionarArtes(
          client,
          pautaId,
          { id: blocoId, item_id: itemId, artes: [] },
          itemId,
          await prepararArtes(args.arquivos),
        );
      }
    },
    onSuccess: recarregar,
  });

  const salvarPeca = useMutation({
    mutationFn: (args: { peca: Peca; dados: DadosPeca }) =>
      atualizarPeca(client, args.peca, args.dados),
    onSuccess: recarregar,
  });

  const excluirPeca = useMutation({
    mutationFn: (peca: Peca) => removerPeca(client, peca.id),
    onSuccess: recarregar,
  });

  const enviarArtes = useMutation({
    mutationFn: async (args: { peca: Peca; arquivos: File[] }) => {
      if (!args.peca.item_id) throw new Error('Salve a peça antes de subir artes.');
      await adicionarArtes(
        client,
        pautaId,
        args.peca,
        args.peca.item_id,
        await prepararArtes(args.arquivos),
      );
    },
    onSuccess: recarregar,
  });

  const ordenarArtes = useMutation({
    mutationFn: (args: { peca: Peca; ids: string[] }) =>
      reordenarArtes(client, args.peca.id, args.ids),
    onSuccess: recarregar,
  });

  const excluirArte = useMutation({
    mutationFn: (args: { peca: Peca; arteId: string }) =>
      removerArte(client, args.peca.id, args.arteId),
    onSuccess: recarregar,
  });

  const resolver = useMutation({
    mutationFn: (args: { id: string; resolvido: boolean; resposta?: string }) =>
      resolverApontamento(client, args.id, args.resolvido, args.resposta),
    onSuccess: recarregar,
  });

  return {
    carregando: consulta.isLoading,
    erro: consulta.error,
    dados: dados ?? null,
    criarVersao,
    publicar,
    novaPeca,
    salvarPeca,
    excluirPeca,
    enviarArtes,
    ordenarArtes,
    excluirArte,
    resolver,
  };
};
