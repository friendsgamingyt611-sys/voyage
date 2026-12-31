import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './styles/skeleton.css';
import './styles/description.css';
import './styles/channelBar.css';
import './styles/channelPage.css';
import './styles/filters.css';
import './styles/comments.css';
import './styles/settings.css';
import './styles/player.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
