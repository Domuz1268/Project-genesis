interface TitleScreenProps {
  onStart: () => void;
}

export function TitleScreen({ onStart }: TitleScreenProps) {
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-8 md:p-14 pointer-events-none">
      {/* Left-third negative-space composition over live underwater 3D reef */}
      <div className="my-auto max-w-md pointer-events-auto">
        <svg
          viewBox="0 0 470 156"
          className="w-full max-w-[430px] drop-shadow-[0_6px_22px_rgba(3,14,20,0.92)]"
          role="img"
          aria-label="PROJECT GENESIS"
        >
          {/* Radial cellular emblem inspired by the ciliated microorganism */}
          <g transform="translate(52, 76)">
            <circle cx="0" cy="0" r="40" fill="rgba(10,36,46,0.78)" stroke="#7ce6de" strokeWidth="2" />
            <circle cx="0" cy="0" r="32" fill="none" stroke="rgba(124,230,222,0.45)" strokeWidth="1" strokeDasharray="3 4" />
            <circle cx="0" cy="0" r="15" fill="#e8a838" stroke="#ffe19c" strokeWidth="1.5" />
            <path
              d="M0,-15 L0,15 M-15,0 L15,0 M-10.6,-10.6 L10.6,10.6 M-10.6,10.6 L10.6,-10.6"
              stroke="#6b3b07"
              strokeWidth="1.3"
            />
            <circle cx="0" cy="0" r="4" fill="#fff3c4" />
          </g>

          {/* Display Title Lockup */}
          <text
            x="110"
            y="66"
            fill="#9ae8e1"
            fontSize="14"
            fontWeight="600"
            letterSpacing="6"
          >
            PROJECT
          </text>
          <text
            x="108"
            y="108"
            fill="#f7f3e8"
            stroke="#061921"
            strokeWidth="3"
            paintOrder="stroke fill"
            fontSize="44"
            fontWeight="800"
            letterSpacing="3"
          >
            GENESIS
          </text>
          <line x1="110" y1="120" x2="366" y2="120" stroke="#e8a838" strokeWidth="2" strokeOpacity="0.85" />
          <text
            x="110"
            y="140"
            fill="#b6d6d9"
            fontSize="11"
            fontWeight="500"
            letterSpacing="1.6"
          >
            PRIMORDIAL SOUP TO CONTINENTAL LINEAGE
          </text>
        </svg>

        <div className="mt-8 flex items-center gap-4">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStart();
            }}
            className="px-7 py-3.5 rounded-md bg-[#e8a838] hover:bg-[#f2b84b] active:translate-y-px text-[#091c24] font-bold tracking-wider uppercase text-sm transition-transform duration-150 shadow-[0_8px_24px_rgba(0,0,0,0.45)] cursor-pointer"
          >
            Begin Genesis
          </button>
        </div>
      </div>

      {/* Single flat borderless control hint line */}
      <div className="mx-auto px-4 py-1.5 rounded-sm bg-[#04141b]/75 text-center text-xs tracking-wider text-[#eef9fa] hud-text-shadow">
        WASD Move · Space Dash/Fly · J Bite/Swoop · K Mating Call · V/G/F Plant Clones · Tab Evolve · F9 Dev
      </div>
    </div>
  );
}
