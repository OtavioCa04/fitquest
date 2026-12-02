# FitQuest

App funcional com React, Vite, Express e MySQL.

## Como Rodar

Pre-requisitos:

- Node.js 20+
- MySQL ligado em `localhost:3306`

Instale as dependencias:

```bash
npm install
```

Copie `.env.example` para `.env.local` e configure o banco:

```env
PORT=3000
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=sua_senha_mysql
DB_NAME=fitquest
```

Rode o app:

```bash
npm run dev
```

Acesse:

```text
http://localhost:3000
```

O servidor cria o banco `fitquest` e aplica as migrations de `src/migrations.ts` ao iniciar (ficam registradas na tabela `schema_migrations`). Para mudar o schema, crie uma migration nova no fim da lista; nunca edite uma ja publicada. O `database.sql` e so uma referencia do schema atual.

## Producao

```bash
npm install
npm run build
npm start
```

`npm start` roda `node server.js`, que liga `NODE_ENV=production`, carrega o `server.ts` via tsx e serve o front-end ja compilado de `dist/`. Em hospedagens como Render ou Railway, configure:

- **Build command:** `npm install && npm run build`
- **Start command:** `npm start`
- **Variaveis:** as do `.env.example`, com `TRUST_PROXY=1` (a hospedagem fica na frente do app como proxy), `APP_URL` com o endereco publico, `RESEND_API_KEY`/`MAIL_FROM` para os emails, `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`/`VAPID_SUBJECT` para os lembretes (gere com `npx web-push generate-vapid-keys`) e os dados do MySQL gerenciado.

### Hostinger (app Node.js em hospedagem compartilhada)

- Crie o banco MySQL no hPanel antes (o usuario do banco nao pode criar bancos; o app detecta isso e usa o banco existente).
- Em "Configurações e reimplantação", use a configuracao predefinida **Other** (o preset Express nao roda build), **Comando de construcao:** `npm run build`, **Diretorio de saida:** vazio, **Arquivo de entrada:** `server.js`, Node 20 ou 22.
- O LiteSpeed da Hostinger carrega o `server.js` com `require()`, por isso ele nao pode ter `await` no topo do arquivo. Erros de inicializacao aparecem em "Logs de execucao".
- Variaveis: `DB_HOST` (normalmente `localhost`), `DB_USER`, `DB_PASSWORD`, `DB_NAME` com os dados do hPanel, `TRUST_PROXY=1`, `APP_URL` com o dominio, e as demais acima.

O app precisa de HTTPS em producao para poder ser instalado e mandar notificacoes (em `localhost` funciona sem).

## Funcionalidades

- Cadastro exige aceite da Politica de Privacidade e senha com 8 caracteres, maiuscula, numero e caractere especial.
- Senhas ficam salvas com hash PBKDF2; tokens de sessao e de redefinicao ficam salvos so como hash SHA-256.
- Sessoes expiram em 30 dias. Login/cadastro tem rate limit de 10 tentativas por IP a cada 15 minutos.
- "Esqueci minha senha" envia um link por email, valido por 60 minutos e de uso unico.
- Cada treino gera XP: Leve 25, Moderado 50, Intenso 75. Treinos podem ser editados ou excluidos (o XP e ajustado).
- Treinos aceitam datas de ate 7 dias atras (nunca no futuro), com limite de 5 por dia.
- Missoes diarias: "Treino do dia" sempre, mais 2 sorteadas por data de um pool de 10 (madrugador, treino noturno, km, sessao longa, dose dupla, forca, cardio...). Pagam XP so no proprio dia.
- Desafios semanais: 2 sorteados por semana de um pool de 6 (dias ativos, km, treinos intensos, minutos, tipos diferentes), pagam 350 a 550 XP. A escolha e deterministica: todo mundo tem as mesmas missoes no mesmo dia.
- Missoes e desafios sao recalculados quando um treino muda: o XP e pago ao completar e retirado se deixar de valer.
- "Hoje", sequencia e missoes usam o fuso horario do navegador do usuario.
- Dias de treino contam datas unicas: varios treinos no mesmo dia contam como 1 dia.
- Perfil salva nome, telefone, bio e foto (reduzida para 256x256 no navegador).
- LGPD: o usuario pode baixar todos os seus dados e excluir a conta pelo Perfil.
- Protecao de sequencia: custa 300 XP do saldo (o level nao cai), maximo de 2 guardadas. Se o usuario perde dias e tem protecoes suficientes para cobrir o buraco, elas sao usadas automaticamente e a sequencia continua.
- Botao "Compartilhar" gera uma imagem no formato de story (1080x1920) com sequencia, level, XP e calendario; no celular abre a folha de compartilhar, no PC baixa o PNG.
- Titulos por level (Iniciante, Aprendiz... ate Imortal no level 20). Ao subir de level ou desbloquear conquista aparece uma comemoracao animada com confete (desligado para quem pede menos movimento no sistema).
- Ranking semanal de amigos (segunda a domingo, no fuso do usuario): soma o XP de treinos e missoes da semana. Amizade e mutua: pedido pelo @usuario que o outro precisa aceitar (maximo de 100 amigos). Cada um so ve o ranking dos proprios amigos.
- Home mostra um calendario das ultimas 16 semanas, com a intensidade de treinos por dia.
- PWA: o app pode ser instalado no celular e mostra uma tela propria quando esta sem internet.
- Lembrete de sequencia: com as chaves VAPID configuradas, quem ativar no Perfil recebe uma notificacao (as `REMINDER_HOUR`, padrao 20h no fuso do usuario) se tiver sequencia e ainda nao tiver treinado no dia. No maximo 1 por dia.

## API

| Metodo | Endpoint | Descricao |
| --- | --- | --- |
| GET | `/api/health` | Testa API e conexao com MySQL |
| POST | `/api/auth/register` | Cria conta |
| POST | `/api/auth/login` | Autentica conta |
| POST | `/api/auth/logout` | Encerra sessao |
| POST | `/api/auth/forgot-password` | Envia link de redefinicao de senha |
| POST | `/api/auth/reset-password` | Define nova senha a partir do link |
| GET | `/api/me` | Retorna perfil, treinos e conquistas |
| PATCH | `/api/me` | Atualiza perfil, bio e foto |
| DELETE | `/api/me` | Exclui a conta (pede a senha) |
| GET | `/api/me/export` | Exporta todos os dados do usuario (JSON) |
| POST | `/api/me/streak-freeze` | Compra uma protecao de sequencia com XP |
| GET | `/api/friends` | Lista amigos e pedidos pendentes |
| POST | `/api/friends/requests` | Envia pedido de amizade pelo @usuario |
| POST | `/api/friends/requests/:userId/accept` | Aceita um pedido recebido |
| DELETE | `/api/friends/:userId` | Recusa, cancela ou desfaz amizade |
| GET | `/api/friends/ranking` | Ranking da semana (voce + amigos) |
| GET | `/api/workouts` | Lista treinos do usuario logado |
| POST | `/api/workouts` | Cria treino |
| PUT | `/api/workouts/:id` | Edita treino |
| DELETE | `/api/workouts/:id` | Exclui treino |
| GET | `/api/push/config` | Chave publica VAPID e horario do lembrete |
| POST | `/api/push/subscribe` | Ativa lembretes neste aparelho |
| POST | `/api/push/unsubscribe` | Desativa lembretes neste aparelho |
| POST | `/api/push/test` | Envia uma notificacao de teste |

## Scripts

| Comando | Acao |
| --- | --- |
| `npm run dev` | Inicia Express + Vite |
| `npm run build` | Gera build de producao |
| `npm run lint` | Verifica TypeScript |
| `npm run test` | Roda testes unitarios |
