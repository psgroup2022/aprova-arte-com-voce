/**
 * Prepara a arte para revisão no navegador: lado maior até 1400 px, JPEG 90.
 *
 * Mesmo tratamento que o squad dá às artes (`paraRevisao`): o cliente vê a
 * peça nítida no celular e no desktop, e o arquivo cai de ~5 MB (PNG do bot)
 * para algumas centenas de KB. Nunca amplia: imagem menor sobe como está,
 * só convertida.
 */

export const LADO_MAXIMO = 1400;
export const QUALIDADE_JPEG = 0.9;

export const dimensoesAlvo = (largura: number, altura: number, max = LADO_MAXIMO) => {
  const maior = Math.max(largura, altura);
  if (maior <= max) return { largura, altura };
  const escala = max / maior;
  return { largura: Math.round(largura * escala), altura: Math.round(altura * escala) };
};

/** Nome final: mesmo nome, extensão .jpg. */
export const nomeEmJpeg = (nome: string) => `${nome.replace(/\.[^./]+$/, '') || 'arte'}.jpg`;

interface Bitmap {
  width: number;
  height: number;
  close?: () => void;
}

interface Deps {
  criarBitmap: (arquivo: Blob) => Promise<Bitmap>;
  criarCanvas: () => HTMLCanvasElement;
}

const depsDoNavegador = (): Deps => ({
  criarBitmap: (arquivo) => createImageBitmap(arquivo),
  criarCanvas: () => document.createElement('canvas'),
});

export const redimensionarImagem = async (
  arquivo: Blob,
  deps: Deps = depsDoNavegador(),
): Promise<Blob> => {
  const bitmap = await deps.criarBitmap(arquivo);
  const { largura, altura } = dimensoesAlvo(bitmap.width, bitmap.height);
  const canvas = deps.criarCanvas();
  canvas.width = largura;
  canvas.height = altura;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('O navegador não conseguiu preparar a imagem.');
  // PNG com transparência viraria fundo preto em JPEG.
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, largura, altura);
  ctx.drawImage(bitmap as unknown as CanvasImageSource, 0, 0, largura, altura);
  bitmap.close?.();
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Falha ao gerar o JPEG.'))),
      'image/jpeg',
      QUALIDADE_JPEG,
    ),
  );
};
