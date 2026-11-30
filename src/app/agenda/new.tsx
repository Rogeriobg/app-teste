import React, { useState } from 'react';
import { StyleSheet, Text, View, ScrollView, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronLeft, Plus } from 'lucide-react-native';

import { Button, Card, AppointmentFormModal } from '@/components';
import { useApp } from '@/context/AppContext';
import { useTheme } from '@/theme/context';
import { useThemeStyles } from '@/theme/hooks';
import { colors as statusColors, radius, spacing, typography } from '@/theme/tokens';
import type { NewAppointment } from '@/context/AppContext';
import { lerPreferencias } from '@/services/notificationPrefs';
import { agendarAtendimento } from '@/services/notifications';

/** G3 — novo atendimento, com o paciente pré-selecionado quando vier do prontuário. */
export default function NewAppointmentScreen() {
  const { patientId } = useLocalSearchParams() as { patientId?: string };
  const { db, addAppointment, updateAppointment } = useApp();
  const insets = useSafeAreaInsets();
  const css = useThemeStyles();
  const { theme } = useTheme();

  const [visible, setVisible] = useState(true);
  const [erro, setErro] = useState('');

  const handleSubmit = async (dados: NewAppointment) => {
    setErro('');
    try {
      const criado = await addAppointment(dados);
      // G4/G7: a permissão é pedida aqui, no primeiro agendamento.
      const prefs = await lerPreferencias();
      const notificationId = await agendarAtendimento(criado, prefs);
      if (notificationId) {
        await updateAppointment({ ...criado, notificationId });
      }
      setVisible(false);
      router.replace('/agenda');
    } catch {
      setErro('Não foi possível agendar. Tente novamente.');
    }
  };

  return (
    <View style={[styles.container, css.page, { paddingTop: insets.top }]}>
      <View style={[styles.topBar, css.surface]}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.back()}
          accessible
          accessibilityRole="button"
          accessibilityLabel="Voltar"
        >
          <ChevronLeft size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={[styles.title, css.text]} numberOfLines={1}>Novo atendimento</Text>
        <View style={styles.spacer} />
      </View>

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + spacing.xxl }]}>
        <Card style={[styles.card, css.cardTint, css.cardBorder]}>
          {erro ? <Text style={styles.erro}>{erro}</Text> : null}
          <Button
            variant="primary"
            onPress={() => setVisible(true)}
            iconLeft={<Plus size={18} color={theme.colors.onPrimary} />}
            accessibilityLabel="Abrir formulário de atendimento"
          >
            Preencher atendimento
          </Button>
        </Card>
      </ScrollView>

      <AppointmentFormModal
        visible={visible}
        patients={db.patients}
        appointments={db.appointments ?? []}
        initialPatientId={patientId ?? null}
        onDismiss={() => setVisible(false)}
        onSubmit={handleSubmit}
        defaultReminderMinutes={5}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: spacing.lg, paddingBottom: spacing.md,
    borderBottomWidth: 1, borderColor: statusColors.border,
  },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  title: { ...typography.title2, flex: 1, minWidth: 0, flexShrink: 1, marginLeft: spacing.sm },
  spacer: { width: 44, height: 44, flexShrink: 0 },
  scroll: { padding: spacing.xl },
  card: { borderRadius: radius.xl, borderWidth: 1, padding: spacing.xl, gap: spacing.md },
  erro: { ...typography.bodyRegular, color: statusColors.danger },
});
