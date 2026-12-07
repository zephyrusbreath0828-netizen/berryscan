import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { warmUpOpenCv } from './lib/segment';
import { AppProvider } from './state/AppContext';
import { registerServiceWorker } from './lib/pwa';
import './index.css';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <BrowserRouter>
      <AppProvider>
        <App />
      </AppProvider>
    </BrowserRouter>
  </React.StrictMode>,
);

registerServiceWorker();

warmUpOpenCv();
