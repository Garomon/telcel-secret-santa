import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';

const Welcome = () => {
    const navigate = useNavigate();

    return (
        <div className="page-center">
            <motion.div className="page-container glass-panel text-center">
                <motion.img
                    src="/renato.png"
                    alt="Renato - Mascota Telcel"
                    animate={{ y: [0, -10, 0] }}
                    transition={{ repeat: Infinity, duration: 3, ease: "easeInOut" }}
                    style={{ width: '100px', height: 'auto', marginBottom: '1rem' }}
                />

                <h1 style={{ marginBottom: '0.5rem' }}>Telcel Secret Santa</h1>
                <p style={{ color: 'var(--telcel-accent)', fontWeight: '600' }}>Data & MarTech</p>

                <div className="divider" />

                <p style={{ marginBottom: '0.5rem', color: 'var(--text-secondary)' }}>
                    Intercambio navideño del equipo
                </p>
                <p style={{
                    marginBottom: '1.5rem',
                    color: '#FFD700',
                    fontWeight: 'bold',
                    fontSize: '1.1rem'
                }}>
                    Regalo: $500 MXN exactos
                </p>

                <div className="flex-col gap-md">
                    {/* Main CTA - Event Page */}
                    <button
                        className="btn btn-primary w-full"
                        onClick={() => navigate('/evento')}
                        style={{ fontSize: '1.1rem', padding: '1rem' }}
                    >
                        🎄 Ver Estado del Evento
                    </button>

                    {/* Member Login */}
                    <button
                        className="btn w-full"
                        onClick={() => navigate('/reveal')}
                        style={{
                            background: 'rgba(255,255,255,0.1)',
                            border: '1px solid rgba(255,255,255,0.2)'
                        }}
                    >
                        🔑 Entrar con mi PIN
                    </button>

                    {/* Admin - smaller and subtle */}
                    <button
                        className="btn btn-ghost"
                        onClick={() => navigate('/admin')}
                        style={{ fontSize: '0.8rem', opacity: 0.5, marginTop: '0.5rem' }}
                    >
                        ⚙️ Admin
                    </button>
                </div>
            </motion.div>
        </div>
    );
};

export default Welcome;
