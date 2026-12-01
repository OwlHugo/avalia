# Avalia

Atendimento por WhatsApp com IA, funil de vendas e blog para clínica de cirurgia plástica. A IA conversa com o paciente, descobre o que ele quer e oferece horário para a avaliação. O código confere tudo o que ela escreve antes de enviar, para não ferir a publicidade médica.

**Demo:** https://avalia.noctratech.com.br. A página inicial tem um campo onde você escreve como se fosse a IA e vê a trava riscar o que não pode sair, enquanto digita. O painel fica em `/painel` (token `demo-avalia`, já vem preenchido); na tela "Simulador WhatsApp" dá para conversar como paciente.

![Página inicial: rascunho da IA com as frases proibidas riscadas](docs/prints/0-inicio.png)

![Rascunho barrado, simulador e funil](docs/avalia-demo.gif)

Vídeo em MP4: [docs/avalia-demo.mp4](docs/avalia-demo.mp4) (34 s).

![Funil](docs/prints/1-funil.png)

## O problema

Clínica de estética vive de anúncio no Instagram. O lead chega no WhatsApp às 23h, ninguém responde, e no dia seguinte ele já falou com outra clínica. Colocar uma IA para responder resolve a demora, mas cria outro risco: o modelo promete "resultado garantido", diz que a lipo "não tem risco" ou chuta o preço da cirurgia. A Resolução CFM nº 2.336/2023 proíbe esse tipo de coisa, e quem responde no conselho é o médico.

## O que o Avalia faz

- **Atendimento no WhatsApp (API oficial da Meta).** Webhook com assinatura conferida (HMAC), mensagem repetida pela Meta não vira resposta duplicada, várias mensagens seguidas do paciente recebem uma resposta só.
- **Qualificação.** A IA vai preenchendo procedimento, prazo e cidade durante a conversa. O lead ganha temperatura (quente, morno, frio) e a recepção sabe para quem ligar primeiro.
- **Trava da publicidade médica no código, não só no prompt.** Toda resposta passa por `verificarTexto` (promessa de resultado, superlativo, sensacionalismo, sorteio/brinde, indicação de procedimento) e por uma conferência de valores: o único preço que a IA pode dizer é o da avaliação. Resposta reprovada não sai; o paciente recebe uma mensagem de transição, a IA para de responder aquele lead e a equipe vê no painel o que foi barrado e por quê.
- **Triagem antes do modelo.** Febre, sangramento, ponto abrindo, dúvida de pós-operatório e pedido de "falar com uma pessoa" nem chegam na IA: vão direto para a equipe, e em caso de sintoma o paciente recebe o telefone da clínica e o 192.
- **Agenda de avaliações.** Horários saem do expediente do cirurgião, sem conflito e com antecedência mínima. Confirmação na véspera às 10h e lembrete 2h antes vão sozinhos.
- **Funil.** Novo → em atendimento → avaliação agendada → compareceu → orçamento enviado → fechado (ou perdido, com motivo). As regras de quem pode ir para onde ficam no domínio.
- **API de Conversões da Meta.** Lead, avaliação marcada e cirurgia fechada (com valor) vão para a Meta pelo servidor, com `event_id` fixo por lead e etapa para a Meta descartar o repetido. O anúncio aprende com quem fechou, não só com quem mandou mensagem.
- **Blog da clínica.** A IA escreve o rascunho a partir de uma pauta, alguém da equipe revisa e o post só publica com nome, CRM e RQE do médico responsável e com o texto limpo na mesma conferência da publicidade médica. A página pública sai em HTML pronto no servidor, para o Google ler.
- **Formulário do site.** Endpoint público com limite por IP e campo isca para robô; o mesmo telefone vindo do anúncio e do WhatsApp vira um lead só.

![Simulador: o rascunho barrado e o bastidor da decisão](docs/prints/2-simulador.png)

![Resposta barrada vista pela equipe](docs/prints/3-lead-barrado.png)

## Como está organizado

```
packages/dominio   regras puras: funil, agenda, atendimento, conformidade, conversões, blog, telefone
apps/api           Hono + Drizzle + Postgres (PGlite), fila no banco, adaptadores de WhatsApp, LLM e Meta
apps/web           painel em React + Vite (funil, conversa, agenda, blog, simulador)
evals              casos de avaliação da IA (com e sem modelo)
scripts            checagem de arquitetura (fronteiras e ciclos)
```

Decisões que valem a leitura:

- **O domínio não importa nada.** Nem pacote externo, nem I/O. `scripts/arquitetura.ts` quebra o CI se alguém importar. É por isso que o painel roda a mesma `verificarTexto` no navegador, enquanto a pessoa escreve o post.
- **A saída do LLM é entrada não confiável.** Passa por zod na borda e depois pela `decidir` do domínio. Nada chega no paciente sem passar pelas duas.
- **Fila no próprio Postgres (outbox).** A tarefa (responder, enviar, lembrar, mandar conversão) nasce na mesma transação do fato que a gerou, com chave única para ser idempotente. Falha volta com espera de 1, 2, 4 e 8 minutos; depois de 5 tentativas fica marcada para alguém olhar.
- **Um relógio só.** Tudo que grava hora recebe `agora` de quem chamou, então os testes viajam no tempo (marcar avaliação, pular para 2h antes, conferir o lembrete).
- **PGlite nos testes, Postgres em produção.** PGlite é o Postgres 17 em WASM: mesmo SQL e mesmas migrations, sem container para rodar teste. Na demo pública tentei usar ele também e o container morreu por memória (474 MB só de banco); lá roda Postgres 17 num container de 256 MB.

## Rodar

Node 24 e pnpm 10.

```bash
pnpm install
pnpm demo                         # API em :8787 com clínica de exemplo e IA falsa (sem chave)
pnpm --filter @avalia/web dev     # painel em :5178
```

Com modelo de verdade (qualquer API compatível com OpenAI, inclusive Ollama local):

```bash
LLM_URL=http://localhost:11434/v1 LLM_MODELO=qwen3:8b pnpm demo
LLM_URL=... LLM_MODELO=... pnpm eval   # conversas reais contra os casos de avaliação
```

Variáveis de produção em `apps/api/src/config.ts` (token e segredo do WhatsApp, pixel e token da API de Conversões).

## Qualidade

`pnpm check` roda lint (Biome), tipos (TypeScript estrito, sem `any`), arquitetura, código morto (knip), 101 testes com cobertura (99% de linhas no domínio, mínimo de 90% exigido), avaliação da trava sem IA (19 casos) e build. O mesmo roda no CI.

Os testes da API sobem o app inteiro com banco em memória e passam pelo webhook assinado, pela fila e pelos adaptadores falsos: conversa qualificando o lead, resposta barrada, preço inventado, urgência sem chamar o modelo, agendamento com conflito, lembrete 2h antes, Purchase com valor, fila desistindo depois de 5 falhas, blog só publicando assinado.

## O que ainda não faz

- Fora da janela de 24h a Meta só aceita mensagem de modelo aprovado. Hoje confirmação e lembrete vão como texto livre; em produção precisam virar templates.
- A fila roda em uma instância. Com várias, trocar a leitura por `SELECT ... FOR UPDATE SKIP LOCKED`.
- O conflito de horário é checado na transação. Com várias recepcionistas agendando ao mesmo tempo, um índice de exclusão por intervalo (`tstzrange`) fecha a corrida de vez.
- A checagem de publicidade médica é por padrões e conservadora de propósito: falso positivo vai para a equipe, o que é barato. Não substitui a revisão de quem responde pela clínica.

Feito por [Hugo Adriano de Oliveira](https://hugo.noctratech.com.br).
