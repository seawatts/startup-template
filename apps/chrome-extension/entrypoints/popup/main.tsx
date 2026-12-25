import { createRoot } from 'react-dom/client';
import { Popup } from './popup';
import './style.css';

// Follow the system's light or dark setting, as the web app does by default.
const dark = window.matchMedia('(prefers-color-scheme: dark)');
const applyTheme = () =>
  document.documentElement.classList.toggle('dark', dark.matches);
applyTheme();
dark.addEventListener('change', applyTheme);

const root = document.getElementById('root');
if (root) createRoot(root).render(<Popup />);
