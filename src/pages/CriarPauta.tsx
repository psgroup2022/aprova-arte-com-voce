import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Layout } from '@/components/Layout';
import { CriarPautaForm } from '@/components/montar/CriarPautaForm';
import { useClientes } from '@/hooks/useClientes';
import { supabaseUntyped } from '@/integrations/supabase/untyped';
import { criarPauta, type NovaPauta } from '@/lib/montarPauta';

/** /criar-pauta — o botão "Nova pauta" do Dashboard já apontava para cá. */
export const CriarPauta = () => {
  const navigate = useNavigate();
  const { clientes } = useClientes();
  const criar = useMutation({
    mutationFn: (dados: NovaPauta) => criarPauta(supabaseUntyped, dados),
    onSuccess: ({ id }) => navigate(`/montar/${id}`),
  });

  return (
    <Layout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold">Nova pauta</h1>
          <p className="mt-1 text-muted-foreground">
            Crie a pauta e depois adicione as peças com as artes e as legendas.
          </p>
        </div>
        <CriarPautaForm
          clientes={clientes}
          enviando={criar.isPending}
          erro={criar.error?.message ?? null}
          onCriar={(dados) => criar.mutate(dados)}
        />
      </div>
    </Layout>
  );
};

export default CriarPauta;
