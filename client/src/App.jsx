// Rotas do sistema. A ordem de entrada é: senha da equipe (se ligada) → primeiro cadastro → "Quem está usando?".
import { Navigate, Route, Routes } from 'react-router-dom';
import { useApp } from './context/AppContext';
import Layout from './components/Layout';
import { GateScreen, MemberPicker, WelcomeScreen } from './components/Onboarding';
import { Loading } from './components/ui';
import Dashboard from './pages/Dashboard';
import Projects from './pages/Projects';
import ProjectDetail from './pages/ProjectDetail';
import Kanban from './pages/Kanban';
import CalendarPage from './pages/CalendarPage';
import Clients from './pages/Clients';
import ClientDetail from './pages/ClientDetail';
import Finance from './pages/Finance';
import Chat from './pages/Chat';
import ServicePage from './pages/ServicePage';
import ServicesAdmin from './pages/ServicesAdmin';
import Team from './pages/Team';
import Templates from './pages/Templates';
import History from './pages/History';
import Search from './pages/Search';

export default function App() {
  const { gate, membersLoaded, activeMembers, member } = useApp();
  if (!gate.checked) return <Loading />;
  if (gate.enabled && !gate.ok) return <GateScreen />;
  if (!membersLoaded) return <Loading />;
  if (!activeMembers.length) return <WelcomeScreen />;

  return (
    <>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="projetos" element={<Projects />} />
          <Route path="projetos/:id" element={<ProjectDetail />} />
          <Route path="kanban" element={<Kanban />} />
          <Route path="calendario" element={<CalendarPage />} />
          <Route path="clientes" element={<Clients />} />
          <Route path="clientes/:id" element={<ClientDetail />} />
          <Route path="financeiro" element={<Finance />} />
          <Route path="chat" element={<Chat />} />
          <Route path="chat/:channelId" element={<Chat />} />
          <Route path="servicos" element={<ServicesAdmin />} />
          <Route path="servicos/:slug" element={<ServicePage />} />
          <Route path="equipe" element={<Team />} />
          <Route path="modelos" element={<Templates />} />
          <Route path="historico" element={<History />} />
          <Route path="busca" element={<Search />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      {!member && <MemberPicker />}
    </>
  );
}
