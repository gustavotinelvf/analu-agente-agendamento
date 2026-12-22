import { google } from "@ai-sdk/google";
import { createInterface } from "node:readline/promises";
import { criarAgenda } from "./agenda";
import { criarAgente } from "./agente";

const FUSO_DA_CLINICA = "America/Maceio";

const agora = () =>
  new Date()
    .toLocaleString("sv-SE", { timeZone: FUSO_DA_CLINICA })
    .slice(0, 16)
    .replace(" ", "T");

const agente = criarAgente({
  modelo: google(process.env.MODELO ?? "gemini-3.5-flash-lite"),
  agenda: criarAgenda(agora),
  pacienteId: "paciente-ficticio",
  agora,
});

const terminal = createInterface({
  input: process.stdin,
  output: process.stdout,
});

console.log('Digite sua mensagem ("sair" para encerrar).');

while (true) {
  const mensagem = (await terminal.question("\nVocê: ")).trim();
  if (mensagem.toLowerCase() === "sair") break;
  if (!mensagem) continue;

  try {
    const resposta = await agente.responder(mensagem);
    console.log(
      resposta ? `Secretária: ${resposta}` : "(conversa com a equipe)",
    );
  } catch (erro) {
    console.error(
      "Falha ao falar com o modelo:",
      erro instanceof Error ? erro.message : erro,
    );
  }
}

terminal.close();
