# Passos pendentes de produção (aplicar à mão, nesta ordem)

Nada aqui é aplicado por este repositório sozinho. O projeto de produção é
`qinlhrfemcfnufqonhxn` (o `project_id` em `config.toml` é só o nome da pilha local).

Antes de aplicar, rode os testes das migrations num Postgres local:
`npm run test:migrations` (só precisa do `postgres` instalado; não toca em banco remoto).

| #   | O quê                                                              | Como                                                                                                                   | Quebra algo?                                                                                                                             |
| --- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Migration `20261217120000_link_com_validade_e_artes_assinadas.sql` | `supabase db push` ou SQL editor                                                                                       | Não. Aditiva.                                                                                                                            |
| 2   | Migration `20261218120000_portal_independente.sql`                 | idem, depois da 1                                                                                                      | Não. Aditiva: marca/portal/versões. A pauta do squad fica só leitura **para quem está logado** (o squad usa service_role e segue igual). |
| 3   | Edge Function `artes-assinadas`                                    | `supabase functions deploy artes-assinadas --project-ref qinlhrfemcfnufqonhxn`                                         | Não.                                                                                                                                     |
| 4   | Front (merge do PR) na Vercel                                      | merge na `main` → deploy                                                                                               | Não. Sem a função, cai na URL pública de antes.                                                                                          |
| 5   | Conferir                                                           | Abrir um link de cliente; as imagens devem vir de `/storage/v1/object/sign/...`                                        | —                                                                                                                                        |
| 6   | Fechar o bucket das artes                                          | `fechar_bucket_pauta_arquivos.sql` no SQL editor                                                                       | Só se 3–5 não estiverem ok. Desfaz com `public = true`.                                                                                  |
| 7   | Conta de serviço dos bots                                          | ver `docs/publicar-pauta.md`, seção 4                                                                                  | Não.                                                                                                                                     |
| 8   | Clientes no painel                                                 | `/clientes`: endereço (brb, vwpp, fusesc, fsf), tema (BRB = mockup B, demais = padrão), logo, e "Gerar link do portal" | Não.                                                                                                                                     |
| 9   | (Opcional) Aviso à equipe quando o cliente entrega                 | `aviso_revisao.sql`, passos no topo do arquivo                                                                         | Não. Se o destino falhar, a entrega do cliente não falha.                                                                                |

Ordem importa: fechar o bucket (6) antes do 3/4 tira as artes da tela do
cliente e do painel.
