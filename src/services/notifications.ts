import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import {
  AndroidImportance,
  IosAuthorizationStatus,
  SchedulableTriggerInputTypes,
} from 'expo-notifications';

import type { Appointment } from '@/context/AppContext';
import {
  agendamentosNosProximos30Dias,
  conteudoNotificacao,
  triggerDaNotificacao,
} from './appointments';
import type { NotificationPrefs } from './notificationPrefs';

/**
 * Notificações locais do PsiApp (Etapa 7 / G4–G7).
 *
 * Nada sai do aparelho: usamos apenas `scheduleNotificationAsync` com trigger
 * DATE. Nenhum push remoto, nenhum token, nenhum servidor.
 *
 * - Um lembrete por atendimento (DP1), na antecedência escolhida (DP2).
 * - Texto sempre genérico (G6/DP4); o nome do paciente nunca entra na notificação.
 * - `Atenção` usa canal Android de importância alta e `interruptionLevel:
 *   'active'` no iOS (G5/DP3) — sem segundo disparo.
 * - Permissão é pedida no **primeiro agendamento** (G7), nunca na abertura.
 *
 * `delivery: 'bestEffort'` evita depender do alarme exato: no Android 12+ o
 * sistema pode atrasar o lembrete com economia de bateria (R11).
 */

export const CANAL_SESSOES = 'psiapp-sessoes';
export const CANAL_ATENCAO = 'psiapp-atencao';

/** Handler global: mostra banner/lista e toca o som padrão do sistema. */
export const inicializarNotificacoes = (): void => {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
};

/** Canais Android precisam existir antes do pedido de permissão (Android 13+). */
export const criarCanais = async (): Promise<void> => {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CANAL_SESSOES, {
    name: 'Sessões',
    description: 'Lembrete dos seus atendimentos',
    importance: AndroidImportance.DEFAULT,
    sound: 'default',
  });
  await Notifications.setNotificationChannelAsync(CANAL_ATENCAO, {
    name: 'Sessões com atenção',
    description: 'Lembretes marcados como atenção',
    importance: AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    sound: 'default',
  });
};

export type StatusPermissao = 'permitido' | 'negado';

/**
 * Verifica e, se necessário, pede permissão. Chamada no primeiro agendamento.
 * No Android 12+ também checa o alarme exato; sem ele o aviso pode atrasar.
 */
export const garantirPermissao = async (): Promise<StatusPermissao> => {
  await criarCanais();

  const atual = await Notifications.getPermissionsAsync();
  const concedida =
    atual.granted ||
    atual.ios?.status === IosAuthorizationStatus.PROVISIONAL;
  let final = concedida;
  if (!concedida) {
    const pedido = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowSound: true, allowBadge: false },
    });
    final =
      pedido.granted ||
      pedido.ios?.status === IosAuthorizationStatus.PROVISIONAL;
  }
  if (!final) return 'negado';

  if (Platform.OS === 'android') {
    const exato = await Notifications.getExactAlarmPermissionsAsync();
    if (exato && !exato.granted) {
      try {
        await Notifications.requestExactAlarmPermissionsAsync();
      } catch {
        // usuário pode revogar; o app segue funcionando com entrega aproximada
      }
    }
  }
  return 'permitido';
};

/** Agenda um atendimento e devolve o identificador da notificação (ou null). */
export const agendarAtendimento = async (
  appointment: Appointment,
  prefs: NotificationPrefs
): Promise<string | null> => {
  if (!prefs.enabled) return null;
  const date = triggerDaNotificacao(appointment);
  if (!date) return null;
  if ((await garantirPermissao()) === 'negado') return null;

  return Notifications.scheduleNotificationAsync({
    content: conteudoNotificacao(appointment),
    trigger: {
      type: SchedulableTriggerInputTypes.DATE,
      date,
      channelId:
        appointment.level === 'atencao' ? CANAL_ATENCAO : CANAL_SESSOES,
      delivery: 'bestEffort',
    },
  });
};

/** Cancela pelo id gravado e por varredura ( Robusto após reconciliação). */
export const cancelarAtendimento = async (
  appointment: Appointment
): Promise<void> => {
  if (appointment.notificationId) {
    try {
      await Notifications.cancelScheduledNotificationAsync(
        appointment.notificationId
      );
    } catch {
      // id pode não existir mais após reinstalação
    }
  }
  const agendadas = await Notifications.getAllScheduledNotificationsAsync();
  const órfãs = (agendadas ?? []).filter(
    (n) => n.content.data?.appointmentId === appointment.id
  );
  await Promise.all(
    órfãs.map((n) =>
      Notifications.cancelScheduledNotificationAsync(n.identifier)
    )
  );
};

/**
 * Reconciliação (D5/R14/R15): cancela tudo e reagenda apenas os próximos
 * 30 dias. Roda na abertura do app, depois que o storage carregou.
 */
export const reconciliarNotificacoes = async (
  appointments: Appointment[],
  prefs: NotificationPrefs
): Promise<void> => {
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!prefs.enabled) return;
  const janela = agendamentosNosProximos30Dias(appointments);
  for (const appointment of janela) {
    await agendarAtendimento(appointment, prefs);
  }
};
