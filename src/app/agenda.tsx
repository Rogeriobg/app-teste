import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Plus, ChevronLeft, ChevronRight, CalendarDays, Clock, Trash2 } from 'lucide-react-native';

import { Button, Card } from '@/components';
import { useApp } from '@/context/AppContext';
import { useTheme } from '@/theme/context';
import { useThemeStyles } from '@/theme/hooks';
import { atendimentosDoDia } from '@/services/appointments';
import { colors as statusColors, radius, spacing, typography } from '@/theme/tokens';

/** G2 — visão do dia. A faixa semanal permite navegar sem picker. */
const DIAS_SEMANA = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

const mesAno = (data: Date) =>
  `${MESES[data.getMonth()]} de ${data.getFullYear()}`;

export default function AgendaScreen() {
  const { db, clearAppointments } = useApp();
  const insets = useSafeAreaInsets();
  const css = useThemeStyles();
  const { theme } = useTheme();

  const [diaSelecionado, setDiaSelecionado] = useState(() => new Date());
  const hoje = new Date();

  const inicioSemana = new Date(diaSelecionado);
  inicioSemana.setDate(inicioSemana.getDate() - inicioSemana.getDay());

  const dias = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(inicioSemana);
    d.setDate(inicioSemana.getDate() + i);
    return d;
  });

  const atendimentos = atendimentosDoDia(db.appointments ?? [], diaSelecionado);
  const temAtendimento = (dia: Date) =>
    (db.appointments ?? []).some(
      (a) =>
        a.status === 'agendado' &&
        new Date(a.startsAt).toDateString() === dia.toDateString()
    );

  const mudarDia = (delta: number) => {
    const proximo = new Date(diaSelecionado);
    proximo.setDate(proximo.getDate() + delta);
    setDiaSelecionado(proximo);
  };

  return (
    <View style={[styles.container, css.page]}>
      <View style={[styles.header, css.surface, { paddingTop: insets.top + spacing.lg }]}>
        <View style={styles.headerIdentity}>
          <Text style={[styles.title, css.text, css.fontTitle2]} numberOfLines={1} ellipsizeMode="tail">
            Agenda
          </Text>
          <Text style={[styles.subtitle, css.primary, css.fontCaption]} numberOfLines={1} ellipsizeMode="tail">
            Seus atendimentos, dia a dia
          </Text>
        </View>
        <Button
          variant="primary"
          onPress={() => router.push('/agenda/new')}
          style={styles.headerAction}
          iconLeft={<Plus size={18} color={theme.colors.onPrimary} />}
          accessibilityLabel="Agendar novo atendimento"
        >
          Agendar
        </Button>
      </View>

      <View style={styles.weekNav}>
        <TouchableOpacity
          style={styles.navBtn}
          onPress={() => mudarDia(-7)}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Semana anterior"
        >
          <ChevronLeft size={20} color={theme.colors.primary} />
        </TouchableOpacity>
        <Text style={[styles.mes, css.text]} numberOfLines={1} ellipsizeMode="tail">
          {mesAno(diaSelecionado)}
        </Text>
        <TouchableOpacity
          style={styles.navBtn}
          onPress={() => mudarDia(7)}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Próxima semana"
        >
          <ChevronRight size={20} color={theme.colors.primary} />
        </TouchableOpacity>
      </View>

      <View style={styles.weekRow}>
        {dias.map((dia) => {
          const selecionado = dia.toDateString() === diaSelecionado.toDateString();
          const ehHoje = dia.toDateString() === hoje.toDateString();
          return (
            <TouchableOpacity
              key={dia.toISOString()}
              style={[
                styles.diaBtn,
                css.surface,
                selecionado && [styles.diaSelecionado, css.primaryBg],
              ]}
              onPress={() => setDiaSelecionado(dia)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={`Dia ${dia.getDate()} de ${MESES[dia.getMonth()]}`}
            >
              <Text style={[styles.diaLabel, css.textSecondary, selecionado && css.onPrimary]} numberOfLines={1}>
                {DIAS_SEMANA[dia.getDay()]}
              </Text>
              <Text style={[styles.diaNumero, css.text, selecionado && css.onPrimary]} numberOfLines={1}>
                {dia.getDate()}
              </Text>
              <View style={[styles.marcador, temAtendimento(dia) && styles.marcadorAtivo]} />
              {ehHoje ? <View style={[styles.hojeDot, css.primaryBg]} /> : null}
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + spacing.xxxl }]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={[styles.sectionTitle, css.text, css.fontHeadline]} numberOfLines={1}>
          {atendimentos.length} atendimento(s) · {diaSelecionado.getDate()} de {MESES[diaSelecionado.getMonth()]}
        </Text>

        {atendimentos.length === 0 ? (
          <Card style={[styles.emptyCard, css.cardTint, css.cardBorder]} elevated>
            <CalendarDays size={36} color={theme.colors.primary} />
            <Text style={[styles.emptyTitle, css.text]}>Nenhum atendimento neste dia</Text>
            <Text style={[styles.emptySub, css.textSecondary]}>
              Agende uma sessão para organizar sua rotina. O lembrete aparece
              no seu celular antes do atendimento.
            </Text>
            <Button
              variant="primary"
              onPress={() => router.push('/agenda/new')}
              style={styles.emptyBtn}
              iconLeft={<Plus size={16} color={theme.colors.onPrimary} />}
              accessibilityLabel="Agendar sessão"
            >
              Agendar sessão
            </Button>
          </Card>
        ) : (
          <View style={styles.lista}>
            {atendimentos.map((a) => {
              const paciente = db.patients.find((p) => p.id === a.patientId);
              const inicio = new Date(a.startsAt);
              return (
                <TouchableOpacity
                  key={a.id}
                  style={[styles.item, css.cardTint, css.cardBorder]}
                  onPress={() => router.push(`/agenda/${a.id}`)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={`Atendimento das ${String(inicio.getHours()).padStart(2, '0')}:${String(inicio.getMinutes()).padStart(2, '0')} com ${paciente?.name ?? 'paciente'}`}
                >
                  <View style={[styles.horaBox, css.primarySoft]}>
                    <Text style={[styles.hora, css.primary]} numberOfLines={1}>
                      {String(inicio.getHours()).padStart(2, '0')}:{String(inicio.getMinutes()).padStart(2, '0')}
                    </Text>
                  </View>
                  <View style={styles.itemInfo}>
                    <Text style={[styles.itemNome, css.text]} numberOfLines={1} ellipsizeMode="tail">
                      {paciente?.name ?? 'Paciente removido'}
                    </Text>
                    <Text style={[styles.itemMeta, css.textSecondary]} numberOfLines={1} ellipsizeMode="tail">
                      <Clock size={12} color={theme.colors.textSecondary} /> {a.durationMin} min · {a.level === 'atencao' ? 'Atenção' : 'Normal'}
                    </Text>
                  </View>
                  <ChevronRight size={18} color={theme.colors.textSecondary} />
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {(db.appointments ?? []).length > 0 ? (
          <TouchableOpacity
            style={styles.limparBtn}
            onPress={() => {
              Alert.alert(
                'Limpar atendimentos',
                `Deseja excluir todos os ${(db.appointments ?? []).length} atendimento(s) agendado(s)? Isso também cancela os lembretes.`,
                [
                  { text: 'Cancelar', style: 'cancel' },
                  { text: 'Excluir todos', style: 'destructive', onPress: () => clearAppointments() },
                ]
              );
            }}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Limpar todos os atendimentos"
          >
            <Trash2 size={16} color={statusColors.danger} />
            <Text style={[styles.limparTexto, { flexShrink: 1, minWidth: 0 }]} numberOfLines={1}>
              Limpar atendimentos de teste
            </Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderColor: statusColors.border,
  },
  headerIdentity: { flex: 1, minWidth: 0, flexShrink: 1 },
  title: { ...typography.title2 },
  subtitle: { ...typography.caption },
  headerAction: { flexShrink: 0, marginLeft: spacing.sm },
  weekNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  navBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  mes: { ...typography.title2, flexShrink: 1, minWidth: 0, textAlign: 'center', textTransform: 'capitalize' },
  weekRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  diaBtn: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: statusColors.border,
    paddingVertical: spacing.xs,
    minHeight: 64,
  },
  diaSelecionado: { borderColor: 'transparent' },
  diaLabel: { ...typography.caption },
  diaNumero: { ...typography.body, fontWeight: '700' },
  marcador: { width: 4, height: 4, borderRadius: 2, marginTop: 2, backgroundColor: 'transparent' },
  marcadorAtivo: { backgroundColor: statusColors.brand },
  hojeDot: { position: 'absolute', top: 4, right: 6, width: 6, height: 6, borderRadius: 3 },
  scroll: { padding: spacing.xl },
  sectionTitle: { marginBottom: spacing.md },
  emptyCard: { borderRadius: radius.xl, borderWidth: 1, padding: spacing.xxl, alignItems: 'center', gap: spacing.sm },
  emptyTitle: { ...typography.title2, textAlign: 'center' },
  emptySub: { ...typography.bodyRegular, textAlign: 'center' },
  emptyBtn: { marginTop: spacing.sm },
  lista: { gap: spacing.sm },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md,
    minHeight: 44,
  },
  horaBox: { borderRadius: radius.md, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, flexShrink: 0 },
  hora: { ...typography.body, fontWeight: '700' },
  itemInfo: { flex: 1, minWidth: 0, flexShrink: 1 },
  itemNome: { ...typography.body, fontWeight: '700' },
  itemMeta: { ...typography.caption },
  limparBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 44,
    marginTop: spacing.xl,
  },
  limparTexto: { ...typography.label, color: statusColors.danger },
});
