import AsyncStorage from '@react-native-async-storage/async-storage';

/** Preferências de lembrete (Etapa 7 / G4, DP2) — fora do banco e do backup. */
const PREFS_KEY = '@psi_app_notification_prefs_v1';

export interface NotificationPrefs {
  enabled: boolean;
  /** minutos antes do atendimento; padrão 5 (DP1) */
  defaultMinutes: number;
}

export const PREFS_PADRAO: NotificationPrefs = {
  enabled: true,
  defaultMinutes: 5,
};

export const OPCOES_MINUTOS = [5, 10, 15, 30, 60] as const;

export const lerPreferencias = async (): Promise<NotificationPrefs> => {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    if (!raw) return PREFS_PADRAO;
    const dados = JSON.parse(raw) as Partial<NotificationPrefs>;
    const minutos = Number(dados.defaultMinutes);
    return {
      enabled: dados.enabled !== false,
      defaultMinutes:
        Number.isFinite(minutos) && minutos > 0 ? minutos : PREFS_PADRAO.defaultMinutes,
    };
  } catch {
    return PREFS_PADRAO;
  }
};

export const salvarPreferencias = async (
  prefs: NotificationPrefs
): Promise<void> => {
  await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
};
