import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { DesktopOverlayApp } from './components/DesktopOverlayApp';
import { StandbyLockScreenApp } from './components/StandbyLockScreenApp';
import { CommandBarApp } from './command/CommandBarApp';
import { PrivacyCurtainApp } from './command/PrivacyCurtainApp';
import { ControlCenterApp } from './control/ControlCenterApp';
import { DesignGallery } from './dev/DesignGallery';
import { StandbyGallery } from './standby/StandbyGallery';
import '@fontsource-variable/nunito';
import '@fontsource-variable/fraunces/full.css';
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
    ) : hash === '#command' ? (
      <CommandBarApp />
    ) : hash === '#privacy' ? (
      <PrivacyCurtainApp />
    ) : hash === '#standby-gallery' ? (
      <StandbyGallery />
    ) : (
      <App />
    )}
  </React.StrictMode>,
);
