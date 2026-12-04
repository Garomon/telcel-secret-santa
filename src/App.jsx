import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { StoreProvider } from './store.jsx';
import { Backdrop, DemoBar, ToastProvider } from './ui.jsx';
import Home from './pages/Home.jsx';
import Admin from './pages/Admin.jsx';
import Fiesta from './pages/Fiesta.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <Backdrop />
        <DemoBar />
        <Routes>
          <Route
            path="/"
            element={
              <StoreProvider>
                <Home />
              </StoreProvider>
            }
          />
          <Route path="/admin" element={<Admin />} />
          <Route path="/fiesta" element={<Fiesta />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </ToastProvider>
    </BrowserRouter>
  );
}
