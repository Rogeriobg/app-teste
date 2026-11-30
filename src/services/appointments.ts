import type { Appointment } from '@/context/AppContext';

/** Regras puras da agenda — sem módulos nativos, testáveis no Jest. */

/** Início do dia (00:00 local) de uma data arbitrária. */
export const inicioDoDia = (data: Date): Date => {
  const copia = new Date(data);
  copia.setHours(0, 0, 0, 0);
  return copia;
};

/** Chave `YYYY-MM-DD` no fuso local para agrupar atendimentos por dia. */
export const chaveDoDia = (data: Date): string => {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
};

/** Atendimentos de um dia, ordenados por horário de início. */
export const atendimentosDoDia = (
  atendimentos: Appointment[],
  dia: Date
): Appointment[] => {
  const chave = chaveDoDia(dia);
  return atendimentos
    .filter((a) => chaveDoDia(new Date(a.startsAt)) === chave)
    .sort(
      (a, b) =>
        new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
    );
};

/** Próximo atendimento agendado (a partir de agora), mais próximo primeiro. */
export const proximoAtendimento = (
  atendimentos: Appointment[],
  agora: Date = new Date()
): Appointment | null => {
  const futuros = atendimentos
    .filter(
      (a) =>
        a.status === 'agendado' &&
        new Date(a.startsAt).getTime() > agora.getTime()
    )
    .sort(
      (a, b) =>
        new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
    );
  return futuros[0] ?? null;
};

/** Janela de reconciliação: próximos 30 dias, somente agendados (R15). */
export const agendamentosNosProximos30Dias = (
  atendimentos: Appointment[],
  agora: Date = new Date()
): Appointment[] => {
  const limite = agora.getTime() + 30 * 24 * 60 * 60 * 1000;
  return atendimentos.filter((a) => {
    if (a.status !== 'agendado') return false;
    const inicio = new Date(a.startsAt).getTime();
    return inicio > agora.getTime() && inicio <= limite;
  });
};

/** Texto genérico da notificação — nunca contém nome nem dado clínico (G6). */
export const textoNotificacao = (level: Appointment['level']): string =>
  level === 'atencao'
    ? '🔔 Atenção: sua sessão começa em breve.'
    : 'Você tem uma sessão em breve.';

/** Instante do disparo: início do atendimento menos a antecedência. */
export const triggerDaNotificacao = (
  appointment: Appointment,
  agora: Date = new Date()
): Date | null => {
  if (appointment.status !== 'agendado') return null;
  const inicio = new Date(appointment.startsAt).getTime();
  if (Number.isNaN(inicio)) return null;
  const instante = new Date(inicio - appointment.reminderMinutesBefore * 60 * 1000);
  // nunca agendar no passado — gatilho inválido no iOS
  return instante.getTime() > agora.getTime() ? instante : null;
};

export interface ConteudoNotificacao {
  title: string;
  body: string;
  sound: 'default';
  channelId: string;
  interruptionLevel: 'active';
  data: { url: string; appointmentId: string };
}

/**
 * Conteúdo puro da notificação (G5/G6).
 *
 * O corpo é fixo: nunca nome do paciente, e-mail, anamnese ou observação.
 * Apenas o id do atendimento vai em `data`, para o deep link.
 */
export const conteudoNotificacao = (
  appointment: Appointment
): ConteudoNotificacao => ({
  title: 'PsiApp · Sessão',
  body: textoNotificacao(appointment.level),
  sound: 'default',
  channelId:
    appointment.level === 'atencao' ? 'psiapp-atencao' : 'psiapp-sessoes',
  interruptionLevel: 'active',
  data: { url: `/agenda/${appointment.id}`, appointmentId: appointment.id },
});

/** Resumo legível de todos os agendamentos ativos, para diagnóstico no form. */
export const resumoAgendamentos = (appointments: Appointment[]): string => {
  const ativos = appointments
    .filter((a) => a.status === 'agendado')
    .map((a) => {
      const d = new Date(a.startsAt);
      return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    });
  return ativos.length ? ativos.join(' · ') : 'nenhum';
};

export interface ConflitoHorario {
  conflita: boolean;
  /** motivo distinto para mensagens claras no formulário */
  motivo?: 'passado' | 'conflito';
  atendimentoId?: string;
  /** início ISO do atendimento existente — para mostrar o horário sem nome */
  conflitoEm?: string;
}

/**
 * Tolerância para testes curtos: um horário a menos de 1 minuto no passado
 * ainda é aceito (evita falhar quando o usuário demora segundos a salvar).
 */
const TOLERANCIA_MS = 60 * 1000;

/**
 * Sobreposição de horários no mesmo dia: `[inicio, inicio + durationMin)`.
 * Considera apenas atendimentos ainda ativos (não cancelados/faltou/realizado).
 */
export const verificarConflito = (
  atendimentos: Appointment[],
  candidato: { startsAt: string; durationMin: number; ignoreId?: string },
  agora: Date = new Date()
): ConflitoHorario => {
  const inicio = new Date(candidato.startsAt).getTime();
  if (Number.isNaN(inicio)) return { conflita: false };
  // data passada também é bloqueada aqui, para um único ponto de validação
  if (inicio + TOLERANCIA_MS < agora.getTime()) {
    return { conflita: true, motivo: 'passado' };
  }

  const fim = inicio + candidato.durationMin * 60 * 1000;
  const candidatoFim = fim;
  const candidatoInicio = inicio;
  const conflito = atendimentos.find((a) => {
    if (a.id === candidato.ignoreId) return false;
    if (a.status !== 'agendado') return false;
    const ini = new Date(a.startsAt).getTime();
    if (Number.isNaN(ini)) return false;
    // Compara o INSTANTE (ISO), não o dia local: um atendimento de ontem à
    // noite não pode conflitar com um de hoje de manhã só porque o fuso
    // mudou por causa do fuso horário (R13).
    const fimA = ini + a.durationMin * 60 * 1000;
    return candidatoInicio < fimA && ini < candidatoFim;
  });
  return conflito
    ? {
        conflita: true,
        motivo: 'conflito',
        atendimentoId: conflito.id,
        conflitoEm: conflito.startsAt,
      }
    : { conflita: false };
};
