import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './app/App';
import { boot } from './lib/store';
import { startUpdates } from './lib/update';
import './liquid-bar.css';
import './index.css';

void boot();
startUpdates();
ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
