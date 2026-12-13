import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles.css';
import { Landing } from './Landing';

// Slice 4 replaces this client render with build-time static HTML; the entry stays the
// same so the routing proved in slice 3 does not change under it.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Landing />
  </StrictMode>,
);
