import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import type { Appointment } from '@/context/AppContext';
import {
  agendarAtendimento,
  cancelarAtendimento,
  reconciliarNotificacoes,
  CANAL_SESSOES,
  CANAL_ATENCAO,
} from '@/services/notifications';
import { PREFS_PADRAO } from '@/services/notificationPrefs';

const mockedSchedule = Notifications.scheduleNotificationAsync as jest.Mock;
const mockedGetAll = Notifications.getAllScheduledNotificationsAsync as jest.Mock;
const mockedCancel = Notifications.cancelScheduledNotificationAsync as jest.Mock;
const mockedCancelAll = Notifications.cancelAllScheduledNotificationsAsync as jest.Mock;
const mockedChannel = Notifications.setNotificationChannelAsync as jest.Mock;
const mockedGetPerms = Notifications.getPermissionsAsync as jest.Mock;

const ap = (id: string, diasAFrente: number, status: Appointment['status'] = 'agendado'): Appointment => {
  const d = new Date();
  d.setDate(d.getDate() + diasAFrente);
  d.setHours(14, 0, 0, 0);
  return {
    id, patientId: 'p1', startsAt: d.toISOString(), timeZone: 'America/Sao_Paulo',
    durationMin: 50, status, level: 'normal', reminderMinutesBefore: 5,
    createdAt: new Date().toISOString(),
  };
};

describe('Notificações locais (G4/G5/G6/G7)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedSchedule.mockResolvedValue('notif-1');
    mockedGetAll.mockResolvedValue([]);
    mockedCancel.mockResolvedValue(undefined);
    mockedCancelAll.mockResolvedValue(undefined);
    mockedChannel.mockResolvedValue(undefined);
    mockedGetPerms.mockResolvedValue({ granted: true, status: 'granted', ios: { status: 2 } });
  });

  it('agenda com trigger DATE e 5 minutos de antecedência', async () => {
    const appointment = ap('a1', 1);
    const id = await agendarAtendimento(appointment, PREFS_PADRAO);

    expect(id).toBe('notif-1');
    const req = mockedSchedule.mock.calls[0][0];
    expect(req.trigger.type).toBe('date');
    expect(req.trigger.date.getTime()).toBe(
      new Date(appointment.startsAt).getTime() - 5 * 60 * 1000
    );
    expect(req.trigger.channelId).toBe(CANAL_SESSOES);
    expect(req.content.body).not.toMatch(/Maria|p1/i);
  });

  it('usa o canal de atenção para o nível atencao', async () => {
    // canaisAndroid só são criados quando Platform.OS === 'android'
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    await agendarAtendimento({ ...ap('a2', 1), level: 'atencao' }, PREFS_PADRAO);
    expect(mockedSchedule.mock.calls[0][0].trigger.channelId).toBe(CANAL_ATENCAO);
    expect(mockedChannel).toHaveBeenCalledWith(
      CANAL_ATENCAO,
      expect.objectContaining({ importance: expect.any(Number) })
    );
    platform.restore();
  });

  it('não agenda quando desligado, no passado ou sem status agendado', async () => {
    expect(await agendarAtendimento(ap('a', 1), { ...PREFS_PADRAO, enabled: false })).toBeNull();
    expect(await agendarAtendimento(ap('passado', -1), PREFS_PADRAO)).toBeNull();
    expect(await agendarAtendimento(ap('feito', 1, 'realizado'), PREFS_PADRAO)).toBeNull();
    expect(mockedSchedule).not.toHaveBeenCalled();
  });

  it('pede permissão apenas no agendamento', async () => {
    const request = Notifications.requestPermissionsAsync as jest.Mock;
    await agendarAtendimento(ap('a1', 1), PREFS_PADRAO);
    expect(request).not.toHaveBeenCalled();

    mockedGetPerms.mockResolvedValueOnce({ granted: false, status: 'denied', ios: { status: 1 } });
    await agendarAtendimento(ap('a2', 1), PREFS_PADRAO);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('cancela pelo id e por varredura de órfãos', async () => {
    mockedGetAll.mockResolvedValue([
      { identifier: 'orfao', content: { data: { appointmentId: 'a1' } } },
      { identifier: 'outro', content: { data: { appointmentId: 'a2' } } },
    ]);
    await cancelarAtendimento({ ...ap('a1', 1), notificationId: 'gravado' });
    expect(mockedCancel).toHaveBeenCalledWith('gravado');
    expect(mockedCancel).toHaveBeenCalledWith('orfao');
    expect(mockedCancel).not.toHaveBeenCalledWith('outro');
  });

  it('reconcilia: cancela tudo e reagenda só os próximos 30 dias', async () => {
    const appointments = [ap('perto', 1), ap('longe', 60), ap('feito', 1, 'realizado')];
    await reconciliarNotificacoes(appointments, PREFS_PADRAO);

    expect(mockedCancelAll).toHaveBeenCalledTimes(1);
    expect(mockedSchedule).toHaveBeenCalledTimes(1);
    expect(mockedSchedule.mock.calls[0][0].content.data.appointmentId).toBe('perto');
  });

  it('reconciliação com lembretes desligados só cancela', async () => {
    await reconciliarNotificacoes([ap('a', 1)], { ...PREFS_PADRAO, enabled: false });
    expect(mockedCancelAll).toHaveBeenCalledTimes(1);
    expect(mockedSchedule).not.toHaveBeenCalled();
  });
});
