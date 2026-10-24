import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { registerServiceWorker } from './lib/push';
import { ConsolePage } from './pages/ConsolePage';
import { HomePage } from './pages/HomePage';
import { NotFound } from './pages/NotFound';
import { PatientPage } from './pages/PatientPage';
import { TvPage } from './pages/TvPage';
import './styles.css';

void registerServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/c/:slug" element={<PatientPage />} />
        <Route path="/console" element={<ConsolePage />} />
        <Route path="/tv/:slug" element={<TvPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
