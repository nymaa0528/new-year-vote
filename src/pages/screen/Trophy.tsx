/** Зурсан алтан цом */
export function Trophy({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 200 640" aria-hidden="true">
      <defs>
        {/* Гялалзсан алт: хоёр захдаа бараан, зүүн талдаа гэрэл тусна */}
        <linearGradient id="trophy-gold" x1="0" x2="1">
          <stop offset="0" stopColor="#4f3406"/><stop offset=".16" stopColor="#b8862a"/><stop offset=".32" stopColor="#fff2b8"/>
          <stop offset=".46" stopColor="#e6b84a"/><stop offset=".68" stopColor="#9c6d16"/><stop offset=".84" stopColor="#f2cf6a"/><stop offset="1" stopColor="#5e3f08"/>
        </linearGradient>
        <linearGradient id="trophy-black" x1="0" x2="1">
          <stop offset="0" stopColor="#030303"/><stop offset=".28" stopColor="#4a4640"/><stop offset=".45" stopColor="#16140f"/><stop offset="1" stopColor="#020202"/>
        </linearGradient>
        <radialGradient id="trophy-shine" cx=".35" cy=".3" r=".7"><stop offset="0" stopColor="#fffbe6" stopOpacity=".9"/><stop offset="1" stopColor="#fffbe6" stopOpacity="0"/></radialGradient>
      </defs>
      {/* Дүрс */}
      <g fill="url(#trophy-gold)">
        <ellipse cx="100" cy="50" rx="14" ry="18"/>
        <path d="M93 64 h14 l2 18 h-18 z"/>
        <path d="M100 79 C117 79 129 85 133 97 L127 150 C124 200 121 240 120 290 C119 360 115 420 112 472 L88 472 C85 420 81 360 80 290 C79 240 76 200 73 150 L67 97 C71 85 83 79 100 79 Z"/>
      </g>
      <ellipse cx="96" cy="44" rx="6" ry="9" fill="url(#trophy-shine)"/>
      {/* Зөрүүлсэн гар, сэлэм */}
      <g fill="none" stroke="#5e3f08" strokeLinecap="round" strokeLinejoin="round" opacity=".75">
        <path d="M72 102 Q68 148 79 178 Q99 170 121 150" strokeWidth="3"/>
        <path d="M128 102 Q132 148 121 178 Q101 162 79 150" strokeWidth="3"/>
        <path d="M82 230 Q100 238 118 230" strokeWidth="1.6" opacity=".5"/>
      </g>
      <rect x="90" y="141" width="20" height="5" rx="2" fill="url(#trophy-gold)" stroke="#5e3f08" strokeWidth="1"/>
      <path d="M97.5 146 h5 l-1 324 h-3 z" fill="#7a5510"/>
      <path d="M99 146 h1.4 l-.4 324 h-.6 z" fill="#fff2b8" opacity=".7"/>
      <ellipse cx="90" cy="120" rx="9" ry="20" fill="url(#trophy-shine)" opacity=".55"/>
      <ellipse cx="91" cy="320" rx="5" ry="60" fill="url(#trophy-shine)" opacity=".35"/>
      {/* Хальсны ороомог */}
      <rect x="64" y="470" width="72" height="28" rx="3" fill="url(#trophy-gold)"/>
      <g fill="#3a2705" opacity=".8">
        <rect x="71" y="475" width="7" height="18" rx="2"/><rect x="85" y="475" width="7" height="18" rx="2"/>
        <rect x="99" y="475" width="7" height="18" rx="2"/><rect x="113" y="475" width="7" height="18" rx="2"/><rect x="125" y="475" width="5" height="18" rx="2"/>
      </g>
      {/* Хар шаталсан тавцан, алтан тууз, самбар */}
      <rect x="60" y="500" width="80" height="30" fill="url(#trophy-black)"/>
      <rect x="58" y="498" width="84" height="3" fill="url(#trophy-gold)"/>
      <rect x="52" y="532" width="96" height="44" fill="url(#trophy-black)"/>
      <rect x="50" y="529" width="100" height="3" fill="url(#trophy-gold)"/>
      <rect x="44" y="580" width="112" height="56" rx="2" fill="url(#trophy-black)"/>
      <rect x="42" y="577" width="116" height="3" fill="url(#trophy-gold)"/>
      <rect x="78" y="592" width="44" height="22" rx="1" fill="url(#trophy-gold)"/>
    </svg>
  )
}
