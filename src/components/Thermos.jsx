import { motion } from 'framer-motion';

// El termo del intercambio. `lift` (0 a 1) afloja la tapa mientras se mantiene
// presionado; `open` la bota y suelta el vapor.
export default function Thermos({ open = false, lift = 0, className = '' }) {
  const shake = lift > 0 && !open ? Math.sin(lift * 40) * 2.2 * lift : 0;
  return (
    <svg viewBox="0 0 220 330" className={'thermos ' + className} aria-hidden="true">
      <defs>
        <linearGradient id="thBody" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#7a0f1d" />
          <stop offset="0.3" stopColor="#d22d43" />
          <stop offset="0.62" stopColor="#ab182c" />
          <stop offset="1" stopColor="#560a14" />
        </linearGradient>
        <linearGradient id="thGold" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#a87720" />
          <stop offset="0.38" stopColor="#fdeebf" />
          <stop offset="0.72" stopColor="#e3b04b" />
          <stop offset="1" stopColor="#8f631a" />
        </linearGradient>
        <linearGradient id="thCream" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#e9d9bd" />
          <stop offset="0.35" stopColor="#fffaf0" />
          <stop offset="1" stopColor="#d9c6a4" />
        </linearGradient>
        <radialGradient id="thGlow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffd98a" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ffd98a" stopOpacity="0" />
        </radialGradient>
      </defs>

      <ellipse cx="110" cy="308" rx="66" ry="10" fill="#000" opacity="0.32" />

      {/* luz que sale al destapar */}
      <motion.ellipse
        cx="110"
        cy="70"
        rx="90"
        ry="70"
        fill="url(#thGlow)"
        initial={false}
        animate={{ opacity: open ? 1 : lift * 0.5, scale: open ? 1.15 : 0.7 }}
        transition={{ duration: 0.6 }}
        style={{ transformOrigin: '110px 80px' }}
      />

      {/* asa */}
      <path
        d="M160 134 C200 140 202 222 160 230"
        fill="none"
        stroke="url(#thGold)"
        strokeWidth="11"
        strokeLinecap="round"
      />

      {/* cuerpo */}
      <rect x="62" y="98" width="98" height="204" rx="25" fill="url(#thBody)" />
      <rect x="74" y="114" width="9" height="34" rx="4.5" fill="#fff" opacity="0.26" />
      <rect x="74" y="226" width="9" height="56" rx="4.5" fill="#fff" opacity="0.2" />

      {/* banda */}
      <rect x="62" y="160" width="98" height="56" fill="url(#thCream)" />
      <rect x="62" y="160" width="98" height="4.5" fill="url(#thGold)" />
      <rect x="62" y="211.5" width="98" height="4.5" fill="url(#thGold)" />
      <path
        d="M111 172 l4.9 10.4 11.4 1.5 -8.3 7.9 2.1 11.3 -10.1 -5.5 -10.1 5.5 2.1 -11.3 -8.3 -7.9 11.4 -1.5z"
        fill="url(#thGold)"
      />

      {/* cuello */}
      <rect x="77" y="80" width="68" height="24" rx="7" fill="url(#thGold)" />
      <rect x="84" y="84" width="54" height="5" rx="2.5" fill="#3b0810" opacity={open ? 0.75 : 0} />

      {/* vapor */}
      <g className={'steam' + (open ? ' is-on' : '')}>
        <path d="M92 74 C82 58 102 50 92 32 C86 20 96 12 94 4" />
        <path d="M111 72 C101 54 121 46 111 26 C105 14 115 8 113 -2" />
        <path d="M130 74 C120 58 140 50 130 32 C124 20 134 12 132 4" />
      </g>

      {/* tapa */}
      <motion.g
        initial={false}
        animate={
          open
            ? { y: -120, x: 46, rotate: 38, opacity: 0 }
            : { y: -lift * 9, x: shake, rotate: shake * 0.8, opacity: 1 }
        }
        transition={open ? { duration: 0.7, ease: [0.2, 0.7, 0.2, 1] } : { duration: 0.05 }}
        style={{ transformOrigin: '110px 70px' }}
      >
        <rect x="98" y="24" width="26" height="16" rx="8" fill="url(#thGold)" />
        <rect x="68" y="34" width="86" height="52" rx="17" fill="url(#thBody)" />
        <rect x="68" y="70" width="86" height="8" fill="url(#thGold)" />
        <rect x="79" y="44" width="8" height="20" rx="4" fill="#fff" opacity="0.24" />
      </motion.g>
    </svg>
  );
}
