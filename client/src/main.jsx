import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import 'xterm/css/xterm.css';
import './index.css';
import App from './App.jsx';
import LoginPage from './components/LoginPage.jsx';
import { installAuthFetch, getToken, clearToken } from './auth';

installAuthFetch();
// Apply the saved theme before first paint so the login page matches too.
if (localStorage.getItem('uptrix_theme') === 'dark') document.documentElement.classList.add('dark');

function Root() {
  const [authed, setAuthed] = useState(Boolean(getToken()));

  useEffect(() => {
    const onLogout = () => setAuthed(false);
    window.addEventListener('uptrix:logout', onLogout);
    return () => window.removeEventListener('uptrix:logout', onLogout);
  }, []);

  if (!authed) return <LoginPage onLogin={() => setAuthed(true)} />;
  return <App onLogout={() => { clearToken(); setAuthed(false); }} />;
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
