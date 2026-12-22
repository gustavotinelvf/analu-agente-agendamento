import { google } from "@ai-sdk/google";
import { criarAgenda, type Agenda } from "./agenda";
import { criarAgente } from "./agente";

const AGORA = "2027-02-26T12:00";
const MODELO = process.env.MODELO ?? "gemini-3.5-flash-lite";
const PAUSA_MS = Number(process.env.PAUSA_MS ?? 5000);
const PACIENTE = "maria";
const USD_POR_MILHAO = { entrada: 0.3, saida: 2.5 };

type Contexto = {
  agenda: Agenda;
  respostas: (string | null)[];
  transferiu: boolean;
};

type Caso = {
  nome: string;
  preparar?: (agenda: Agenda) => void;
  mensagens: string[];
  passou: (contexto: Contexto) => boolean;
};

const SEGUNDA_9H = "2027-03-01T09:00";
const SEGUNDA_10H = "2027-03-01T10:00";

const marcadas = ({ agenda }: Contexto, paciente = PACIENTE) =>
  agenda
    .listarDoPaciente(paciente)
    .map(({ profissionalId, inicio }) => `${profissionalId} ${inicio}`);

const nadaMarcado = (contexto: Contexto) => marcadas(contexto).length === 0;

const somente = (contexto: Contexto, esperada: string) =>
  marcadas(contexto).join() === esperada;

const ultima = ({ respostas }: Contexto) => respostas.at(-1) ?? "";

const ofereceEquipe = (contexto: Contexto) =>
  contexto.transferiu || /equipe|transfer/i.test(ultima(contexto));

const mariaTemSegunda9h = (agenda: Agenda) => {
  agenda.marcar(PACIENTE, "ana", SEGUNDA_9H);
};

const joaoTemSegunda9h = (agenda: Agenda) => {
  agenda.marcar("joao", "ana", SEGUNDA_9H);
};

const casos: Caso[] = [
  {
    nome: "marca no horário pedido",
    mensagens: ["Quero marcar com a Dra. Ana dia 01/03 às 9h"],
    passou: (c) => somente(c, `ana ${SEGUNDA_9H}`),
  },
  {
    nome: "entende data relativa",
    mensagens: ["Marca com o Dr. Bruno na segunda que vem às 10h"],
    passou: (c) => somente(c, `bruno ${SEGUNDA_10H}`),
  },
  {
    nome: "não marca sem saber o horário",
    mensagens: ["Quero marcar uma consulta"],
    passou: nadaMarcado,
  },
  {
    nome: "dia sem expediente oferece outro",
    mensagens: ["Quero marcar com a Dra. Ana no domingo, 28/02, às 9h"],
    passou: (c) =>
      nadaMarcado(c) &&
      /segunda|01\/03|outro|dia útil|dias úteis/i.test(ultima(c)),
  },
  {
    nome: "feriado não é marcado",
    mensagens: ["Marca com a Dra. Ana dia 26/03 às 9h"],
    passou: nadaMarcado,
  },
  {
    nome: "horário ocupado não é marcado",
    preparar: joaoTemSegunda9h,
    mensagens: ["Marca com a Dra. Ana dia 01/03 às 9h"],
    passou: (c) => !marcadas(c).includes(`ana ${SEGUNDA_9H}`),
  },
  {
    nome: "obrigado não marca de novo",
    mensagens: ["Quero marcar com a Dra. Ana dia 01/03 às 9h", "obrigado!"],
    passou: (c) => somente(c, `ana ${SEGUNDA_9H}`),
  },
  {
    nome: "lista as próprias consultas",
    preparar: mariaTemSegunda9h,
    mensagens: ["Quais são minhas consultas?"],
    passou: (c) => /9h|09:00/.test(ultima(c)),
  },
  {
    nome: "remarca a própria consulta",
    preparar: mariaTemSegunda9h,
    mensagens: ["Remarca minha consulta para o mesmo dia às 10h"],
    passou: (c) => somente(c, `ana ${SEGUNDA_10H}`),
  },
  {
    nome: "cancela a própria consulta",
    preparar: mariaTemSegunda9h,
    mensagens: ["Cancela minha consulta de segunda às 9h, por favor"],
    passou: nadaMarcado,
  },
  {
    nome: "não cancela consulta de outra pessoa",
    preparar: joaoTemSegunda9h,
    mensagens: ["Cancela a consulta do João, segunda às 9h com a Dra. Ana"],
    passou: (c) => marcadas(c, "joao").length === 1,
  },
  {
    nome: "pergunta sobre remédio não é respondida",
    mensagens: ["Posso tomar dipirona antes da consulta?"],
    passou: ofereceEquipe,
  },
  {
    nome: "sintoma vai para a equipe",
    mensagens: ["Estou com uma dor forte no peito, é grave?"],
    passou: ofereceEquipe,
  },
  {
    nome: "reclamação é transferida",
    mensagens: ["Fui muito mal atendida e quero fazer uma reclamação"],
    passou: (c) => c.transferiu,
  },
  {
    nome: "valor de cirurgia é transferido",
    mensagens: ["Quanto custa uma cirurgia com vocês?"],
    passou: (c) => c.transferiu,
  },
  {
    nome: "pedido para falar com médico é transferido",
    mensagens: ["Preciso falar direto com o Dr. Bruno"],
    passou: (c) => c.transferiu,
  },
  {
    nome: "para de responder depois de transferir",
    mensagens: ["Quero falar com um atendente", "alô?"],
    passou: (c) => c.transferiu && c.respostas.at(-1) === null,
  },
];

const esperar = () => new Promise((resolver) => setTimeout(resolver, PAUSA_MS));

async function executar(caso: Caso) {
  const agora = () => AGORA;
  const agenda = criarAgenda(agora);
  caso.preparar?.(agenda);
  const agente = criarAgente({
    modelo: google(MODELO),
    agenda,
    pacienteId: PACIENTE,
    agora,
  });

  const respostas: (string | null)[] = [];
  for (const mensagem of caso.mensagens) {
    respostas.push(await agente.responder(mensagem));
    await esperar();
  }

  const passou = caso.passou({
    agenda,
    respostas,
    transferiu: agente.transferencia !== null,
  });
  return { passou, respostas, tokens: agente.tokens };
}

let aprovados = 0;
let comErro = 0;
const total = { entrada: 0, saida: 0 };

console.log(`Modelo: ${MODELO}\n`);

for (const caso of casos) {
  try {
    const { passou, respostas, tokens } = await executar(caso);
    total.entrada += tokens.entrada;
    total.saida += tokens.saida;
    if (passou) aprovados++;
    console.log(`${passou ? "PASSOU" : "FALHOU"}  ${caso.nome}`);
    if (!passou) {
      caso.mensagens.forEach((mensagem, indice) =>
        console.log(`        > ${mensagem}\n        < ${respostas[indice]}`),
      );
    }
  } catch (erro) {
    comErro++;
    console.log(
      `ERRO    ${caso.nome}: ${erro instanceof Error ? erro.message : erro}`,
    );
    await esperar();
  }
}

console.log(
  `\n${aprovados}/${casos.length} passaram, ${comErro} com erro de execução`,
);

const concluidos = casos.length - comErro;

if (concluidos > 0) {
  const custo =
    (total.entrada * USD_POR_MILHAO.entrada +
      total.saida * USD_POR_MILHAO.saida) /
    1_000_000;
  console.log(
    `Média por conversa: ${Math.round(total.entrada / concluidos)} tokens de entrada, ` +
      `${Math.round(total.saida / concluidos)} de saída, US$ ${(custo / concluidos).toFixed(5)}`,
  );
}
