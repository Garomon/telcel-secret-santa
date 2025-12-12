import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { supabase } from '../supabaseClient';
import { useNavigate } from 'react-router-dom';
import confetti from 'canvas-confetti';

const TEAM_ROSTER = [
    "Dafne", "Cecilia", "Benny", "Iram",
    "Alan", "Mau", "Garo", "Uri",
    "Fanny", "Fer", "Deisy", "Bryan"
];

const AdminPanel = () => {
    const [isAuthenticated, setIsAuthenticated] = useState(false);
    const [adminPass, setAdminPass] = useState('');

    const [participants, setParticipants] = useState([]);
    const [loading, setLoading] = useState(false);
    const [showPins, setShowPins] = useState({});
    const [newPersonName, setNewPersonName] = useState('');
    const navigate = useNavigate();

    useEffect(() => {
        if (isAuthenticated) fetchParticipants();
    }, [isAuthenticated]);

    const handleAdminLogin = (e) => {
        e.preventDefault();
        if (adminPass === 'navidad2025') {
            setIsAuthenticated(true);
        } else {
            alert('Contraseña incorrecta');
        }
    };

    const fetchParticipants = async () => {
        const { data } = await supabase
            .from('participants')
            .select('*')
            .order('name', { ascending: true });
        if (data) setParticipants(data);
    };

    const loadTeamRoster = async () => {
        if (!window.confirm('¿Cargar el equipo Telcel oficial? Esto agregará a los 12 miembros.')) return;
        setLoading(true);

        const newUsers = TEAM_ROSTER.map(name => ({
            name,
            pin: Math.floor(1000 + Math.random() * 9000).toString(),
            wishlist: '',
            is_confirmed: false
        }));

        const { error } = await supabase.from('participants').insert(newUsers);
        if (!error) {
            confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
            fetchParticipants();
        }
        setLoading(false);
    };

    const addSinglePerson = async (e) => {
        e.preventDefault();
        if (!newPersonName.trim()) return;

        setLoading(true);
        const newPin = Math.floor(1000 + Math.random() * 9000).toString();
        const { error } = await supabase.from('participants').insert([{
            name: newPersonName,
            pin: newPin,
            wishlist: '',
            is_confirmed: false
        }]);

        if (!error) {
            setNewPersonName('');
            fetchParticipants();
            alert(`Agregado: ${newPersonName}\nPIN: ${newPin}`);
        }
        setLoading(false);
    };

    const runDraw = async () => {
        if (!window.confirm('¿REALIZAR SORTEO?')) return;

        setLoading(true);
        const { data: poolData } = await supabase.from('participants').select('*');

        if (!poolData || poolData.length < 2) {
            alert('Mínimo 2 participantes.');
            setLoading(false);
            return;
        }

        // 1. Shuffle
        const pool = [...poolData];
        for (let i = pool.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [pool[i], pool[j]] = [pool[j], pool[i]];
        }

        // 2. Circular Assignment (A->B, B->C, ... Z->A)
        // GUARANTEED to work for ODD and EVEN numbers. Nobody gets themselves.
        const updates = pool.map((giver, i) => ({
            id: giver.id,
            assigned_to: pool[(i + 1) % pool.length].id
        }));

        await Promise.all(
            updates.map(u =>
                supabase.from('participants').update({ assigned_to: u.assigned_to }).eq('id', u.id)
            )
        );

        confetti({
            particleCount: 200, stars: 100, spread: 360,
            colors: ['#00A3E0', '#FFD700', '#D32F2F', '#FFFFFF']
        });

        alert('¡Sorteo Completado! 🎲\n\nTodos tienen asignado un amigo secreto.');
        fetchParticipants();
        setLoading(false);
    };

    // Improved clearAll function
    const clearAll = async () => {
        if (!window.confirm('🚨 PELIGRO: Esto borrará TODO (usuarios, sorteos, wishlists).\n\n¿Estás 100% seguro?')) return;

        setLoading(true);
        // Fetch all IDs first
        const { data } = await supabase.from('participants').select('id');

        if (data && data.length > 0) {
            const deletePromises = data.map(p => supabase.from('participants').delete().eq('id', p.id));
            await Promise.all(deletePromises);
        }

        await fetchParticipants(); // Ensure UI updates
        setLoading(false);
        alert("🗑️ Base de datos limpiada. Lista vacía.");
    };

    // Reset only the draw (clear assignments AND confirmations, keep users and wishlists)
    const resetDraw = async () => {
        if (!window.confirm('🔄 ¿Reiniciar TODO el proceso?\n\nEsto limpiará:\n• Asignaciones del sorteo\n• Confirmaciones de todos\n\nPero mantiene usuarios y wishlists.')) return;

        setLoading(true);
        const { data } = await supabase.from('participants').select('id');

        if (data && data.length > 0) {
            const resetPromises = data.map(p =>
                supabase.from('participants').update({
                    assigned_to: null,
                    is_confirmed: false
                }).eq('id', p.id)
            );
            await Promise.all(resetPromises);
        }

        await fetchParticipants();
        setLoading(false);
        alert("🔄 ¡Reiniciado! Todos deben confirmar de nuevo.");
    };

    // Quick confirm all (for testing/admin use)
    const confirmAll = async () => {
        if (!window.confirm('✅ ¿Confirmar a TODOS los participantes?')) return;

        setLoading(true);
        const { data } = await supabase.from('participants').select('id');

        if (data && data.length > 0) {
            const confirmPromises = data.map(p =>
                supabase.from('participants').update({ is_confirmed: true }).eq('id', p.id)
            );
            await Promise.all(confirmPromises);
        }

        await fetchParticipants();
        setLoading(false);
        alert("✅ ¡Todos confirmados!");
    };

    // Delete individual participant
    const deleteParticipant = async (id, name) => {
        if (!window.confirm(`🗑️ ¿Eliminar a ${name} del sorteo?`)) return;

        setLoading(true);
        const { error } = await supabase.from('participants').delete().eq('id', id);

        if (error) {
            console.error('Delete error:', error);
            alert('Error al eliminar: ' + error.message);
        } else {
            // Force UI update by filtering locally first
            setParticipants(prev => prev.filter(p => p.id !== id));
        }
        setLoading(false);
    };

    const togglePin = (id) => setShowPins(prev => ({ ...prev, [id]: !prev[id] }));

    // --- RENDERING ---

    if (!isAuthenticated) {
        return (
            <div className="page-center">
                <div className="glass-panel text-center" style={{ maxWidth: '400px' }}>
                    <h2>🔒 Acceso Admin</h2>
                    <form onSubmit={handleAdminLogin} style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1rem' }}>
                        <input
                            type="password"
                            value={adminPass}
                            onChange={e => setAdminPass(e.target.value)}
                            className="form-input"
                            placeholder="Contraseña Maestra"
                            autoFocus
                        />
                        <button className="btn btn-primary">Entrar</button>
                        <button type="button" className="btn btn-ghost" onClick={() => navigate('/')}>Volver</button>
                    </form>
                </div>
            </div>
        );
    }

    const confirmedCount = participants.filter(p => p.is_confirmed).length;
    const totalCount = participants.length;
    const allConfirmed = totalCount > 1 && confirmedCount === totalCount;
    const pendingCount = totalCount - confirmedCount;

    return (
        <div className="page-center">
            <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                style={{ width: '100%', maxWidth: '800px', padding: '1rem' }}
            >
                <div className="glass-panel">
                    {/* Header */}
                    <div className="flex-row justify-between items-center mb-4">
                        <div>
                            <h2 style={{ margin: 0, fontSize: '1.8rem' }}>👑 Admin Panel</h2>
                            <p style={{ fontSize: '0.9rem', color: '#00A3E0' }}>Team Edition</p>
                        </div>
                        <button className="btn btn-ghost" onClick={() => setIsAuthenticated(false)}>Salir</button>
                    </div>

                    <div className="divider" />

                    {/* Stats Bar */}
                    <div className="stats-bar" style={{
                        display: 'flex', gap: '8px', marginBottom: '1.5rem',
                        background: 'rgba(255,255,255,0.05)', padding: '12px', borderRadius: '12px',
                        justifyContent: 'space-around', flexWrap: 'wrap'
                    }}>
                        <div style={{ textAlign: 'center', minWidth: '80px' }}>
                            <span style={{ display: 'block', fontSize: '1.2rem', fontWeight: 'bold' }}>{totalCount}</span>
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Total</span>
                        </div>
                        <div style={{ textAlign: 'center', minWidth: '80px' }}>
                            <span style={{ display: 'block', fontSize: '1.2rem', fontWeight: 'bold', color: allConfirmed ? '#2ECC71' : '#FFD700' }}>
                                {confirmedCount} / {totalCount}
                            </span>
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Listos</span>
                        </div>
                        {pendingCount > 0 && (
                            <div style={{ textAlign: 'center', minWidth: '80px' }}>
                                <span style={{ display: 'block', fontSize: '1.2rem', fontWeight: 'bold', color: '#FF6B6B' }} className="animate-pulse">
                                    {pendingCount}
                                </span>
                                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Esperando...</span>
                            </div>
                        )}
                    </div>

                    {/* Draw Button Block */}
                    <div style={{ padding: '1.5rem', background: 'rgba(0,163,224,0.1)', borderRadius: '12px', marginBottom: '1.5rem', border: '1px solid rgba(0,163,224,0.2)' }}>
                        {participants.some(p => p.assigned_to) ? (
                            // Draw already completed
                            <div style={{ textAlign: 'center' }}>
                                <p style={{ marginBottom: '0.5rem', color: '#2ECC71' }}>🎉 ¡Sorteo Completado!</p>
                                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                                    Todos tienen asignado su amigo secreto.
                                </p>
                            </div>
                        ) : !allConfirmed ? (
                            <div style={{ textAlign: 'center' }}>
                                <p style={{ marginBottom: '0.5rem', color: '#FFD700' }}>⚠️ Esperando confirmación de todos...</p>
                                <button className="btn w-full" disabled style={{ opacity: 0.5, cursor: 'not-allowed' }}>
                                    🔒 Sorteo Bloqueado
                                </button>
                            </div>
                        ) : (
                            <div style={{ textAlign: 'center' }}>
                                <p style={{ marginBottom: '0.5rem', color: '#2ECC71' }}>✅ ¡Todos listos!</p>
                                <button className="btn btn-primary w-full" onClick={runDraw} disabled={loading}>
                                    🎲 LANZAR SORTEO AHORA
                                </button>
                            </div>
                        )}
                    </div>

                    {/* Participant Management */}
                    {participants.length === 0 ? (
                        <div className="text-center p-4" style={{ border: '2px dashed rgba(255,255,255,0.2)', borderRadius: '12px' }}>
                            <p className="mb-4">Tu lista está vacía.</p>
                            <button
                                className="btn"
                                onClick={loadTeamRoster}
                                disabled={loading}
                                style={{ background: 'linear-gradient(135deg, #00A3E0 0%, #0077B5 100%)', color: 'white' }}
                            >
                                📥 Cargar Equipo Telcel (12 personas)
                            </button>
                        </div>
                    ) : (
                        <div style={{
                            marginBottom: '1rem',
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: '0.8rem',
                            background: 'rgba(255,255,255,0.05)',
                            padding: '1rem',
                            borderRadius: '16px',
                            alignItems: 'center'
                        }}>
                            <input
                                type="text"
                                placeholder="Escribe nombre aquí..."
                                value={newPersonName}
                                onChange={e => setNewPersonName(e.target.value)}
                                style={{
                                    flex: '1 1 200px',
                                    padding: '12px 16px',
                                    background: 'rgba(0, 0, 0, 0.3)',
                                    border: '1px solid rgba(255,255,255,0.2)',
                                    borderRadius: '12px',
                                    color: 'white',
                                    fontSize: '1rem',
                                    outline: 'none',
                                    minWidth: '200px'
                                }}
                            />
                            <button
                                className="btn"
                                onClick={addSinglePerson}
                                disabled={loading}
                                style={{
                                    background: '#2ECC71',
                                    color: 'white',
                                    border: 'none',
                                    padding: '12px 24px',
                                    flex: '0 0 auto'
                                }}
                            >
                                ➕ Añadir
                            </button>
                        </div>
                    )}

                    {/* Table */}
                    {participants.length > 0 && (
                        <div style={{ background: 'rgba(0,0,0,0.3)', borderRadius: '12px', overflow: 'hidden' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.9rem' }}>
                                <thead style={{ background: 'rgba(255,255,255,0.05)', color: 'var(--text-muted)' }}>
                                    <tr>
                                        <th style={{ padding: '12px 15px' }}>Nombre</th>
                                        <th style={{ padding: '12px 15px' }}>PIN</th>
                                        <th style={{ padding: '12px 15px', textAlign: 'center' }}>Status</th>
                                        <th style={{ padding: '12px 15px', textAlign: 'center', width: '60px' }}></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {participants.map(p => (
                                        <tr key={p.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                            <td style={{ padding: '12px 15px', fontWeight: '500' }}>{p.name}</td>
                                            <td style={{ padding: '12px 15px' }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                                    <span style={{
                                                        fontFamily: 'monospace',
                                                        color: showPins[p.id] ? '#FFD700' : 'var(--text-muted)',
                                                        minWidth: '50px'
                                                    }}>
                                                        {showPins[p.id] ? p.pin : '••••'}
                                                    </span>
                                                    <button
                                                        onClick={() => togglePin(p.id)}
                                                        style={{ background: 'none', border: 'none', cursor: 'pointer', opacity: 0.7 }}
                                                    >
                                                        {showPins[p.id] ? '🙈' : '👁️'}
                                                    </button>
                                                </div>
                                            </td>
                                            <td style={{ padding: '12px 15px', textAlign: 'center' }}>
                                                {p.is_confirmed ? (
                                                    <span style={{ color: '#2ECC71' }}>✅</span>
                                                ) : (
                                                    <span style={{ color: '#FFD700' }}>⏳</span>
                                                )}
                                            </td>
                                            <td style={{ padding: '12px 15px', textAlign: 'center' }}>
                                                <button
                                                    onClick={() => deleteParticipant(p.id, p.name)}
                                                    style={{
                                                        background: 'none',
                                                        border: 'none',
                                                        cursor: 'pointer',
                                                        fontSize: '1rem',
                                                        opacity: 0.6
                                                    }}
                                                    title="Eliminar"
                                                >
                                                    🗑️
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {/* Admin Actions */}
                    {participants.length > 0 && (
                        <div style={{
                            marginTop: '1.5rem',
                            display: 'flex',
                            gap: '0.8rem',
                            flexWrap: 'wrap',
                            justifyContent: 'center'
                        }}>
                            <button
                                className="btn"
                                onClick={confirmAll}
                                disabled={loading || allConfirmed}
                                style={{
                                    background: 'rgba(46,204,113,0.1)',
                                    border: '1px solid rgba(46,204,113,0.3)',
                                    color: '#2ECC71',
                                    fontSize: '0.85rem'
                                }}
                            >
                                ✅ Confirmar Todos
                            </button>
                            <button
                                className="btn"
                                onClick={resetDraw}
                                disabled={loading}
                                style={{
                                    background: 'rgba(255,215,0,0.1)',
                                    border: '1px solid rgba(255,215,0,0.3)',
                                    color: '#FFD700',
                                    fontSize: '0.85rem'
                                }}
                            >
                                🔄 Reiniciar Sorteo
                            </button>
                        </div>
                    )}
                </div>
            </motion.div>
        </div>
    );
};

export default AdminPanel;
