import React, { useState } from 'react';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Calendar, User } from 'lucide-react-native';

import { AppModal } from './Modal';
import { Input } from './Input';
import { useTheme } from '@/theme/context';
import { useThemeStyles } from '@/theme/hooks';
import { colors as statusColors, radius, spacing, typography } from '@/theme/tokens';
import type {
  Appointment,
  NewAppointment,
  Patient,
  ReminderLevel,
} from '@/context/AppContext';
import { resumoAgendamentos, verificarConflito } from '@/services/appointments';

export interface AppointmentFormValues {
  patientId: string;
  startsAt: Date;
  durationMin: string;
  level: ReminderLevel;
  contactedAt: string;
  notes: string;
}

export interface AppointmentFormModalProps {
  visible: boolean;
  patients: Patient[];
  appointments: Appointment[];
  /** paciente já selecionado ao vir do prontuário (G8) */
  initialPatientId?: string | null;
  onDismiss: () => void;
  onSubmit: (dados: NewAppointment) => void | Promise<void>;
  /** antecedência padrão configurada no Perfil (DP2) */
  defaultReminderMinutes?: number;
}

const MESES = [
  'jan', 'fev', 'mar', 'abr', 'mai', 'jun',
  'jul', 'ago', 'set', 'out', 'nov', 'dez',
];

const formatarHora = (data: Date): string =>
  `${String(data.getHours()).padStart(2, '0')}:${String(data.getMinutes()).padStart(2, '0')}`;

const formatarDataHora = (data: Date): string =>
  `${String(data.getDate()).padStart(2, '0')} ${MESES[data.getMonth()]} ${data.getFullYear()} · ${formatarHora(data)}`;

/** Formata dígitos em HH:MM enquanto o usuário digita (aceita "1650"). */
const formatarHorarioDigitado = (texto: string): string => {
  const digitos = texto.replace(/\D/g, '').slice(0, 4);
  return digitos.length > 2
    ? `${digitos.slice(0, 2)}:${digitos.slice(2)}`
    : digitos;
};

/**
 * Formulário de novo atendimento (G3).
 *
 * - paciente é escolhido por chips (poucos toques, sem dependência nova);
 * - data e hora usam o `DateTimePicker` nativo já adotado em M5 (D4);
 * - validação inline: data passada e sobreposição de horários são bloqueadas
 *   pela regra pura `verificarConflito`.
 */
export function AppointmentFormModal({
  visible,
  patients,
  appointments,
  initialPatientId,
  onDismiss,
  onSubmit,
  defaultReminderMinutes = 5,
}: AppointmentFormModalProps) {
  const { theme } = useTheme();
  const css = useThemeStyles();

  const [patientId, setPatientId] = useState(initialPatientId ?? patients[0]?.id ?? '');
  const [startsAt, setStartsAt] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(14, 0, 0, 0);
    return d;
  });
  /**
   * Texto do horário é estado próprio: se o `value` viesse direto do Date,
   * cada dígito digitado era rejeitado pela validação e o campo travava.
   */
  const [horarioTexto, setHorarioTexto] = useState(() =>
    formatarHora(new Date(Date.now() + 24 * 60 * 60 * 1000))
  );
  const [durationMin, setDurationMin] = useState('50');
  const [level, setLevel] = useState<ReminderLevel>('normal');
  const [contactedAt, setContactedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [picker, setPicker] = useState<'date' | 'time' | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});

  const aoDigitarHorario = (texto: string) => {
    const formatado = formatarHorarioDigitado(texto);
    setHorarioTexto(formatado);
    const digitos = formatado.replace(/\D/g, '');
    if (digitos.length !== 4) return;
    const horas = Number(digitos.slice(0, 2));
    const minutos = Number(digitos.slice(2));
    if (horas > 23 || minutos > 59) return;
    setStartsAt((atual) => {
      const proxima = new Date(atual);
      proxima.setHours(horas, minutos, 0, 0);
      return proxima;
    });
  };

  const handleDateTime = (tipo: 'date' | 'time', data?: Date) => {
    setPicker(null);
    if (!data) return;
    // Captura o tipo ANTES do setState — ler `picker` dentro do updater
    // era um closure frágil quando o picker era fechado no mesmo tick.
    setStartsAt((atual) => {
      const proxima = new Date(atual);
      if (tipo === 'date') {
        proxima.setFullYear(data.getFullYear(), data.getMonth(), data.getDate());
      } else {
        // A data escolhida no campo de data prevalece; só a hora muda.
        proxima.setHours(data.getHours(), data.getMinutes(), 0, 0);
      }
      return proxima;
    });
  };

  const validar = (): boolean => {
    const proximosErros: Record<string, string> = {};
    if (!patientId) {
      proximosErros.patient = 'Selecione um paciente.';
    }
    const minutos = Number(durationMin);
    if (!Number.isFinite(minutos) || minutos < 15 || minutos > 240) {
      proximosErros.duration = 'A duração deve ficar entre 15 e 240 minutos.';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(contactedAt)) {
      proximosErros.contacted = 'Informe a data do contato (AAAA-MM-DD).';
    }
    if (horarioTexto.replace(/\D/g, '').length !== 4) {
      proximosErros.date = 'Informe o horário completo (HH:MM).';
    }
    const agora = new Date();
    const conflito = verificarConflito(appointments, {
      startsAt: startsAt.toISOString(),
      durationMin: minutos,
    }, agora);
    if (conflito.conflita && !proximosErros.date) {
      proximosErros.date =
        conflito.motivo === 'passado'
          ? `O horário ${horarioTexto} já passou (agora são ${formatarHora(agora)}). Escolha um momento futuro.`
          : conflito.conflitoEm
            ? `Já existe um atendimento às ${new Date(conflito.conflitoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}. Escolha outro horário.`
            : 'Já existe um atendimento nesse horário. Escolha outro.';
      // diagnóstico: mostra TODOS os agendamentos ativos (sem nomes)
      if (conflito.motivo === 'conflito') {
        proximosErros.date += ` Agendados: ${resumoAgendamentos(appointments)}.`;
      }
    }
    setErros(proximosErros);
    return Object.keys(proximosErros).length === 0;
  };

  const handleSubmit = async () => {
    if (!validar()) return;
    await onSubmit({
      patientId,
      startsAt: startsAt.toISOString(),
      // ISO com offset preserva o instante; o fuso fica registrado à parte (R13)
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo',
      durationMin: Number(durationMin),
      level,
      contactedAt: contactedAt ? new Date(`${contactedAt}T12:00:00`).toISOString() : undefined,
      notes: notes.trim() || undefined,
      reminderMinutesBefore: defaultReminderMinutes,
    });
  };

  return (
    <AppModal
      visible={visible}
      onDismiss={onDismiss}
      title="Dados do atendimento"
      confirmTitle="Agendar atendimento"
      confirmLoading={false}
      onConfirm={handleSubmit}
      backdropPressToClose={false}
    >
      <Text style={[styles.label, css.textSecondary]}>Paciente</Text>
      {erros.patient ? <Text style={styles.erro}>{erros.patient}</Text> : null}
      <View style={styles.patientChips}>
        {patients.length === 0 ? (
          <Text style={[styles.semPacientes, css.textSecondary]}>
            Cadastre um paciente antes de agendar.
          </Text>
        ) : (
          patients.map((p) => (
            <TouchableOpacity
              key={p.id}
              style={[
                styles.chip,
                css.surface,
                patientId === p.id && [styles.chipAtivo, css.primaryBg],
              ]}
              onPress={() => setPatientId(p.id)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={`Selecionar paciente ${p.name}`}
            >
              <User
                size={14}
                color={patientId === p.id ? theme.colors.onPrimary : theme.colors.primary}
              />
              <Text
                style={[
                  styles.chipText,
                  css.text,
                  patientId === p.id && [styles.chipTextAtivo, css.onPrimary],
                ]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {p.name}
              </Text>
            </TouchableOpacity>
          ))
        )}
      </View>

      <Text style={[styles.label, css.textSecondary]}>Data e horário</Text>
      <TouchableOpacity
        style={[styles.pickerInput, css.surfaceInner]}
        onPress={() => setPicker('date')}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel="Selecionar data do atendimento"
      >
        <Calendar size={16} color={theme.colors.primary} />
        <Text style={[styles.pickerText, css.text]} numberOfLines={1}>
          {formatarDataHora(startsAt)}
        </Text>
      </TouchableOpacity>
      <Input
        label="Horário (HH:MM)"
        placeholder="16:50"
        keyboardType="numeric"
        value={horarioTexto}
        onChangeText={aoDigitarHorario}
        error={!!erros.date}
        accessibilityLabel="Horário do atendimento"
      />
      <Text style={[styles.selecionado, css.textSecondary]} numberOfLines={2}>
        Selecionado: {formatarDataHora(startsAt)}
      </Text>
      <Text style={[styles.selecionado, css.textSecondary]} numberOfLines={2}>
        Agora são {formatarHora(new Date())} · {appointments.length} atendimento(s) agendado(s).
      </Text>
      {erros.date ? <Text style={styles.erro}>{erros.date}</Text> : null}

      {picker === 'date' && (
        <DateTimePicker
          value={startsAt}
          mode="date"
          display="default"
          onChange={(_, data?: Date) => handleDateTime('date', data)}
          minimumDate={new Date()}
        />
      )}
      <Input
        label="Duração (minutos)"
        placeholder="50"
        keyboardType="numeric"
        value={durationMin}
        onChangeText={setDurationMin}
        error={!!erros.duration}
        errorText={erros.duration}
        accessibilityLabel="Duração do atendimento em minutos"
      />

      <Text style={[styles.label, css.textSecondary]}>Tipo de lembrete</Text>
      <View style={styles.niveis}>
        {(['normal', 'atencao'] as ReminderLevel[]).map((nivel) => (
          <TouchableOpacity
            key={nivel}
            style={[
              styles.nivelBtn,
              css.surface,
              level === nivel && [styles.nivelAtivo, css.primaryBg],
            ]}
            onPress={() => setLevel(nivel)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`Nível ${nivel === 'normal' ? 'normal' : 'atenção'}`}
          >
            <Text
              style={[
                styles.nivelText,
                css.text,
                level === nivel && [styles.nivelTextAtivo, css.onPrimary],
              ]}
              numberOfLines={1}
            >
              {nivel === 'normal' ? 'Normal' : 'Atenção'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <Input
        label="Data que o paciente entrou em contato"
        placeholder="AAAA-MM-DD"
        keyboardType="numeric"
        value={contactedAt}
        onChangeText={setContactedAt}
        error={!!erros.contacted}
        errorText={erros.contacted}
        accessibilityLabel="Data de contato do paciente"
      />

      <Input
        label="Observação (opcional)"
        placeholder="Anotação curta — não substitui o prontuário"
        value={notes}
        onChangeText={setNotes}
        multiline
        numberOfLines={2}
        accessibilityLabel="Observação do atendimento"
      />
    </AppModal>
  );
}

const styles = StyleSheet.create({
  label: { ...typography.label, marginBottom: spacing.xs },
  erro: { ...typography.caption, color: statusColors.danger, marginBottom: spacing.xs },
  selecionado: { ...typography.caption, marginBottom: spacing.xs },
  semPacientes: { ...typography.bodyRegular },
  patientChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.md },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: statusColors.border,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    minHeight: 44,
    maxWidth: '100%',
    flexShrink: 1,
  },
  chipAtivo: { borderColor: 'transparent' },
  chipText: { ...typography.bodyRegular, flexShrink: 1, minWidth: 0 },
  chipTextAtivo: { fontWeight: '700' },
  pickerInput: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: statusColors.border,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.xs,
  },
  pickerText: { ...typography.bodyRegular, flex: 1, minWidth: 0 },
  niveis: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  nivelBtn: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: statusColors.border,
  },
  nivelAtivo: { borderColor: 'transparent' },
  nivelText: { ...typography.bodyRegular, flexShrink: 1, minWidth: 0 },
  nivelTextAtivo: { fontWeight: '700' },
});
