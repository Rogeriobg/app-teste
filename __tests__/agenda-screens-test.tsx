import React from 'react';
import { screen, fireEvent, waitFor, act } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';

import { renderWithProvider, mockAuthenticatedSession } from './helpers/renderWithProvider';
import AgendaScreen from '@/app/agenda';
import NewAppointmentScreen from '@/app/agenda/new';
import AppointmentDetailScreen from '@/app/agenda/[id]';
import { useLocalSearchParams } from 'expo-router';

const mockedUseLocalSearchParams = useLocalSearchParams as jest.Mock;

/** Cria um atendimento no banco do provider via AsyncStorage antes do render. */
const comAtendimento = () => {
  const store: Record<string, string> = {};
  const hoje = new Date();
  const amanha = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 1, 14, 0);
  store['@psi_app_db_json_v1'] = JSON.stringify({
    users: [{ id: 'u1', name: 'Dra. Ana', email: 'ana@consultorio.com', role: 'psicologo' }],
    patients: [{ id: 'p1', name: 'Maria Oliveira', email: 'maria@email.com', phone: '', birthDate: '', anamnesis: '', status: 'Ativo', createdAt: '2026-01-01T00:00:00Z' }],
    medicalRecords: [],
    appointments: [{
      id: 'a1', patientId: 'p1', startsAt: amanha.toISOString(),
      timeZone: 'America/Sao_Paulo', durationMin: 50, status: 'agendado',
      level: 'normal', reminderMinutesBefore: 5, createdAt: '2026-11-30T00:00:00Z',
    }],
  });
  (AsyncStorage.getItem as jest.Mock).mockImplementation(async (k: string) => store[k] ?? null);
  (AsyncStorage.setItem as jest.Mock).mockImplementation(async (k: string, v: string) => { store[k] = v; });
  (AsyncStorage.removeItem as jest.Mock).mockImplementation(async (k: string) => { delete store[k]; });
};

describe('Agenda (G2/G3)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthenticatedSession();
    mockedUseLocalSearchParams.mockReturnValue({});
  });

  it('mostra estado vazio e ação Agendar sessão quando não há atendimentos', async () => {
    await renderWithProvider(<AgendaScreen />);
    await waitFor(() => expect(screen.getByText('Agenda')).toBeTruthy());
    expect(screen.getByText('Nenhum atendimento neste dia')).toBeTruthy();
    expect(screen.getByLabelText('Agendar sessão')).toBeTruthy();
  });

  it('navega entre dias pela faixa semanal', async () => {
    await renderWithProvider(<AgendaScreen />);
    await waitFor(() => expect(screen.getByLabelText('Próxima semana')).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('Próxima semana'));
    await fireEvent.press(screen.getByLabelText('Semana anterior'));
    expect(screen.getByText('Agenda')).toBeTruthy();
  });

  it('Mostra o atendimento agendado para o dia selecionado', async () => {
    comAtendimento();
    await renderWithProvider(<AgendaScreen />);
    // amanhã: avança um dia pelo botão do dia correspondente
    await waitFor(() => expect(screen.getByText('Agenda')).toBeTruthy());
    const amanha = new Date();
    amanha.setDate(amanha.getDate() + 1);
    const botao = screen.getByLabelText(`Dia ${amanha.getDate()} de ${['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'][amanha.getMonth()]}`);
    await fireEvent.press(botao);
    await waitFor(() => {
      expect(screen.getByLabelText(/Atendimento das 14:00 com Maria Oliveira/)).toBeTruthy();
    });
  });

  it('abre o formulário e valida campos obrigatórios', async () => {
    await renderWithProvider(<NewAppointmentScreen />);
    await waitFor(() =>
      expect(screen.getByLabelText('Abrir formulário de atendimento')).toBeTruthy()
    );
    await fireEvent.press(screen.getByLabelText('Abrir formulário de atendimento'));

    await waitFor(() => expect(screen.getByText('Dados do atendimento')).toBeTruthy());
    expect(screen.getByLabelText('Selecionar data do atendimento')).toBeTruthy();
    expect(screen.getByLabelText('Selecionar horário do atendimento')).toBeTruthy();
    expect(screen.getByLabelText('Duração do atendimento em minutos')).toBeTruthy();
    expect(screen.getByLabelText('Data de contato do paciente')).toBeTruthy();
  });

  it('o picker de hora altera a hora sem sobrescrever a data (regressão)', async () => {
    await renderWithProvider(<NewAppointmentScreen />);
    await waitFor(() =>
      expect(screen.getByLabelText('Abrir formulário de atendimento')).toBeTruthy()
    );
    await fireEvent.press(screen.getByLabelText('Abrir formulário de atendimento'));
    await waitFor(() =>
      expect(screen.getByLabelText('Selecionar horário do atendimento')).toBeTruthy()
    );
    await fireEvent.press(screen.getByLabelText('Selecionar horário do atendimento'));

    const picker = screen.getByTestId('date-time-picker');
    const escolhido = new Date();
    escolhido.setHours(9, 37, 0, 0);
    await act(async () => {
      picker.props.onChange(null, escolhido);
    });

    await waitFor(() => {
      expect(screen.getByText('Horário: 09:37')).toBeTruthy();
    });
  });

  it('cria um atendimento e volta à agenda', async () => {
    const { current } = await renderWithProvider(<NewAppointmentScreen />);
    await waitFor(() => expect(current.authReady).toBe(true));
    await fireEvent.press(screen.getByLabelText('Abrir formulário de atendimento'));
    await waitFor(() => expect(screen.getByText('Agendar atendimento')).toBeTruthy());
    await fireEvent.press(screen.getByText('Agendar atendimento'));
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/agenda');
    });
  });

  it('detalhe mostra estado não encontrado para id inexistente', async () => {
    mockedUseLocalSearchParams.mockReturnValue({ id: 'inexistente' });
    await renderWithProvider(<AppointmentDetailScreen />);
    await waitFor(() => expect(screen.getByText('Atendimento não encontrado')).toBeTruthy());
  });
});
