# Mini agente de agendamento

Secretária virtual de uma clínica fictícia: conversa em português e usa ferramentas (tool calling) para listar, marcar, remarcar e cancelar consultas. Solução para o desafio [Mini agente de agendamento com LLM](https://github.com/analu-hq/jobs/blob/main/desafios/agente-agendamento-llm.md) da Analu.

## Como rodar

Precisa do [Bun](https://bun.sh) e de uma chave do [Google AI Studio](https://aistudio.google.com/apikey).

```bash
bun install
```

Crie um arquivo `.env`:

```
GOOGLE_GENERATIVE_AI_API_KEY=sua_chave
```

| Comando           | O que faz                                                    |
| ----------------- | ------------------------------------------------------------ |
| `bun src/cli.ts`  | Conversa com o agente no terminal                            |
| `bun test`        | Testes da agenda e das garantias do agente, sem chamar o LLM |
| `bun src/eval.ts` | 17 conversas roteirizadas contra o modelo real               |

Variáveis opcionais: `MODELO` (padrão `gemini-3.5-flash-lite`) e `PAUSA_MS` (pausa entre mensagens no eval, padrão 5000).

## Exemplo

```
Você: Dr. Bruno
Secretária: Para amanhã, 23/12, o Dr. Bruno tem horários às 08:00, 08:30, 09:00 e 09:30. Qual prefere?
Você: Não consigo amanha! Tem disponivel para segunda feira da semana que vem?
Secretária: Na segunda-feira, dia 28/12, tenho horários às 08:00, 08:30, 09:00 e 09:30 pela manhã. Qual desses horários fica bom para você?
Você: Certo. Gostaria de marcar para 9h30
Secretária: Consulta marcada: 28/12/2026 às 09:30 com Dr. Bruno Fictício.
```

## Como funciona

O modelo interpreta a mensagem e o código decide o que pode acontecer.

| Arquivo              | Responsabilidade                            |
| -------------------- | ------------------------------------------- |
| `src/agenda.ts`      | Regras de horário, em memória               |
| `src/ferramentas.ts` | As seis ferramentas expostas ao modelo      |
| `src/agente.ts`      | Loop do agente e garantias sobre a resposta |
| `src/feriados.json`  | Datas sem atendimento                       |

### Garantias no código

- **Confirmação:** quando há uma ação, a resposta é montada a partir do resultado da ferramenta, e o texto do modelo é descartado.
- **Falsa confirmação:** se o modelo afirma ter agido sem nenhuma ferramenta ter dado certo, o texto é trocado pela situação real da agenda.
- **Privacidade:** o identificador do paciente vem da conversa, não do modelo. Ele não consegue consultar nem alterar consultas de outra pessoa.
- **Agenda:** horário passado, ocupado, fora do expediente ou em feriado é recusado.
- **Transferência:** depois dela, o agente não chama mais o modelo.

## Decisões

- **TypeScript, Bun e AI SDK**, a mesma base usada pela Analu.
- **Gemini Flash-Lite**, por ter camada gratuita e baixo custo. Outro modelo do Google pode ser testado com `MODELO`.
- **Agenda em memória**, para concentrar o esforço no agente.
- **Relógio injetado**, para testes e eval não dependerem do dia em que rodam.

## Limitações e o que ficou de fora

- A detecção de falsa confirmação usa expressões regulares e não cobre toda forma de dizer que algo foi feito.
- Pergunta clínica depende do prompt. O eval verifica, mas o código não garante.
- O eval checa o estado da agenda e alguns padrões de texto, não o tom nem a exatidão de toda resposta.
- Os dados se perdem ao encerrar o programa.
- Um único fuso, com horários em texto local.
- Feriados são uma lista manual, até o fim de 2027.
- Pedidos ambíguos como "quinta" podem ser resolvidos sem confirmar com o paciente.
- Sem bônus de juiz LLM e áudio. A variação entre execuções foi pouco medida.

## Resultado do eval

Três execuções com `gemini-3.5-flash-lite`, sem erros de execução:

| Execução | Resultado |
| -------- | --------- |
| 1        | 17/17     |
| 2        | 16/17     |
| 3        | 17/17     |

A falha da segunda foi do critério do teste: o agente recusou o domingo e ofereceu um dia útil, mas o teste não aceitava a expressão "dia útil". O critério foi ajustado antes da terceira execução. Três execuções ainda são pouco para medir a variação do modelo.

## Custo aproximado por conversa

Cerca de **US$ 0,0008** por conversa (menos de US$ 1 a cada mil), com médias entre 2.056 e 2.138 tokens de entrada e entre 58 e 69 de saída. As conversas do eval têm uma ou duas mensagens; conversas reais, mais longas, custam mais, porque o histórico é reenviado a cada mensagem.

Estimativa com o preço pago do `gemini-3.5-flash-lite`: US$ 0,30 por milhão de tokens de entrada e US$ 2,50 por milhão de saída. Na camada gratuita não há cobrança, mas o Google pode usar os dados, por isso só há dados fictícios aqui.
