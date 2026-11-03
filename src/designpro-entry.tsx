/**
 * DesignPro — Standalone entry point
 * Renders the DesignPro hero section as a separate page at /designpro.html
 */
import React from 'react';
import ReactDOM from 'react-dom/client';
import { DesignProHero } from './components/designpro/DesignProHero';
import './index.css';

ReactDOM.createRoot(document.getElementById('designpro-root')!).render(
  <React.StrictMode>
    <DesignProHero />
  </React.StrictMode>
);
