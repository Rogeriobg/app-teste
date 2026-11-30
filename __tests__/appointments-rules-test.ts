import type { Appointment } from '@/context/AppContext';
import {
  atendimentosDoDia,
  chaveDoDia,
  inicioDoDia,
  proximoAtendimento,
  agendamentosNosProximos30Dias,
  textoNotificacao,
  verificarConflito,
  triggerDaNotificacao,
  conteudoNotificacao,
} from '@/services/appointments';

const ap = (id: string, startsAt: string, durationMin = 50): Appointment => ({
  id,
  patientId: 'p1',
  startsAt,
  timeZone: 'America/Sao_Paulo',
  durationMin,
  status: 'agendado',
  level: 'normal',
  reminderMinutesBefore: 5,
  createdAt: '2026-11-30T10:00:00Z',
});

describe('Regras puras da agenda (G2/G3)', () => {
  const agora = new Date('2026-11-30T09:00:00Z');

  it('agrupa e ordena atendimentos do dia por horário', () => {
    const lista = [
      ap('a2', '2026-12-01T15:00:00Z'),
      ap('a1', '2026-12-01T10:00:00Z'),
      ap('outro', '2026-12-02T10:00:00Z'),
    ];
    const doDia = atendimentosDoDia(lista, new Date('2026-12-01T12:00:00Z'));
    expect(doDia.map((a) => a.id)).toEqual(['a1', 'a2']);
  });

  it('chaveDoDia e inicioDoDia usam o fuso local', () => {
    const data = new Date(2026, 10, 30, 15, 30);
    expect(chaveDoDia(data)).toBe('2026-11-30');
    expect(inicioDoDia(data).getHours()).toBe(0);
  });

  it('retorna o próximo atendimento agendado', () => {
    const lista = [
      ap('tarde', '2026-12-01T15:00:00Z'),
      ap('manha', '2026-12-01T10:00:00Z'),
      { ...ap('passado', '2026-11-29T10:00:00Z'), status: 'realizado' as const },
    ];
    expect(proximoAtendimento(lista, agora)?.id).toBe('manha');
  });

  it('limita a janela de reconciliação a 30 dias e só agendados', () => {
    const lista = [
      ap('perto', '2026-12-05T10:00:00Z'),
      ap('longe', '2027-03-05T10:00:00Z'),
      { ...ap('feito', '2026-12-01T10:00:00Z'), status: 'realizado' as const },
    ];
    const janela = agendamentosNosProximos30Dias(lista, agora);
    expect(janela.map((a) => a.id)).toEqual(['perto']);
  });

  it('texto da notificação nunca contém nome nem dado clínico', () => {
    expect(textoNotificacao('normal')).not.toMatch(/Maria|João|anamnese/i);
    expect(textoNotificacao('atencao')).toContain('Atenção');
  });

  it('bloqueia data passada e sobreposição de horários', () => {
    const existente = [ap('a1', '2026-12-01T14:00:00Z', 50)];
    // 14:00–14:50 existente: 14:30 conflita
    expect(
      verificarConflito(existente, { startsAt: '2026-12-01T14:30:00Z', durationMin: 50 }, agora)
    ).toEqual({
      conflita: true,
      motivo: 'conflito',
      atendimentoId: 'a1',
      conflitoEm: '2026-12-01T14:00:00Z',
    });
    // 15:00 não conflita
    expect(
      verificarConflito(existente, { startsAt: '2026-12-01T15:00:00Z', durationMin: 50 }, agora).conflita
    ).toBe(false);
    // passado tem motivo distinto
    expect(
      verificarConflito([], { startsAt: '2026-11-29T10:00:00Z', durationMin: 50 }, agora)
    ).toEqual({ conflita: true, motivo: 'passado' });
    // tolerância de 1 minuto para testes curtos
    const quaseAgora = new Date(agora.getTime() - 30 * 1000).toISOString();
    expect(
      verificarConflito([], { startsAt: quaseAgora, durationMin: 50 }, agora).conflita
    ).toBe(false);
    // ignoreId permite reagendar o mesmo atendimento
    expect(
      verificarConflito(
        existente,
        { startsAt: '2026-12-01T14:00:00Z', durationMin: 50, ignoreId: 'a1' },
        agora
      ).conflita
    ).toBe(false);
  });

  it('não conflita com atendimento de outro dia', () => {
    // atendimento de ontem à noite não pode bloquear um de hoje de manhã
    const ontem = ap('ontem', '2026-11-29T22:00:00Z');
    const hoje = {
      startsAt: '2026-11-30T09:00:00Z',
      durationMin: 50,
    };
    expect(verificarConflito([ontem], hoje, agora).conflita).toBe(false);
  });

  it('ignora atendimentos cancelados na checagem de conflito', () => {
    const cancelado: Appointment = { ...ap('c1', '2026-12-01T14:00:00Z'), status: 'cancelado' };
    expect(
      verificarConflito([cancelado], { startsAt: '2026-12-01T14:10:00Z', durationMin: 50 }, agora).conflita
    ).toBe(false);
  });

  it('calcula o disparo com a antecedência e nunca no passado', () => {
    const a = ap('a1', '2026-12-01T14:00:00Z');
    expect(triggerDaNotificacao(a, agora)?.toISOString()).toBe('2026-12-01T13:55:00.000Z');
    const curto = { ...a, reminderMinutesBefore: 30 };
    expect(triggerDaNotificacao(curto, agora)?.toISOString()).toBe('2026-12-01T13:30:00.000Z');
    // passado
    expect(triggerDaNotificacao(ap('x', '2026-11-29T10:00:00Z'), agora)).toBeNull();
    // cancelado
    expect(triggerDaNotificacao({ ...a, status: 'cancelado' as const }, agora)).toBeNull();
  });

  it('conteúdo da notificação é genérico e usa canal/importância por nível', () => {
    const normal = conteudoNotificacao(ap('a1', '2026-12-01T14:00:00Z'));
    const atencao = conteudoNotificacao({ ...ap('a2', '2026-12-01T14:00:00Z'), level: 'atencao' as const });

    expect(normal.body).not.toMatch(/Maria|João|p1|anamnese/i);
    expect(normal.channelId).toBe('psiapp-sessoes');
    expect(atencao.channelId).toBe('psiapp-atencao');
    expect(atencao.body).toContain('Atenção');
    expect(normal.sound).toBe('default');
    expect(normal.interruptionLevel).toBe('active');
    expect(normal.data).toEqual({ url: '/agenda/a1', appointmentId: 'a1' });
  });
});
