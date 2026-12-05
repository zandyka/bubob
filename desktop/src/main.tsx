import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { DesktopOverlayApp } from './components/DesktopOverlayApp';
import './index.css';

const isOverlay = window.location.hash === '#overlay';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isOverlay ? <DesktopOverlayApp /> : <App />}
  </React.StrictMode>,
);
