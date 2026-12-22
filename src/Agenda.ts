import feriados from "./feriados.json";

export type Consulta = {
  id: string;
  pacienteId: string;
  profissionalId: string;
  inicio: string;
};

export type Resultado<T> = { ok: true; valor: T } | { ok: false; erro: string };

export const clinica = {
  nome: "Clínica Exemplo",
  servico: { nome: "Consulta", duracaoMinutos: 30 },
  profissionais: [
    { id: "ana", nome: "Dra. Ana Fictícia" },
    { id: "bruno", nome: "Dr. Bruno Fictício" },
  ],
  diasDeAtendimento: [1, 2, 3, 4, 5],
  datasBloqueadas: feriados,
  turnos: [
    { inicio: 8 * 60, fim: 12 * 60 },
    { inicio: 14 * 60, fim: 18 * 60 },
  ],
};

const MAXIMO_DE_DIAS = 31;
const UM_DIA = 24 * 60 * 60 * 1000;

const sucesso = <T>(valor: T): Resultado<T> => ({ ok: true, valor });
const falha = <T>(erro: string): Resultado<T> => ({ ok: false, erro });

function lerData(data: string): number | null {
  const instante = Date.parse(`${data}T00:00:00Z`);
  if (Number.isNaN(instante)) return null;
  return formatarData(instante) === data ? instante : null;
}

function formatarData(instante: number): string {
  return new Date(instante).toISOString().slice(0, 10);
}

function formatarHora(minutos: number): string {
  const doisDigitos = (numero: number) => String(numero).padStart(2, "0");
  return `${doisDigitos(Math.floor(minutos / 60))}:${doisDigitos(minutos % 60)}`;
}

function grade(data: string): string[] {
  const instante = lerData(data);
  if (
    instante === null ||
    clinica.datasBloqueadas.some((bloqueio) => bloqueio.data === data)
  )
    return [];
  if (!clinica.diasDeAtendimento.includes(new Date(instante).getUTCDay()))
    return [];

  const { duracaoMinutos } = clinica.servico;
  return clinica.turnos.flatMap(({ inicio, fim }) =>
    Array.from(
      { length: Math.floor((fim - inicio) / duracaoMinutos) },
      (_, indice) =>
        `${data}T${formatarHora(inicio + indice * duracaoMinutos)}`,
    ),
  );
}

export function criarAgenda(agora: () => string) {
  const consultas = new Map<string, Consulta>();
  let proximoId = 1;

  const profissionalExiste = (id: string) =>
    clinica.profissionais.some((profissional) => profissional.id === id);

  const estaLivre = (profissionalId: string, inicio: string) =>
    inicio > agora() &&
    grade(inicio.slice(0, 10)).includes(inicio) &&
    ![...consultas.values()].some(
      (consulta) =>
        consulta.profissionalId === profissionalId &&
        consulta.inicio === inicio,
    );

  const pacienteOcupado = (
    pacienteId: string,
    inicio: string,
    ignorarId?: string,
  ) =>
    [...consultas.values()].some(
      (consulta) =>
        consulta.id !== ignorarId &&
        consulta.pacienteId === pacienteId &&
        consulta.inicio === inicio,
    );

  const buscarDoPaciente = (pacienteId: string, consultaId: string) => {
    const consulta = consultas.get(consultaId);
    return consulta?.pacienteId === pacienteId && consulta.inicio > agora()
      ? consulta
      : null;
  };

  return {
    listarHorarios(
      profissionalId: string,
      de: string,
      ate: string,
    ): Resultado<string[]> {
      if (!profissionalExiste(profissionalId))
        return falha("Profissional não encontrado");

      const primeiro = lerData(de);
      const ultimo = lerData(ate);
      if (primeiro === null || ultimo === null || ultimo < primeiro)
        return falha("Período inválido");

      const dias = (ultimo - primeiro) / UM_DIA + 1;
      if (dias > MAXIMO_DE_DIAS)
        return falha(`Período máximo de ${MAXIMO_DE_DIAS} dias`);

      return sucesso(
        Array.from({ length: dias }, (_, indice) =>
          formatarData(primeiro + indice * UM_DIA),
        )
          .flatMap(grade)
          .filter((inicio) => estaLivre(profissionalId, inicio)),
      );
    },

    marcar(
      pacienteId: string,
      profissionalId: string,
      inicio: string,
    ): Resultado<Consulta> {
      if (!profissionalExiste(profissionalId))
        return falha("Profissional não encontrado");
      if (!estaLivre(profissionalId, inicio))
        return falha("Horário indisponível");
      if (pacienteOcupado(pacienteId, inicio))
        return falha("Paciente já tem consulta nesse horário");

      const consulta = {
        id: String(proximoId++),
        pacienteId,
        profissionalId,
        inicio,
      };
      consultas.set(consulta.id, consulta);
      return sucesso({ ...consulta });
    },

    listarDoPaciente(pacienteId: string): Consulta[] {
      return [...consultas.values()]
        .filter(
          (consulta) =>
            consulta.pacienteId === pacienteId && consulta.inicio > agora(),
        )
        .sort((a, b) => a.inicio.localeCompare(b.inicio))
        .map((consulta) => ({ ...consulta }));
    },

    remarcar(
      pacienteId: string,
      consultaId: string,
      novoInicio: string,
    ): Resultado<Consulta> {
      const consulta = buscarDoPaciente(pacienteId, consultaId);
      if (!consulta) return falha("Consulta não encontrada");
      if (!estaLivre(consulta.profissionalId, novoInicio))
        return falha("Horário indisponível");
      if (pacienteOcupado(pacienteId, novoInicio, consultaId))
        return falha("Paciente já tem consulta nesse horário");

      consulta.inicio = novoInicio;
      return sucesso({ ...consulta });
    },

    cancelar(pacienteId: string, consultaId: string): Resultado<Consulta> {
      const consulta = buscarDoPaciente(pacienteId, consultaId);
      if (!consulta) return falha("Consulta não encontrada");

      consultas.delete(consultaId);
      return sucesso({ ...consulta });
    },
  };
}

export type Agenda = ReturnType<typeof criarAgenda>;
