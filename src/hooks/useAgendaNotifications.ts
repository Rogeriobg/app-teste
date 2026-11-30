import { useEffect, useRef } from 'react';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';

import { useApp } from '@/context/AppContext';
import { lerPreferencias } from '@/services/notificationPrefs';
import {
  inicializarNotificacoes,
  reconciliarNotificacoes,
} from '@/services/notifications';

/**
 * Responsável por:
 *  1. registrar o handler global de notificações (som/banner);
 *  2. reconciliar os agendamentos ao abrir o app (D5/R14/R15);
 *  3. abrir `/agenda/[id]` quando o usuário toca na notificação.
 *
 * Roda uma vez por mudança relevante dos atendimentos. `notificationId`
 * não entra na assinatura — assim gravar o id de volta não dispara loop.
 */

// handler em escopo de módulo: precisa existir antes de qualquer disparo
inicializarNotificacoes();

const assinatura = (appointments: {
  id: string;
  startsAt: string;
  durationMin: number;
  status: string;
  level: string;
  reminderMinutesBefore: number;
}[]) =>
  appointments
    .map((a) =>
      [a.id, a.startsAt, a.durationMin, a.status, a.level, a.reminderMinutesBefore].join('|')
    )
    .sort()
    .join(';');

export function useAgendaNotifications() {
  const { authReady, db } = useApp();
  const appointments = db.appointments ?? [];
  const chave = assinatura(appointments);
  const ultimaChave = useRef<string | null>(null);

  useEffect(() => {
    if (!authReady) return;
    if (ultimaChave.current === chave) return;
    ultimaChave.current = chave;

    let ativo = true;
    lerPreferencias()
      .then((prefs) => {
        if (ativo) return reconciliarNotificacoes(appointments, prefs);
      })
      .catch(() => {});
    return () => { ativo = false; };
    // `appointments` é estável enquanto a assinatura não muda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, chave]);

  useEffect(() => {
    const abrir = (url: unknown) => {
      if (typeof url === 'string' && url.startsWith('/agenda/')) {
        router.push(url);
      }
    };

    let montado = true;
    Notifications.getLastNotificationResponseAsync?.()
      .then((response) => {
        if (montado && response) abrir(response.notification.request.content.data?.url);
      })
      .catch(() => {});

    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      abrir(response.notification.request.content.data?.url);
      Notifications.clearLastNotificationResponseAsync?.().catch(() => {});
    });

    return () => {
      montado = false;
      subscription.remove();
    };
  }, []);
}
