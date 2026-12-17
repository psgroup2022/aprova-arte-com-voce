import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Pauta, CreatePautaData, UpdatePautaData } from '@/types/database';
import { useToast } from '@/hooks/use-toast';
import { caminhoDaArte } from '@/lib/caminhoDaArte';
import { BUCKET_ARTES } from '@/lib/montarPauta';

export const PAUTA_NAO_EXCLUIDA =
  'A pauta não foi excluída: só um admin pode excluir. Confira com que conta você entrou.';

/** URLs de todas as artes da pauta, em todas as versões. */
const urlsDasArtes = async (pautaId: string): Promise<string[]> => {
  const { data, error } = await supabase
    .from('pauta_versoes')
    .select('blocos_material(bloco_itens(bloco_arquivos(url)))')
    .eq('pauta_id', pautaId);
  if (error || !data) return [];
  type Linha = {
    blocos_material: { bloco_itens: { bloco_arquivos: { url: string }[] }[] }[];
  };
  return (data as unknown as Linha[]).flatMap((v) =>
    (v.blocos_material ?? []).flatMap((b) =>
      (b.bloco_itens ?? []).flatMap((i) => (i.bloco_arquivos ?? []).map((a) => a.url)),
    ),
  );
};

/**
 * Apaga do storage as artes da pauta excluída que nenhuma outra pauta usa.
 * Falha aqui não desfaz a exclusão: no pior caso sobra arquivo órfão no bucket
 * (que é privado), nunca uma pauta com arte faltando.
 */
const removerArtesSemUso = async (urls: string[]): Promise<void> => {
  const unicas = [...new Set(urls)];
  if (unicas.length === 0) return;

  const { data: aindaUsadas, error } = await supabase
    .from('bloco_arquivos')
    .select('url')
    .in('url', unicas);
  if (error) {
    console.warn('Não deu para conferir se as artes têm outro uso; ficam no storage:', error);
    return;
  }
  const emUso = new Set((aindaUsadas ?? []).map((a) => a.url));
  const caminhos = [
    ...new Set(
      unicas
        .filter((u) => !emUso.has(u))
        .map(caminhoDaArte)
        .filter((c): c is string => c !== null),
    ),
  ];
  if (caminhos.length === 0) return;

  const { error: erroStorage } = await supabase.storage.from(BUCKET_ARTES).remove(caminhos);
  if (erroStorage) {
    console.warn('Erro ao excluir arquivos do storage:', erroStorage);
  }
};

export const usePautas = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const fetchPautas = async (): Promise<Pauta[]> => {
    const { data, error } = await supabase
      .from('pautas')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(error.message);
    }

    return data || [];
  };

  const createPauta = async (pautaData: CreatePautaData): Promise<Pauta> => {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('Usuário não autenticado');
    }

    const { data, error } = await supabase
      .from('pautas')
      .insert({
        ...pautaData,
        criado_por: user.id,
      })
      .select()
      .single();

    if (error) {
      throw new Error(error.message);
    }

    return data;
  };

  const updatePauta = async ({
    id,
    ...updateData
  }: UpdatePautaData & { id: string }): Promise<Pauta> => {
    const { data, error } = await supabase
      .from('pautas')
      .update(updateData)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      throw new Error(error.message);
    }

    return data;
  };

  const deletePauta = async (id: string): Promise<void> => {
    // As artes saem do banco junto com a pauta (cascata), mas o arquivo no
    // storage não: guardamos as URLs antes, enquanto as linhas existem.
    const urls = await urlsDasArtes(id);

    // `.select()` devolve as linhas apagadas. Sem isso, quando a política de
    // acesso esconde a linha (só admin exclui pauta), o PostgREST responde 204
    // e a tela anunciava "excluída" sem ter excluído nada.
    const { data: apagadas, error } = await supabase
      .from('pautas')
      .delete()
      .eq('id', id)
      .select('id');

    if (error) {
      throw new Error(error.message);
    }
    if (!apagadas || apagadas.length === 0) {
      throw new Error(PAUTA_NAO_EXCLUIDA);
    }

    await removerArtesSemUso(urls);
  };

  const {
    data: pautas = [],
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['pautas'],
    queryFn: fetchPautas,
  });

  const createMutation = useMutation({
    mutationFn: createPauta,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pautas'] });
      toast({
        title: 'Sucesso',
        description: 'Pauta criada com sucesso!',
      });
    },
    onError: (error: Error) => {
      toast({
        title: 'Erro',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: updatePauta,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pautas'] });
      toast({
        title: 'Sucesso',
        description: 'Pauta atualizada com sucesso!',
      });
    },
    onError: (error: Error) => {
      toast({
        title: 'Erro',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deletePauta,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pautas'] });
      toast({
        title: 'Sucesso',
        description: 'Pauta excluída com sucesso!',
      });
    },
    onError: (error: Error) => {
      toast({
        title: 'Erro',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  return {
    pautas,
    isLoading,
    error,
    refetch,
    createPauta: createMutation.mutate,
    updatePauta: updateMutation.mutate,
    deletePauta: deleteMutation.mutate,
    isCreating: createMutation.isPending,
    isUpdating: updateMutation.isPending,
    isDeleting: deleteMutation.isPending,
  };
};

export const usePauta = (id: string) => {
  const fetchPauta = async (): Promise<Pauta | null> => {
    const { data, error } = await supabase.from('pautas').select('*').eq('id', id).single();

    if (error) {
      if (error.code === 'PGRST116') {
        return null;
      }
      throw new Error(error.message);
    }

    return data;
  };

  return useQuery({
    queryKey: ['pauta', id],
    queryFn: fetchPauta,
    enabled: !!id,
  });
};
