import {
  generateText,
  isStepCount,
  type LanguageModel,
  type ModelMessage,
} from "ai";
import { clinica, type Agenda } from "./agenda";
import { criarFerramentas, descrever, type Sessao } from "./ferramentas";

export const AVISO_DE_TRANSFERENCIA =
  "Vou passar você para a equipe da clínica, que continua o atendimento por aqui.";

const AFIRMA_ACAO =
  /\b(marquei|remarquei|agendei|reagendei|cancelei|desmarquei|confirmei)\b|\b(foi|ficou) (marcad|remarcad|agendad|reagendad|cancelad|desmarcad|confirmad)[ao]\b/i;

type Opcoes = {
  modelo: LanguageModel;
  agenda: Agenda;
  pacienteId: string;
  agora: () => string;
};

function instrucoes(agora: string): string {
  const diaDaSemana = new Date(`${agora}Z`).toLocaleDateString("pt-BR", {
    weekday: "long",
    timeZone: "UTC",
  });
  const profissionais = clinica.profissionais.map(
    ({ id, nome }) => `${nome} (id: ${id})`,
  );

  return [
    `Você é a secretária da ${clinica.nome} e conversa em português pelo WhatsApp.`,
    `Agora é ${diaDaSemana}, ${agora}.`,
    `Profissionais: ${profissionais.join(", ")}.`,
    `Os dois atendem o mesmo serviço: ${clinica.servico.nome}, com ${clinica.servico.duracaoMinutos} minutos. Não há outra informação sobre diferenças entre eles.`,
    `A clínica não atende em fins de semana nem nestas datas: ${clinica.datasBloqueadas.map(({ data, motivo }) => `${data} (${motivo})`).join(", ")}.`,
    "Responda em texto simples e curto, sem markdown.",
    "Só ofereça horários retornados por listar_horarios.",
    "Antes de marcar, remarcar ou cancelar, tenha certeza do profissional, do dia e da hora.",
    "Não fale de diagnóstico, remédio ou exame: ofereça transferir para a equipe.",
    "Reclamação, valores ou pedido para falar com alguém: use transferir_para_humano.",
  ].join("\n");
}

const temChamadaDeFerramenta = ({ content }: ModelMessage) =>
  Array.isArray(content) && content.some((parte) => parte.type === "tool-call");

export function criarAgente({ modelo, agenda, pacienteId, agora }: Opcoes) {
  const sessao: Sessao = { confirmacoes: [], transferencia: null };
  const ferramentas = criarFerramentas(agenda, pacienteId, sessao);
  let historico: ModelMessage[] = [];
  const tokens = { entrada: 0, saida: 0 };

  const estadoReal = () => {
    const consultas = agenda.listarDoPaciente(pacienteId);
    if (consultas.length === 0)
      return "Ainda não há nenhuma consulta marcada para você.";
    return `Suas consultas: ${consultas.map(descrever).join("; ")}.`;
  };

  const decidirResposta = (textoDoModelo: string) => {
    if (sessao.transferencia)
      return [...sessao.confirmacoes, AVISO_DE_TRANSFERENCIA].join("\n");
    if (sessao.confirmacoes.length > 0) return sessao.confirmacoes.join("\n");
    if (AFIRMA_ACAO.test(textoDoModelo)) return estadoReal();
    return textoDoModelo || "Não entendi. Pode repetir?";
  };

  return {
    get tokens() {
      return { ...tokens };
    },

    get transferencia() {
      return sessao.transferencia;
    },

    devolver() {
      sessao.transferencia = null;
    },

    async responder(mensagem: string): Promise<string | null> {
      const pergunta: ModelMessage = { role: "user", content: mensagem };

      if (sessao.transferencia) {
        historico.push(pergunta);
        return null;
      }

      sessao.confirmacoes = [];
      let texto = "";
      let novas: ModelMessage[] = [];

      try {
        const resultado = await generateText({
          model: modelo,
          instructions: instrucoes(agora()),
          messages: [...historico, pergunta],
          tools: ferramentas,
          stopWhen: isStepCount(6),
        });
        tokens.entrada += resultado.usage.inputTokens ?? 0;
        tokens.saida += resultado.usage.outputTokens ?? 0;
        texto = resultado.text;
        novas = resultado.responseMessages;
      } catch (erro) {
        if (sessao.confirmacoes.length === 0 && !sessao.transferencia)
          throw erro;
      }

      const resposta = decidirResposta(texto);
      const ultima = novas.at(-1);
      if (ultima?.role === "assistant" && !temChamadaDeFerramenta(ultima))
        novas = novas.slice(0, -1);

      historico = [
        ...historico,
        pergunta,
        ...novas,
        { role: "assistant", content: resposta },
      ];
      return resposta;
    },
  };
}
