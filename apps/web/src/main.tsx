import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { RouteMeta } from './components/RouteMeta';
import { registerServiceWorker } from './lib/push';
import { HomePage } from './pages/HomePage';
import { NotFound } from './pages/NotFound';
import { PatientPage } from './pages/PatientPage';
import './styles.css';

// Only the patient pages ship in the main bundle; staff screens load on their own.
const ClinicsPage = lazy(() => import('./pages/ClinicsPage'));
const ConsolePage = lazy(() => import('./pages/ConsolePage').then((m) => ({ default: m.ConsolePage })));
const TvPage = lazy(() => import('./pages/TvPage').then((m) => ({ default: m.TvPage })));

void registerServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/clinics" element={<Suspense><ClinicsPage /></Suspense>} />
        <Route path="/c/:slug" element={<PatientPage />} />
        <Route path="/console" element={<Suspense><ConsolePage /></Suspense>} />
        <Route path="/tv/:slug" element={<Suspense><TvPage /></Suspense>} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      <RouteMeta />
    </BrowserRouter>
  </StrictMode>,
);
