# Passos pendentes de produção (aplicar à mão, nesta ordem)

Nada aqui é aplicado por `supabase db push`. O projeto de produção é
`qinlhrfemcfnufqonhxn` (o `project_id` em `config.toml` é só o nome da pilha local).

| #   | O quê                                                              | Como                                                                                                        | Quebra algo?                                                                    |
| --- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 1   | Migration `20261217120000_link_com_validade_e_artes_assinadas.sql` | `supabase db push` (com o projeto linkado) ou colar no SQL editor                                           | Não. Aditiva: links atuais seguem sem prazo, bucket segue público, squad igual. |
| 2   | Edge Function `artes-assinadas`                                    | `supabase functions deploy artes-assinadas --project-ref qinlhrfemcfnufqonhxn`                              | Não. Ninguém chama até o passo 3.                                               |
| 3   | Front (este PR) na Vercel                                          | merge na `main` → deploy da Vercel                                                                          | Não. Se a função falhar, a tela usa a URL pública de antes.                     |
| 4   | Conferir                                                           | Abrir um link de cliente; no DevTools, as imagens devem vir de `/storage/v1/object/sign/pauta-arquivos/...` | —                                                                               |
| 5   | Fechar o bucket                                                    | Rodar `fechar_bucket_pauta_arquivos.sql` no SQL editor                                                      | Só se 2–4 não estiverem ok. Desfaz com `public = true`.                         |

Ordem importa: fechar o bucket (5) antes do 2/3 tira as artes da tela do
cliente e do painel.
