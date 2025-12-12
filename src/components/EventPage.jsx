import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { supabase } from '../supabaseClient';
import confetti from 'canvas-confetti';

const EventPage = () => {
    const [participants, setParticipants] = useState([]);
    const [loading, setLoading] = useState(true);
    const [drawComplete, setDrawComplete] = useState(false);

    useEffect(() => {
        fetchParticipants();

        // Real-time subscription for live updates
        const channel = supabase
            .channel('participants-changes')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'participants' }, () => {
                fetchParticipants();
            })
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, []);

    const fetchParticipants = async () => {
        const { data } = await supabase
            .from('participants')
            .select('*')
            .order('name', { ascending: true });

        if (data) {
            setParticipants(data);
            // Check if draw already happened
            const hasAssignments = data.some(p => p.assigned_to);
            setDrawComplete(hasAssignments);
        }
        setLoading(false);
    };

    const runDraw = async () => {
        if (!window.confirm('🎲 ¿REALIZAR EL SORTEO?\n\n¡Esto asignará a todos su amigo secreto!')) return;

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
        const updates = pool.map((giver, i) => ({
            id: giver.id,
            assigned_to: pool[(i + 1) % pool.length].id
        }));

        await Promise.all(
            updates.map(u =>
                supabase.from('participants').update({ assigned_to: u.assigned_to }).eq('id', u.id)
            )
        );

        // CONFETTI EXPLOSION! 🎉
        const duration = 5 * 1000;
        const animationEnd = Date.now() + duration;
        const defaults = { startVelocity: 30, spread: 360, ticks: 60, zIndex: 9999 };

        function randomInRange(min, max) {
            return Math.random() * (max - min) + min;
        }

        const interval = setInterval(function () {
            const timeLeft = animationEnd - Date.now();
            if (timeLeft <= 0) return clearInterval(interval);

            const particleCount = 100 * (timeLeft / duration);
            confetti({ ...defaults, particleCount, origin: { x: randomInRange(0.1, 0.3), y: Math.random() - 0.2 }, colors: ['#00A3E0', '#FFD700', '#D32F2F', '#FFFFFF'] });
            confetti({ ...defaults, particleCount, origin: { x: randomInRange(0.7, 0.9), y: Math.random() - 0.2 }, colors: ['#00A3E0', '#FFD700', '#D32F2F', '#FFFFFF'] });
        }, 250);

        setDrawComplete(true);
        fetchParticipants();
        setLoading(false);
    };

    const confirmedCount = participants.filter(p => p.is_confirmed).length;
    const totalCount = participants.length;
    const allConfirmed = totalCount > 1 && confirmedCount === totalCount;
    const pendingCount = totalCount - confirmedCount;

    if (loading && participants.length === 0) {
        return (
            <div className="page-center">
                <div className="spinner" style={{ width: '60px', height: '60px' }} />
            </div>
        );
    }

    // DRAW COMPLETE STATE
    if (drawComplete) {
        return (
            <div className="page-center">
                <motion.div
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="glass-panel text-center"
                    style={{ maxWidth: '500px' }}
                >
                    <div style={{ fontSize: '6rem', marginBottom: '1rem' }}>🎉</div>
                    <h1 style={{ fontSize: '2rem', marginBottom: '0.5rem', background: 'linear-gradient(135deg, #FFD700, #00A3E0)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
                        ¡Sorteo Completado!
                    </h1>
                    <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>
                        Todos tienen asignado su amigo secreto.
                    </p>
                    <div style={{ background: 'rgba(46,204,113,0.1)', padding: '1rem', borderRadius: '12px', border: '1px solid rgba(46,204,113,0.3)' }}>
                        <p style={{ fontSize: '1.1rem', color: '#2ECC71' }}>
                            📱 Entra a tu cuenta para ver a quién te tocó regalarle
                        </p>
                    </div>
                    <a href="/reveal" className="btn btn-primary" style={{ marginTop: '1.5rem', display: 'inline-block' }}>
                        Ver mi amigo secreto →
                    </a>
                </motion.div>
            </div>
        );
    }

    // WAITING STATE
    return (
        <div className="page-center">
            <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                style={{ width: '100%', maxWidth: '600px', padding: '1rem' }}
            >
                <div className="glass-panel">
                    {/* Header with Renato */}
                    <div className="text-center" style={{ marginBottom: '2rem' }}>
                        <img
                            src="/renato.png"
                            alt="Renato - Mascota Telcel"
                            style={{
                                width: '120px',
                                height: 'auto',
                                marginBottom: '1rem',
                                filter: 'drop-shadow(0 4px 20px rgba(0,163,224,0.3))'
                            }}
                        />
                        <h1 style={{
                            fontSize: 'clamp(1.5rem, 5vw, 2rem)',
                            background: 'linear-gradient(135deg, #FFD700, #00A3E0)',
                            WebkitBackgroundClip: 'text',
                            WebkitTextFillColor: 'transparent',
                            marginBottom: '0.5rem'
                        }}>
                            Secret Santa Telcel
                        </h1>
                        <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                            Intercambio de regalos • <strong style={{ color: '#FFD700' }}>$500 MXN exactos</strong>
                        </p>
                    </div>

                    {/* Progress Bar */}
                    <div style={{ marginBottom: '2rem' }}>
                        <div style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            marginBottom: '0.5rem',
                            fontSize: '0.9rem'
                        }}>
                            <span style={{ color: 'var(--text-secondary)' }}>Confirmaciones</span>
                            <span style={{
                                color: allConfirmed ? '#2ECC71' : '#FFD700',
                                fontWeight: 'bold'
                            }}>
                                {confirmedCount} / {totalCount}
                            </span>
                        </div>
                        <div style={{
                            background: 'rgba(255,255,255,0.1)',
                            height: '12px',
                            borderRadius: '6px',
                            overflow: 'hidden'
                        }}>
                            <motion.div
                                initial={{ width: 0 }}
                                animate={{ width: `${(confirmedCount / totalCount) * 100}%` }}
                                transition={{ duration: 0.5 }}
                                style={{
                                    height: '100%',
                                    background: allConfirmed
                                        ? 'linear-gradient(90deg, #2ECC71, #27AE60)'
                                        : 'linear-gradient(90deg, #FFD700, #FFA500)',
                                    borderRadius: '6px'
                                }}
                            />
                        </div>
                    </div>

                    {/* Participant List */}
                    <div style={{ marginBottom: '2rem' }}>
                        <h3 style={{ fontSize: '1rem', marginBottom: '1rem', color: 'var(--text-secondary)' }}>
                            Estado del equipo:
                        </h3>
                        <div style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
                            gap: '0.8rem'
                        }}>
                            {participants.map(p => (
                                <motion.div
                                    key={p.id}
                                    initial={{ opacity: 0, scale: 0.9 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    style={{
                                        background: p.is_confirmed
                                            ? 'rgba(46,204,113,0.1)'
                                            : 'rgba(255,215,0,0.1)',
                                        border: `1px solid ${p.is_confirmed ? 'rgba(46,204,113,0.3)' : 'rgba(255,215,0,0.3)'}`,
                                        borderRadius: '12px',
                                        padding: '1rem',
                                        textAlign: 'center'
                                    }}
                                >
                                    <div style={{ fontSize: '1.5rem', marginBottom: '0.3rem' }}>
                                        {p.is_confirmed ? '✅' : '⏳'}
                                    </div>
                                    <div style={{
                                        fontSize: '0.9rem',
                                        fontWeight: '500',
                                        color: p.is_confirmed ? '#2ECC71' : '#FFD700'
                                    }}>
                                        {p.name}
                                    </div>
                                </motion.div>
                            ))}
                        </div>
                    </div>

                    {/* Draw Button */}
                    <div style={{
                        padding: '1.5rem',
                        background: allConfirmed ? 'rgba(46,204,113,0.1)' : 'rgba(255,215,0,0.1)',
                        borderRadius: '16px',
                        border: `1px solid ${allConfirmed ? 'rgba(46,204,113,0.3)' : 'rgba(255,215,0,0.3)'}`
                    }}>
                        {!allConfirmed ? (
                            <div className="text-center">
                                <p style={{ marginBottom: '1rem', color: '#FFD700', fontSize: '1.1rem' }}>
                                    ⏳ Esperando a {pendingCount} persona{pendingCount > 1 ? 's' : ''}...
                                </p>
                                <button
                                    className="btn w-full"
                                    disabled
                                    style={{
                                        opacity: 0.5,
                                        cursor: 'not-allowed',
                                        padding: '1rem',
                                        fontSize: '1.1rem'
                                    }}
                                >
                                    🔒 Sorteo Bloqueado
                                </button>
                            </div>
                        ) : (
                            <div className="text-center">
                                <p style={{ marginBottom: '1rem', color: '#2ECC71', fontSize: '1.1rem' }}>
                                    ✅ ¡Todos confirmados! ¡Listos para sortear!
                                </p>
                                <motion.button
                                    whileHover={{ scale: 1.02 }}
                                    whileTap={{ scale: 0.98 }}
                                    className="btn btn-primary w-full"
                                    onClick={runDraw}
                                    disabled={loading}
                                    style={{
                                        padding: '1.2rem',
                                        fontSize: '1.3rem',
                                        fontWeight: 'bold'
                                    }}
                                >
                                    🎲 ¡REALIZAR SORTEO!
                                </motion.button>
                            </div>
                        )}
                    </div>
                </div>
            </motion.div>
        </div>
    );
};

export default EventPage;
