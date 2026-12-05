import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { DesktopOverlayApp } from './components/DesktopOverlayApp';
import { StandbyLockScreenApp } from './components/StandbyLockScreenApp';
import { ControlCenterApp } from './control/ControlCenterApp';
import { DesignGallery } from './dev/DesignGallery';
import './index.css';

const hash = window.location.hash;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {hash === '#overlay' ? (
      <DesktopOverlayApp />
    ) : hash === '#standby' ? (
      <StandbyLockScreenApp />
    ) : hash.startsWith('#control') ? (
      <ControlCenterApp />
    ) : hash === '#gallery' ? (
      <DesignGallery />
    ) : (
      <App />
    )}
  </React.StrictMode>,
);
