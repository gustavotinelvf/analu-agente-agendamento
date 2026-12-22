import { beforeEach, describe, expect, test } from "bun:test";
import { criarAgenda, type Agenda } from "./agenda";

const SEGUNDA = "2027-03-01";
const SABADO = "2027-03-06";
const NOVE_HORAS = `${SEGUNDA}T09:00`;
const DEZ_HORAS = `${SEGUNDA}T10:00`;

let relogio: string;
let agenda: Agenda;

beforeEach(() => {
  relogio = "2027-02-26T12:00";
  agenda = criarAgenda(() => relogio);
});

function marcar(
  pacienteId = "maria",
  profissionalId = "ana",
  inicio = NOVE_HORAS,
) {
  const resultado = agenda.marcar(pacienteId, profissionalId, inicio);
  if (!resultado.ok) throw new Error(resultado.erro);
  return resultado.valor;
}

function horarios(de = SEGUNDA, ate = de) {
  const resultado = agenda.listarHorarios("ana", de, ate);
  if (!resultado.ok) throw new Error(resultado.erro);
  return resultado.valor;
}

describe("listar horários", () => {
  test("respeita os turnos", () => {
    expect(horarios()).toHaveLength(16);
    expect(horarios()).not.toContain(`${SEGUNDA}T12:00`);
    expect(horarios()).not.toContain(`${SEGUNDA}T18:00`);
  });

  test("não oferece fim de semana", () => {
    expect(horarios(SABADO)).toEqual([]);
  });

  test("não oferece feriado", () => {
    expect(horarios("2027-03-26")).toEqual([]);
  });

  test("não oferece horário passado", () => {
    relogio = NOVE_HORAS;
    expect(horarios()[0]).toBe(`${SEGUNDA}T09:30`);
  });

  test("recusa data que não existe", () => {
    expect(agenda.listarHorarios("ana", "2027-02-30", SEGUNDA).ok).toBe(false);
  });
});

describe("marcar", () => {
  test("ocupa o horário só do profissional escolhido", () => {
    marcar();
    expect(horarios()).not.toContain(NOVE_HORAS);
    expect(agenda.marcar("joao", "bruno", NOVE_HORAS).ok).toBe(true);
  });

  test("recusa horário ocupado", () => {
    marcar();
    expect(agenda.marcar("joao", "ana", NOVE_HORAS).ok).toBe(false);
  });

  test("recusa horário fora da grade", () => {
    expect(agenda.marcar("maria", "ana", `${SEGUNDA}T09:10`).ok).toBe(false);
  });

  test("recusa o mesmo paciente em dois lugares", () => {
    marcar();
    expect(agenda.marcar("maria", "bruno", NOVE_HORAS).ok).toBe(false);
  });
});

describe("consultas do paciente", () => {
  test("lista só as próprias", () => {
    marcar();
    expect(agenda.listarDoPaciente("joao")).toEqual([]);
  });

  test("não cancela consulta de outra pessoa", () => {
    const { id } = marcar();
    expect(agenda.cancelar("joao", id).ok).toBe(false);
    expect(agenda.listarDoPaciente("maria")).toHaveLength(1);
  });

  test("não remarca consulta de outra pessoa", () => {
    const { id } = marcar();
    expect(agenda.remarcar("joao", id, DEZ_HORAS).ok).toBe(false);
  });

  test("remarcar libera o horário antigo", () => {
    const { id } = marcar();
    expect(agenda.remarcar("maria", id, DEZ_HORAS).ok).toBe(true);
    expect(horarios()).toContain(NOVE_HORAS);
    expect(horarios()).not.toContain(DEZ_HORAS);
  });

  test("remarcação recusada mantém o horário original", () => {
    const { id } = marcar();
    marcar("joao", "ana", DEZ_HORAS);
    expect(agenda.remarcar("maria", id, DEZ_HORAS).ok).toBe(false);
    expect(agenda.listarDoPaciente("maria")[0]?.inicio).toBe(NOVE_HORAS);
  });

  test("cancelar libera o horário", () => {
    const { id } = marcar();
    agenda.cancelar("maria", id);
    expect(horarios()).toContain(NOVE_HORAS);
  });
});
