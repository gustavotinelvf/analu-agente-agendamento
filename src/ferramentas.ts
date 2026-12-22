import { tool } from "ai";
import { z } from "zod";
import { clinica, type Agenda, type Consulta, type Resultado } from "./agenda";

export type Sessao = {
  confirmacoes: string[];
  transferencia: { resumo: string } | null;
};

export function descrever({ profissionalId, inicio }: Consulta): string {
  const profissional = clinica.profissionais.find(
    ({ id }) => id === profissionalId,
  );
  const [data = "", hora] = inicio.split("T");
  return `${data.split("-").reverse().join("/")} às ${hora} com ${profissional?.nome}`;
}

export function criarFerramentas(
  agenda: Agenda,
  pacienteId: string,
  sessao: Sessao,
) {
  const profissionalId = z.enum(clinica.profissionais.map(({ id }) => id));
  const data = z.string().describe("Data no formato AAAA-MM-DD");
  const inicio = z.string().describe("Início no formato AAAA-MM-DDTHH:mm");

  const confirmar = (acao: string, resultado: Resultado<Consulta>) => {
    if (resultado.ok)
      sessao.confirmacoes.push(`${acao}: ${descrever(resultado.valor)}.`);
    return resultado;
  };

  return {
    listar_horarios: tool({
      description: "Lista os horários livres de um profissional num período",
      inputSchema: z.object({ profissionalId, de: data, ate: data }),
      execute: async ({ profissionalId, de, ate }) =>
        agenda.listarHorarios(profissionalId, de, ate),
    }),
    marcar_consulta: tool({
      description: "Marca uma consulta para o paciente desta conversa",
      inputSchema: z.object({ profissionalId, inicio }),
      execute: async ({ profissionalId, inicio }) =>
        confirmar(
          "Consulta marcada",
          agenda.marcar(pacienteId, profissionalId, inicio),
        ),
    }),
    listar_minhas_consultas: tool({
      description: "Lista as consultas futuras do paciente desta conversa",
      inputSchema: z.object({}),
      execute: async () => agenda.listarDoPaciente(pacienteId),
    }),
    remarcar_consulta: tool({
      description: "Move uma consulta do paciente para outro horário livre",
      inputSchema: z.object({ consultaId: z.string(), novoInicio: inicio }),
      execute: async ({ consultaId, novoInicio }) =>
        confirmar(
          "Consulta remarcada",
          agenda.remarcar(pacienteId, consultaId, novoInicio),
        ),
    }),
    cancelar_consulta: tool({
      description: "Cancela uma consulta do paciente",
      inputSchema: z.object({ consultaId: z.string() }),
      execute: async ({ consultaId }) =>
        confirmar(
          "Consulta cancelada",
          agenda.cancelar(pacienteId, consultaId),
        ),
    }),
    transferir_para_humano: tool({
      description: "Passa a conversa para a equipe da clínica",
      inputSchema: z.object({
        resumo: z.string().describe("Resumo do que o paciente precisa"),
      }),
      execute: async ({ resumo }) => {
        sessao.transferencia = { resumo };
        return { ok: true };
      },
    }),
  };
}
