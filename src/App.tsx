import { lazy, useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Gate, RequireAuth } from './components/AdminShell.tsx'
import { PublicShell } from './components/PublicShell.tsx'
import { CataloguePage } from './pages/Catalogue.tsx'
import { ComparePage } from './pages/ComparePage.tsx'
import { InquirePage } from './pages/InquirePage.tsx'
import { LandingPage } from './pages/Landing.tsx'
import { LoginPage } from './pages/LoginPage.tsx'
import { NotFoundPage } from './pages/NotFound.tsx'
import { VehiclePage } from './pages/VehiclePage.tsx'
import { AppProvider } from './store.tsx'

// The workspace loads only after sign-in, so public visitors download just the catalogue.
const AgentPage = lazy(() => import('./pages/admin/Agent.tsx').then((module) => ({ default: module.AgentPage })))
const AutomationsPage = lazy(() => import('./pages/admin/Automations.tsx').then((module) => ({ default: module.AutomationsPage })))
const CrmPage = lazy(() => import('./pages/admin/Crm.tsx').then((module) => ({ default: module.CrmPage })))
const FinancePage = lazy(() => import('./pages/admin/Finance.tsx').then((module) => ({ default: module.FinancePage })))
const InventoryPage = lazy(() => import('./pages/admin/Inventory.tsx').then((module) => ({ default: module.InventoryPage })))
const InvoicesPage = lazy(() => import('./pages/admin/Invoices.tsx').then((module) => ({ default: module.InvoicesPage })))
const OverviewPage = lazy(() => import('./pages/admin/Overview.tsx').then((module) => ({ default: module.OverviewPage })))
const PeoplePage = lazy(() => import('./pages/admin/People.tsx').then((module) => ({ default: module.PeoplePage })))
const DocumentsPage = lazy(() => import('./pages/admin/Records.tsx').then((module) => ({ default: module.DocumentsPage })))
const MarketingPage = lazy(() => import('./pages/admin/Records.tsx').then((module) => ({ default: module.MarketingPage })))
const PartnersPage = lazy(() => import('./pages/admin/Records.tsx').then((module) => ({ default: module.PartnersPage })))
const ProcurementPage = lazy(() => import('./pages/admin/Records.tsx').then((module) => ({ default: module.ProcurementPage })))
const ReportsPage = lazy(() => import('./pages/admin/Reports.tsx').then((module) => ({ default: module.ReportsPage })))
const SalesPage = lazy(() => import('./pages/admin/Sales.tsx').then((module) => ({ default: module.SalesPage })))
const SettingsPage = lazy(() => import('./pages/admin/Settings.tsx').then((module) => ({ default: module.SettingsPage })))
const SocialPage = lazy(() => import('./pages/admin/Social.tsx').then((module) => ({ default: module.SocialPage })))
const TasksPage = lazy(() => import('./pages/admin/Tasks.tsx').then((module) => ({ default: module.TasksPage })))

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <ScrollTop />
        <Routes>
          <Route element={<PublicShell />}>
            <Route index element={<LandingPage />} />
            <Route path="catalogue" element={<CataloguePage />} />
            <Route path="catalogue/:id" element={<VehiclePage />} />
            <Route path="compare" element={<ComparePage />} />
            <Route path="inquire" element={<Navigate to="/inquire/contact" replace />} />
            <Route path="inquire/:kind" element={<InquirePage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
          <Route path="login" element={<LoginPage />} />
          <Route path="app" element={<RequireAuth />}>
            <Route index element={<Navigate to="overview" replace />} />
            <Route path="overview" element={<Gate page="overview"><OverviewPage /></Gate>} />
            <Route path="inventory" element={<Gate page="inventory"><InventoryPage /></Gate>} />
            <Route path="procurement" element={<Gate page="procurement"><ProcurementPage /></Gate>} />
            <Route path="crm" element={<Gate page="crm"><CrmPage /></Gate>} />
            <Route path="sales" element={<Gate page="sales"><SalesPage /></Gate>} />
            <Route path="invoices" element={<Gate page="invoices"><InvoicesPage /></Gate>} />
            <Route path="finance" element={<Gate page="finance"><FinancePage /></Gate>} />
            <Route path="people" element={<Gate page="people"><PeoplePage /></Gate>} />
            <Route path="tasks" element={<Gate page="tasks"><TasksPage /></Gate>} />
            <Route path="automations" element={<Gate page="automations"><AutomationsPage /></Gate>} />
            <Route path="documents" element={<Gate page="documents"><DocumentsPage /></Gate>} />
            <Route path="partners" element={<Gate page="partners"><PartnersPage /></Gate>} />
            <Route path="marketing" element={<Gate page="marketing"><MarketingPage /></Gate>} />
            <Route path="reports" element={<Gate page="reports"><ReportsPage /></Gate>} />
            <Route path="agent" element={<Gate page="agent"><AgentPage /></Gate>} />
            <Route path="social" element={<Gate page="social"><SocialPage /></Gate>} />
            <Route path="settings" element={<Gate page="settings"><SettingsPage /></Gate>} />
            <Route path="*" element={<section className="card"><h1>That workspace page is not here</h1><p className="muted">Use the sidebar to get back to a page your role can open.</p></section>} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AppProvider>
  )
}

function ScrollTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}
