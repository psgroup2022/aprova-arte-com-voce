# Publicar uma pauta pela linha de comando (bots)

Os bots criativos (BRB, VWPP, FUSESC, FSF) geram os cards PNG e as legendas na
pasta do job. Quando a pauta fica pronta, um comando sobe tudo para o
AprovaArte e imprime o link do cliente. Depois, outro comando lê as respostas.

O bot entra como **um membro da equipe** (e-mail e senha), sob as mesmas regras
de acesso de uma pessoa no painel. **Nunca com a service_role.**

> **Pelo painel, sem linha de comando:** em `/montar/:id`, o cartão "Várias
> peças de uma vez" lê o mesmo `.docx` no navegador (texto e imagens
> embutidas), com as mesmas regras deste script, e mostra a prévia de todas as
> peças antes de criar. Também aceita várias artes soltas (a data sai do nome)
> e, depois do docx, os PNG da pasta no lugar das imagens comprimidas pelo Word.
> Código: `src/lib/lerDocx.ts` e `src/lib/lotePauta.ts`.

## 0. Sem manifesto: direto da pasta do job (recomendado)

Se a pasta de entrega não tem `aprovaarte.json`, o script lê o `.docx` de
briefing com o `textutil` do macOS e monta o manifesto sozinho:

```bash
npm run publicar:pauta -- ".../@CRIAÇÃO MIRADOR/2027/BRB/7767 - Redes sociais janeiro/04 Enviar" --dry-run
```

- **Peças:** cada linha `DD/MM – tema` do docx (também `DD/MM (seg.) – tema`)
  é uma peça; o texto depois de `Legenda:` é a legenda, e as linhas com `#`
  são as hashtags.
- **Artes:** casadas pela data no nome do arquivo: `7767-15-01-feed.png`,
  `7767-28-01-story.png`, `card-03_08-01_tema.png`. Feed e story do mesmo dia
  viram duas peças (estático e story); vários feeds do mesmo dia
  (`…-feed-1`, `…-feed-2`) viram carrossel.
- **Expresso:** `Expresso nº 70` casa com `…-Expresso-70-…png` e vira peça
  de e-mail; sem `Legenda:`, usa a observação da peça (com aviso). Como os
  Expresso são feitos à mão, **sem a arte na pasta ele fica de fora com aviso**,
  sem travar a publicação.
- **Story:** vai **sem legenda**, a não ser que a entrada do docx tenha um
  bloco próprio:

  ```
  28/01 – Proteção de dados
  Legenda:
  Texto do feed…
  #Hashtags
  Story:
  Texto curto do story.
  ```

- **Ignorados:** prévia (`Previa`), `.zip` e o próprio docx.
- **Cliente, ano e título:** vêm do caminho (`…/2027/BRB/7767 - Redes sociais
janeiro/…`). Fora dessa estrutura, use `--cliente brb --ano 2027
--titulo "…"`. Também aceita `--prazo AAAA-MM-DD`, `--validade-dias 30` e
  `--docx arquivo.docx` (quando houver mais de um).
- **Para com erro** se alguma peça (fora story e Expresso) ficar sem arte, se faltar legenda a quem não é story, se sobrar
  arte sem peça no docx ou se duas peças do mesmo dia disputarem a mesma arte.
  Avisa (sem parar) quando a legenda tem `XX` a preencher.
- **O `--dry-run` não grava nada na pasta** (`--salvar` grava o
  `aprovaarte.json` para conferência). Ao publicar de verdade, o manifesto é
  gravado na pasta com o `pauta_id`: rodar de novo depois dos ajustes vira a
  versão seguinte da mesma pauta, com o mesmo link.

## 1. Manifesto escrito à mão (opcional)

Arquivo `aprovaarte.json` dentro da pasta de entrega, por exemplo
`…/@CRIAÇÃO MIRADOR/2027/BRB/7767 - Redes sociais janeiro/04 Enviar/V2/aprovaarte.json`:

```json
{
  "cliente": "brb",
  "titulo": "Redes sociais · janeiro 2027",
  "descricao": "Aprove cada peça ou peça ajuste. Toque na arte para apontar um ponto.",
  "prazo": "2027-01-08",
  "validade_dias": 30,
  "pecas": [
    {
      "id": "P01",
      "tipo": "carrossel",
      "data": "2027-01-05",
      "arquivos": ["P01_1.png", "P01_2.png", "P01_3.png"],
      "legenda_arquivo": "P01_legenda.txt",
      "hashtags": "#PrevidenciaBRB #Planejamento"
    },
    {
      "id": "P02",
      "tipo": "estatico",
      "data": "2027-01-07",
      "arquivos": ["P02.png"],
      "legenda": "Seu futuro começa com uma decisão simples hoje."
    }
  ]
}
```

| Campo                                  | Obrigatório | O que é                                                                                    |
| -------------------------------------- | ----------- | ------------------------------------------------------------------------------------------ |
| `cliente`                              | sim         | Endereço (`brb`) ou nome do cliente no cadastro (`/clientes` do painel)                    |
| `titulo`                               | sim         | Título da pauta                                                                            |
| `prazo`                                | não         | Responder até (AAAA-MM-DD)                                                                 |
| `validade_dias`                        | não         | Validade do link. Omitido = sem prazo                                                      |
| `descricao`                            | não         | Recado que aparece no topo da tela do cliente                                              |
| `pecas[].id`                           | não         | `P01`, `P02`… (padrão: pela ordem). É o que liga as versões                                |
| `pecas[].tipo`                         | não         | `estatico` (padrão), `carrossel`, `story`, `reels`, `linkedin_artigo`, `email`, `whatsapp` |
| `pecas[].data`                         | não         | Data de publicação                                                                         |
| `pecas[].arquivos`                     | não         | Imagens na ordem dos slides (png, jpg, webp, heic, tif)                                    |
| `pecas[].legenda` ou `legenda_arquivo` | não         | Texto da legenda, direto ou num `.txt` da pasta                                            |
| `pecas[].hashtags`                     | não         | Hashtags                                                                                   |

O `.docx` de briefing não é lido: exporte a legenda de cada peça para `.txt`
(ou ponha no campo `legenda`).

As imagens viram JPEG 90 com lado maior de até 1400 px, pelo `sips` do macOS,
igual ao painel. Imagem menor não é ampliada.

## 2. Publicar

```bash
cd /Users/jeancarlo/www/mirador-tech/aprovacao-so
export APROVAARTE_EMAIL=bot-aprovaarte@mirador360.com.br   # a conta de serviço

# confere manifesto e arquivos, sem entrar no banco
npm run publicar:pauta -- "/caminho/da/pasta/V2" --dry-run

# publica e imprime o link do cliente
npm run publicar:pauta -- "/caminho/da/pasta/V2"
#   ✔ Publicada a V1.
#   Link do cliente: https://aprova.morpheu.io/aprovacao/<token>
#   Painel:          https://aprova.morpheu.io/montar/<pauta_id>

# saída em JSON, para o bot guardar o pauta_id
npm run publicar:pauta -- "/caminho/da/pasta/V2" --json
```

**Versão nova** (o cliente pediu ajustes e o bot refez): mesma pasta, ou a
pasta da V3, com `--pauta <pauta_id>` (ou `"pauta_id"` no manifesto):

```bash
npm run publicar:pauta -- "/caminho/da/pasta/V3" --pauta <pauta_id>
```

O link do cliente é o mesmo. Peça que não mudou (mesmo `id`, mesmo texto, mesmos
bytes de arte) leva a decisão do cliente junto; peça que mudou volta para
"aguardando". A versão é montada escondida e só aparece para o cliente no fim:
se algo falhar no meio, ele continua vendo a anterior.

## 3. Ler as respostas

```bash
npm run respostas:pauta -- <pauta_id>          # texto
npm run respostas:pauta -- <pauta_id> --json   # para o bot
```

```
Redes sociais · janeiro 2027 — Previdência BRB — V1 — revisão entregue por Ana em 2027-01-06T11:00:00Z

P01 (carrossel): PEDIU AJUSTE — Ana
  Motivo: Trocar a foto do slide 2
  1. (slide 2, x 40%, y 60%) Logo maior — Ana

P02 (estatico): APROVADA — Ana
```

## 4. Conta de serviço: o que o Jean faz uma vez

O signup está fechado, então só o admin cria contas. A senha fica **só** no
Keychain do Mac. Ninguém a escreve em arquivo, e o assistente não a vê.

1. **Guardar uma senha forte no Keychain** (no Terminal do Mac que roda os bots).
   O comando pede a senha duas vezes, sem mostrar o que você digita:

   ```bash
   security add-generic-password -s aprovaarte-bot -a bot-aprovaarte@mirador360.com.br -w
   ```

2. **Criar o usuário no Supabase:** painel do projeto → Authentication → Users →
   _Add user_ → _Create new user_. E-mail `bot-aprovaarte@mirador360.com.br`.
   Para colar a mesma senha:

   ```bash
   security find-generic-password -s aprovaarte-bot -a bot-aprovaarte@mirador360.com.br -w | pbcopy
   ```

   Cole no campo de senha, marque **Auto Confirm User** e depois limpe a área
   de transferência: `pbcopy < /dev/null`.

3. **Dar o papel de membro** (SQL editor do Supabase):

   ```sql
   insert into public.profiles (auth_user_id, email, nome, papel, senha_provisoria)
   select id, email, 'Bot de publicação', 'membro', false
   from auth.users where email = 'bot-aprovaarte@mirador360.com.br';
   ```

   `papel = 'membro'`, nunca `admin`: o bot não precisa apagar nada nem
   mexer em gente.

4. **Dizer ao bot quem ele é:** `export APROVAARTE_EMAIL=bot-aprovaarte@mirador360.com.br`
   no ambiente onde ele roda (ex.: `~/.zshrc`).

Fora do macOS (ex.: um servidor), não há Keychain: passe a senha em
`APROVAARTE_SENHA`, vinda de um gerenciador de segredos, nunca de arquivo
versionado.

Para trocar a senha: Authentication → Users → o bot → _Reset password_ (ou
_Update user_), e no Mac `security delete-generic-password -s aprovaarte-bot -a <email>`
seguido do passo 1.

**Observação:** o login do squad usa o mesmo cadastro (`profiles`). O bot
aparece como uma pessoa da equipe lá também. Se isso incomodar, dá para
filtrar pelo nome ou separar depois.

## Variáveis

| Variável                                | Para quê                               | Padrão                       |
| --------------------------------------- | -------------------------------------- | ---------------------------- |
| `APROVAARTE_EMAIL`                      | E-mail da conta de serviço             | — (obrigatória)              |
| `APROVAARTE_SENHA`                      | Senha, quando não há Keychain          | lê do Keychain               |
| `APROVAARTE_KEYCHAIN_SERVICO`           | Nome do item no Keychain               | `aprovaarte-bot`             |
| `APROVAARTE_URL`                        | Endereço do portal, para montar o link | `https://aprova.morpheu.io`  |
| `APROVAARTE_SUPABASE_URL` / `_ANON_KEY` | Banco (só a chave **anon**)            | do `.env.production` do repo |
