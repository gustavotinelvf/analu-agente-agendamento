import { describe, expect, test } from "bun:test";
import { MockLanguageModelV4 } from "ai/test";
import { criarAgenda } from "./agenda";
import { AVISO_DE_TRANSFERENCIA, criarAgente } from "./Agente";

const uso = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

const falar = (text: string) => ({
  content: [{ type: "text" as const, text }],
  finishReason: { unified: "stop" as const, raw: "stop" },
  usage: uso,
  warnings: [],
});

const chamar = (toolName: string, input: object) => ({
  content: [
    {
      type: "tool-call" as const,
      toolCallId: "1",
      toolName,
      input: JSON.stringify(input),
    },
  ],
  finishReason: { unified: "tool-calls" as const, raw: "tool-calls" },
  usage: uso,
  warnings: [],
});

function montar(
  ...passos: (ReturnType<typeof falar> | ReturnType<typeof chamar>)[]
) {
  const agora = () => "2027-02-26T12:00";
  const agenda = criarAgenda(agora);
  const modelo = new MockLanguageModelV4({
    doGenerate: async () => passos.shift()!,
  });
  return {
    agenda,
    agente: criarAgente({ modelo, agenda, pacienteId: "maria", agora }),
  };
}

const PEDIDO = { profissionalId: "ana", inicio: "2027-03-01T09:00" };

describe("garantias do agente", () => {
  test("não deixa o modelo afirmar que marcou sem ter marcado", async () => {
    const { agente } = montar(falar("Pronto, marquei sua consulta!"));
    expect(await agente.responder("marca pra mim")).toContain(
      "nenhuma consulta marcada",
    );
  });

  test("a confirmação vem do resultado da ferramenta", async () => {
    const { agente, agenda } = montar(
      chamar("marcar_consulta", PEDIDO),
      falar("Marquei às 15h!"),
    );
    const resposta = await agente.responder("segunda às 9 com a Ana");
    expect(resposta).toBe(
      "Consulta marcada: 01/03/2027 às 09:00 com Dra. Ana Fictícia.",
    );
    expect(agenda.listarDoPaciente("maria")).toHaveLength(1);
  });

  test("ferramenta recusada não vira confirmação", async () => {
    const { agente, agenda } = montar(
      chamar("marcar_consulta", PEDIDO),
      falar("Marquei!"),
    );
    agenda.marcar("joao", "ana", PEDIDO.inicio);
    expect(await agente.responder("segunda às 9")).toContain(
      "nenhuma consulta marcada",
    );
  });

  test("para de responder depois de transferir", async () => {
    const { agente } = montar(
      chamar("transferir_para_humano", { resumo: "Dúvida sobre remédio" }),
      falar("ok"),
    );
    expect(await agente.responder("posso tomar esse remédio?")).toBe(
      AVISO_DE_TRANSFERENCIA,
    );
    expect(await agente.responder("alô?")).toBeNull();
  });
});
