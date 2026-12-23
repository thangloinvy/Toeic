import { AppRecovery } from './components/ui/AppRecovery';
import { installDiagnostics } from './utils/diagnostics';
import { warmTodayScenePreloadFromStorage } from './utils/studentTodaySceneCache';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

installDiagnostics();
warmTodayScenePreloadFromStorage();

if (import.meta.env.PROD && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch(() => {
        // Bỏ qua âm thầm nếu trình duyệt / chế độ riêng tư chặn Service Worker
      });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppRecovery><App /></AppRecovery>
  </StrictMode>
);
