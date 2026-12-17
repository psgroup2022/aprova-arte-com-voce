/** Caminho no bucket a partir da URL que o squad grava. Mesma regra de
 *  `public.caminho_da_arte` no banco. */
export const caminhoDaArte = (url: string): string | null => {
  const m = url.match(
    /\/storage\/v1\/object\/(?:public|sign|authenticated)\/pauta-arquivos\/([^?#]+)/,
  );
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
};
