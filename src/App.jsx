import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Welcome from './components/Welcome';
import AdminPanel from './components/AdminPanel';
import Reveal from './components/Reveal';
import EventPage from './components/EventPage';
import Snowfall from './components/Snowfall';
import Footer from './components/Footer';
import './index.css';

function App() {
  return (
    <Router>
      <Snowfall />
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <Routes>
          <Route path="/" element={<Welcome />} />
          <Route path="/evento" element={<EventPage />} />
          <Route path="/admin" element={<AdminPanel />} />
          <Route path="/reveal" element={<Reveal />} />
        </Routes>
        <Footer />
      </div>
    </Router>
  );
}

export default App;
