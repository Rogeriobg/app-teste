import React from 'react';
import { StyleSheet, Text, View, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { CalendarDays } from 'lucide-react-native';

import { Button, Card } from '@/components';
import { useApp } from '@/context/AppContext';
import { useTheme } from '@/theme/context';
import { useThemeStyles } from '@/theme/hooks';
import { colors as statusColors, radius, spacing, typography } from '@/theme/tokens';

/**
 * Detalhe do atendimento — G2/G3.
 *
 * Por enquanto é somente leitura; as ações de status (G9) e o reagendamento
 * entram no próximo bloco. A rota existe para que os toques na lista da agenda
 * tenham destino válido no app e no Expo Router.
 */
export default function AppointmentDetailScreen() {
  const { id } = useLocalSearchParams() as { id: string };
  const { db } = useApp();
  const insets = useSafeAreaInsets();
  const css = useThemeStyles();
  const { theme } = useTheme();

  const atendimento = (db.appointments ?? []).find((a) => a.id === id);
  const paciente = db.patients.find((p) => p.id === atendimento?.patientId);

  if (!atendimento) {
    return (
      <View style={[styles.container, css.page, { paddingTop: insets.top + spacing.xl }]}>
        <Card style={[styles.card, css.cardTint, css.cardBorder]}>
          <Text style={[styles.title, css.text]}>Atendimento não encontrado</Text>
          <Text style={[styles.texto, css.textSecondary]}>
            Ele pode ter sido excluído ou reagendado.
          </Text>
          <Button variant="primary" onPress={() => router.replace('/agenda')} accessibilityLabel="Voltar à agenda">
            Voltar à agenda
          </Button>
        </Card>
      </View>
    );
  }

  const inicio = new Date(atendimento.startsAt);
  const data = inicio.toLocaleDateString('pt-BR', {
    day: '2-digit', month: 'long', year: 'numeric',
  });
  const hora = inicio.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const contato = atendimento.contactedAt
    ? new Date(atendimento.contactedAt).toLocaleDateString('pt-BR')
    : 'Não informado';

  return (
    <View style={[styles.container, css.page, { paddingTop: insets.top + spacing.xl }]}>
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + spacing.xxl }]}>
        <Card style={[styles.card, css.cardTint, css.cardBorder]} elevated>
          <CalendarDays size={28} color={theme.colors.primary} />
          <Text style={[styles.title, css.text]} numberOfLines={1} ellipsizeMode="tail">
            {paciente?.name ?? 'Paciente removido'}
          </Text>
          <Text style={[styles.status, css.primary]}>{atendimento.status}</Text>

          <Linha rotulo="Data" valor={data} cssText={css.text} cssValor={css.text} />
          <Linha rotulo="Horário" valor={hora} cssText={css.text} cssValor={css.text} />
          <Linha rotulo="Duração" valor={`${atendimento.durationMin} min`} cssText={css.text} cssValor={css.text} />
          <Linha rotulo="Lembrete" valor={atendimento.level === 'atencao' ? 'Atenção' : 'Normal'} cssText={css.text} cssValor={css.text} />
          <Linha rotulo="Contato em" valor={contato} cssText={css.text} cssValor={css.text} />
          {atendimento.notes ? (
            <Linha rotulo="Observação" valor={atendimento.notes} cssText={css.text} cssValor={css.text} />
          ) : null}

          <Button variant="outline" onPress={() => router.back()} accessibilityLabel="Voltar à agenda">
            Voltar
          </Button>
        </Card>
      </ScrollView>
    </View>
  );
}

function Linha({
  rotulo,
  valor,
  cssText,
  cssValor,
}: {
  rotulo: string;
  valor: string;
  cssText: object;
  cssValor: object;
}) {
  return (
    <View style={styles.linha}>
      <Text style={[styles.rotulo, cssText]}>{rotulo}</Text>
      <Text style={[styles.valor, cssValor]} numberOfLines={2} ellipsizeMode="tail">{valor}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: spacing.xl },
  card: { borderRadius: radius.xl, borderWidth: 1, padding: spacing.xl, gap: spacing.md },
  title: { ...typography.title2 },
  status: { ...typography.caption, textTransform: 'uppercase' },
  texto: { ...typography.bodyRegular },
  linha: { flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.xs, borderBottomWidth: 1, borderColor: statusColors.border },
  rotulo: { ...typography.label, width: 92, flexShrink: 0 },
  valor: { ...typography.bodyRegular, flex: 1, minWidth: 0, flexShrink: 1 },
});
