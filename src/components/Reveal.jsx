import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from '../supabaseClient';
import confetti from 'canvas-confetti';
import { useNavigate } from 'react-router-dom';

const Reveal = () => {
    const [participants, setParticipants] = useState([]);
    const [selectedUser, setSelectedUser] = useState('');
    const [pin, setPin] = useState('');
    const [currentUser, setCurrentUser] = useState(null);
    const [match, setMatch] = useState(null);
    const [wishlistEdit, setWishlistEdit] = useState('');

    const [error, setError] = useState('');
    const [revealed, setRevealed] = useState(false);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const navigate = useNavigate();

    useEffect(() => {
        const getUsers = async () => {
            const { data } = await supabase.from('participants').select('id, name').order('name');
            if (data) setParticipants(data);
        };
        getUsers();
    }, []);

    const handleLogin = async (e) => {
        e.preventDefault();
        setError('');
        setLoading(true);

        if (!selectedUser) { setError('Selecciona tu usuario'); setLoading(false); return; }

        const { data: userData } = await supabase
            .from('participants')
            .select('*')
            .eq('id', selectedUser)
            .single();

        if (!userData || userData.pin !== pin) {
            setError('PIN incorrecto. Pídelo al Admin.');
            setLoading(false);
            return;
        }

        setCurrentUser(userData);
        setWishlistEdit(userData.wishlist || '');

        // Check if match exists already
        if (userData.assigned_to) {
            const { data: matchData } = await supabase
                .from('participants')
                .select('*')
                .eq('id', userData.assigned_to)
                .single();
            setMatch(matchData);
        }

        setLoading(false);
    };

    const confirmParticipation = async () => {
        if (wishlistEdit.trim().length < 5) {
            alert('Por favor escribe al menos una sugerencia de regalo.');
            return;
        }
        setSaving(true);
        await supabase.from('participants').update({
            wishlist: wishlistEdit,
            is_confirmed: true
        }).eq('id', currentUser.id);

        setCurrentUser({ ...currentUser, is_confirmed: true, wishlist: wishlistEdit });
        setSaving(false);

        confetti({
            particleCount: 100,
            spread: 70,
            origin: { y: 0.6 },
            colors: ['#2ECC71', '#00A3E0'] // Green + Blue
        });
    };

    const doReveal = () => {
        setRevealed(true);
        confetti({ particleCount: 150, spread: 100, origin: { y: 0.6 } });
    };

    const logout = () => {
        setCurrentUser(null);
        setPin('');
        setSelectedUser('');
    };

    // 1. LOGIN
    if (!currentUser) {
        return (
            <div className="page-center">
                <motion.div className="glass-panel" style={{ maxWidth: '450px' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                    <div className="text-center mb-4">
                        <span style={{ fontSize: '3rem' }}>🔐</span>
                        <h2>Acceso Telcel</h2>
                        <p>Ingresa para confirmar tu asistencia</p>
                    </div>
                    <form onSubmit={handleLogin}>
                        <div className="form-group">
                            <label className="form-label">Soy...</label>
                            <select className="form-input" value={selectedUser} onChange={e => setSelectedUser(e.target.value)} required>
                                <option value="">— Selecciona —</option>
                                {participants.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                            </select>
                        </div>
                        <div className="form-group">
                            <label className="form-label">PIN</label>
                            <input type="password" className="form-input" value={pin} onChange={e => setPin(e.target.value)} placeholder="****" maxLength={4} required />
                        </div>
                        {error && <div className="error-message">{error}</div>}
                        <button className="btn btn-primary w-full mt-lg" disabled={loading}>{loading ? '...' : 'Entrar'}</button>
                        <button type="button" className="btn btn-ghost w-full mt-sm" onClick={() => navigate('/')}>Volver</button>
                    </form>
                </motion.div>
            </div>
        );
    }

    // 2. CONFIRMATION PHASE (Before Draw)
    if (currentUser && !match) {
        return (
            <div className="page-center">
                <motion.div className="glass-panel" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}>
                    {!currentUser.is_confirmed ? (
                        // Not Confirmed Yet
                        <>
                            <div className="text-center">
                                <h2>¡Hola {currentUser.name}! 👋</h2>
                                <p style={{ color: '#FFD700', fontWeight: 'bold' }}>Paso 1: Confirma tu participación</p>
                                <p className="mt-sm">Escribe qué te gustaría recibir. <strong style={{ color: '#00A3E0' }}>El regalo es de $500 MXN exactos</strong> para que sea justo para todos.</p>
                            </div>
                            <div className="divider" />
                            <textarea
                                className="form-input"
                                rows={4}
                                placeholder="Ej. Una botella de vino, chocolates finos, audífonos..."
                                value={wishlistEdit}
                                onChange={e => setWishlistEdit(e.target.value)}
                            />
                            <button className="btn btn-primary w-full mt-lg" onClick={confirmParticipation} disabled={saving}>
                                {saving ? 'Guardando...' : '✅ Confirmar mi asistencia'}
                            </button>
                        </>
                    ) : (
                        // Confirmed, Waiting for Draw - Can still edit
                        <div className="text-center">
                            <span style={{ fontSize: '3rem' }}>✅</span>
                            <h2>¡Estás dentro!</h2>
                            <p style={{ color: '#2ECC71' }}>Ya confirmaste tu participación.</p>
                            <div className="divider" />

                            {/* Editable Wishlist */}
                            <div style={{ textAlign: 'left', marginBottom: '1rem' }}>
                                <label style={{ fontSize: '0.9rem', color: 'var(--text-muted)', marginBottom: '0.5rem', display: 'block' }}>
                                    ✏️ Tu wishlist (puedes editarla):
                                </label>
                                <textarea
                                    className="form-input"
                                    rows={3}
                                    value={wishlistEdit}
                                    onChange={e => setWishlistEdit(e.target.value)}
                                    style={{ marginBottom: '0.5rem' }}
                                />
                                <button
                                    className="btn w-full"
                                    onClick={async () => {
                                        setSaving(true);
                                        await supabase.from('participants').update({ wishlist: wishlistEdit }).eq('id', currentUser.id);
                                        setCurrentUser({ ...currentUser, wishlist: wishlistEdit });
                                        setSaving(false);
                                        alert('✅ Wishlist actualizada');
                                    }}
                                    disabled={saving}
                                    style={{ background: 'rgba(46,204,113,0.2)', border: '1px solid rgba(46,204,113,0.3)' }}
                                >
                                    {saving ? 'Guardando...' : '💾 Guardar cambios'}
                                </button>
                            </div>

                            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '1rem' }}>
                                Espera a que todos confirmen para hacer el sorteo.
                            </p>
                            <button className="btn btn-ghost w-full mt-lg" onClick={logout}>Salir</button>
                        </div>
                    )}
                </motion.div>
            </div>
        );
    }

    // 3. REVEAL PHASE (Draw Done)
    // 3. REVEAL PHASE (Draw Done)
    if (currentUser && match) {
        return (
            <div className="page-center">
                <motion.div className="glass-panel text-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                    {!revealed ? (
                        <>
                            <h2>¡Sorteo Listo! 🎄</h2>
                            <p style={{ fontSize: '0.9rem', marginBottom: '1rem' }}>Tu amigo secreto ha sido asignado.</p>
                            <motion.div
                                style={{
                                    fontSize: 'clamp(6rem, 20vw, 8rem)', // Responsive Size
                                    cursor: 'pointer',
                                    margin: '1rem 0',
                                    lineHeight: 1
                                }}
                                whileHover={{ scale: 1.1, rotate: 10 }}
                                whileTap={{ scale: 0.9 }}
                                onClick={doReveal}
                            >
                                🎁
                            </motion.div>
                            <p className="animate-pulse" style={{ color: 'var(--telcel-accent)' }}>Toca para abrir</p>
                        </>
                    ) : (
                        <>
                            <p>Te toca regalarle a:</p>
                            <h1 style={{
                                fontSize: 'clamp(2rem, 10vw, 3.5rem)', // Responsive Name
                                color: '#00A3E0',
                                margin: '0.5rem 0',
                                lineHeight: 1.2
                            }}>
                                {match.name}
                            </h1>
                            <div className="wishlist-card">
                                <h4>💡 Sus deseos:</h4>
                                <p style={{ fontSize: '0.95rem' }}>{match.wishlist || 'No puso nada... ¡Improvisa!'}</p>
                            </div>

                            <div className="divider" style={{ margin: '1.5rem 0' }} />

                            {/* NEW: Post-Draw Wishlist Edit */}
                            <div style={{ textAlign: 'left', background: 'rgba(0,0,0,0.2)', padding: '1rem', borderRadius: '12px' }}>
                                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>
                                    ✏️ ¿Quieres actualizar TU wishlist?
                                </label>
                                <textarea
                                    className="form-input"
                                    rows={2}
                                    value={wishlistEdit}
                                    onChange={e => setWishlistEdit(e.target.value)}
                                    placeholder="Actualiza tus deseos aquí..."
                                    style={{ fontSize: '0.9rem' }}
                                />
                                <button
                                    className="btn w-full mt-sm"
                                    onClick={async () => {
                                        setSaving(true);
                                        await supabase.from('participants').update({ wishlist: wishlistEdit }).eq('id', currentUser.id);
                                        setCurrentUser({ ...currentUser, wishlist: wishlistEdit });
                                        setSaving(false);
                                        alert('✅ Tu wishlist se actualizó correctamente. Tu Santa Secreto la verá al recargar.');
                                    }}
                                    disabled={saving}
                                    style={{
                                        padding: '0.5rem',
                                        fontSize: '0.85rem',
                                        background: 'rgba(255,255,255,0.1)',
                                        border: '1px solid rgba(255,255,255,0.2)'
                                    }}
                                >
                                    {saving ? 'Guardando...' : '💾 Actualizar Mi Lista'}
                                </button>
                            </div>

                            <button className="btn btn-ghost mt-lg w-full" onClick={logout}>Salir</button>
                        </>
                    )}
                </motion.div>
            </div>
        );
    }

    return null;
};

export default Reveal;
