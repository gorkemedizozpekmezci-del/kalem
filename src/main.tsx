import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import './index.css';
import { focusClickedButtons } from './ui/focus';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

focusClickedButtons();
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
