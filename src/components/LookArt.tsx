// The drawings for each selfie look (see src/lib/looks.ts), as plain SVG.
//
// The photo is the square from 0 to 100, with the eyes near y = 47, the top of
// the head near y = 20 and the chin near y = 82. Drawings can go past the
// photo's edge, so hats, horns and capes stick out. "back" is drawn behind the
// photo and "front" on top of it.
import type { ReactNode } from "react";
import type { LookId } from "@/lib/looks";

const EYE_HOLES = "M29 47a9 6 0 1 0 18 0a9 6 0 1 0 -18 0Z M53 47a9 6 0 1 0 18 0a9 6 0 1 0 -18 0Z";
const BOLT = "M6 -14 L-8 3 L-1 3 L-6 15 L9 -4 L2 -4 Z";
const HEART = "M0 10 C-16 -2 -10 -12 -4 -11 C-1 -11 0 -8 0 -6 C0 -8 1 -11 4 -11 C10 -12 16 -2 0 10Z";
const STAR = "M0 -12 L3.5 -4 L12 -3.5 L5.5 2 L7.5 10.5 L0 6 L-7.5 10.5 L-5.5 2 L-12 -3.5 L-3.5 -4 Z";

/** A spiky comic-book burst behind the photo. */
function Burst({ color }: { color: string }) {
  const points = Array.from({ length: 32 }, (_, i) => {
    const radius = i % 2 ? 58 : 76;
    const angle = (i * Math.PI) / 16;
    // Rounded so the server and the browser write exactly the same numbers.
    return `${(50 + radius * Math.cos(angle)).toFixed(1)},${(50 + radius * Math.sin(angle)).toFixed(1)}`;
  });
  return <polygon points={points.join(" ")} fill={color} />;
}

/** A concert stage behind the photo: a dark hall with colored spotlights. */
function Stage({ hall, lights }: { hall: string; lights: [string, string, string] }) {
  return (
    <>
      <circle cx="50" cy="50" r="74" fill={hall} />
      <path d="M-8 4 L30 124 L-8 96Z M108 4 L70 124 L108 96Z" fill={lights[0]} fillOpacity="0.75" />
      <path d="M10 -12 L-18 78 L-24 46Z M90 -12 L118 78 L124 46Z" fill={lights[1]} fillOpacity="0.75" />
      <path d="M36 -23 L64 -23 L88 112 L12 112Z" fill={lights[2]} fillOpacity="0.45" />
    </>
  );
}

/** A ring of light bulbs, like a theater sign. */
const BULBS = Array.from({ length: 20 }, (_, i) => {
  const angle = (i * Math.PI) / 10;
  // Rounded so the server and the browser write exactly the same numbers.
  return [(50 + 66 * Math.cos(angle)).toFixed(1), (50 + 66 * Math.sin(angle)).toFixed(1)];
});

/** Draws the left half again, mirrored, for things that match on both sides. */
function BothSides({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <g transform="translate(100 0) scale(-1 1)">{children}</g>
    </>
  );
}

const ART: Record<Exclude<LookId, "none">, { back?: ReactNode; front: ReactNode }> = {
  showhost: {
    back: (
      <>
        <circle cx="50" cy="50" r="75" fill="#8f1024" stroke="#ffd23f" strokeWidth="3" />
        <circle cx="50" cy="50" r="57" fill="#ffb020" />
        {BULBS.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="5" fill={i % 2 ? "#fff6cf" : "#ffd23f"} />
        ))}
      </>
    ),
    front: (
      <>
        <path d="M30 90 L70 90 L60 128 L40 128Z" fill="#fff" />
        <BothSides>
          <path d="M34 88 L48 128 L-20 128 C-20 108 -8 98 12 95Z" fill="#6a1fb0" stroke="#35095f" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M34 88 L48 128 L36 128 L18 110 L25 105 L20 94Z" fill="#ffd23f" stroke="#a87a00" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M50 92 L35 84 L33 99Z" fill="#fff" stroke="#c3cbdb" strokeWidth="1.5" strokeLinejoin="round" />
        </BothSides>
        <path d="M44 92 L56 92 L54 101 L59 128 L41 128 L46 101Z" fill="#e5484d" stroke="#8f1024" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M45 111 L55 104 M43 121 L57 111 M47 128 L58 120" stroke="#fff" strokeWidth="3" />
        <path d="M78 108 L82 100 L87 105 L92 99 L95 108Z" fill="#ffd23f" stroke="#a87a00" strokeLinejoin="round" />
        <BothSides>
          <path d="M50 61 C44 56 34 58 29 64 C26 68 20 68 19 62 C14 70 22 77 31 74 C39 73 46 71 50 67Z" fill="#2b1a10" stroke="#120a05" strokeLinejoin="round" />
          <path d="M26 33 C31 27 41 28 46 33 L44 37 C38 33 33 33 27 37Z" fill="#2b1a10" />
        </BothSides>
        <g transform="translate(6 104) rotate(24)">
          <rect x="-4" y="0" width="8" height="26" rx="3" fill="#23253a" stroke="#8792ab" />
          <circle cy="-5" r="9" fill="#c9ced8" stroke="#6b7488" strokeWidth="1.5" />
          <path d="M-8 -8 L8 -8 M-9 -4 L9 -4 M-3 -13 L-3 3 M3 -13 L3 3" stroke="#6b7488" />
        </g>
      </>
    ),
  },
  hero: {
    back: (
      <>
        <Burst color="#ffd23f" />
        <path d="M6 52 C-22 78 -28 108 -20 128 L0 116 L18 128 L36 117 L50 128 L64 117 L82 128 L100 116 L120 128 C128 108 122 78 94 52Z" fill="#d7263d" />
      </>
    ),
    front: (
      <>
        <path
          fillRule="evenodd"
          d={`M16 38 C30 28 42 34 50 38 C58 34 70 28 84 38 C88 54 74 64 62 60 C56 58 53 54 50 54 C47 54 44 58 38 60 C26 64 12 54 16 38Z ${EYE_HOLES}`}
          fill="#d7263d"
          stroke="#7c0f1f"
          strokeWidth="1.5"
        />
        <circle cx="50" cy="104" r="17" fill="#ffd23f" stroke="#d7263d" strokeWidth="4" />
        <path d="M42 98h12v9a5 5 0 0 1 -5 5h-2a5 5 0 0 1 -5 -5Z M54 100h3a4 4 0 0 1 0 8h-3" fill="#7a3b12" stroke="#7a3b12" strokeWidth="1.5" />
      </>
    ),
  },
  giant: {
    back: (
      <>
        <Burst color="#b6f05a" />
        <path d="M-14 126 C-20 96 -4 74 20 72 L80 72 C104 74 120 96 114 126Z" fill="#2f8f3a" stroke="#17551f" strokeWidth="2" />
      </>
    ),
    front: (
      <>
        <path d="M14 34 L4 18 L16 16 L8 -2 L24 2 L24 -18 L38 -6 L50 -28 L62 -6 L76 -18 L76 2 L92 -2 L84 16 L96 18 L86 34 C66 20 34 20 14 34Z" fill="#1d6b2c" stroke="#0d3d17" strokeWidth="1.5" strokeLinejoin="round" />
        <circle cx="28" cy="8" r="4" fill="#e5484d" />
        <circle cx="72" cy="8" r="4" fill="#ffd23f" />
        <circle cx="50" cy="-4" r="4" fill="#3e9bff" />
        <BothSides>
          <path d="M24 30 L47 38 L46 45 L24 38Z" fill="#17551f" />
          <path d="M-20 122 C-28 108 -20 92 -6 92 C10 90 18 100 16 112 C14 126 -12 132 -20 122Z" fill="#3fae4b" stroke="#17551f" strokeWidth="2" />
          <path d="M-12 96 L-10 108 M-3 93 L-2 106 M7 95 L6 107" stroke="#17551f" strokeWidth="2" strokeLinecap="round" />
        </BothSides>
      </>
    ),
  },
  bug: {
    back: (
      <BothSides>
        <path d="M44 60 C10 20 -26 24 -26 52 C-26 84 10 92 44 74Z" fill="#7ff0df" fillOpacity="0.85" stroke="#0b7d72" strokeWidth="2" />
      </BothSides>
    ),
    front: (
      <>
        <BothSides>
          <path d="M38 10 C36 -8 26 -20 12 -22" fill="none" stroke="#c2410c" strokeWidth="4" strokeLinecap="round" />
          <circle cx="11" cy="-22" r="5.5" fill="#ffb020" />
        </BothSides>
        <path d="M50 2 C80 2 94 24 92 50 C90 58 84 62 76 62 L50 56 L24 62 C16 62 10 58 8 50 C6 24 20 2 50 2Z" fill="#f97316" stroke="#8a2f06" strokeWidth="1.5" />
        <path d="M50 2 L50 56" stroke="#8a2f06" strokeWidth="2" />
        <circle cx="30" cy="16" r="4" fill="#8a2f06" />
        <circle cx="70" cy="16" r="4" fill="#8a2f06" />
        <BothSides>
          <path d="M46 50 C34 58 18 58 14 46 C14 32 28 28 38 34 C44 38 47 44 46 50Z" fill="#0f3d3a" stroke="#ffe0a3" strokeWidth="3" />
          <path d="M21 42 C24 37 29 36 33 38" fill="none" stroke="#7ff0df" strokeWidth="3" strokeLinecap="round" />
        </BothSides>
      </>
    ),
  },
  wolf: {
    back: <Burst color="#a9d8ff" />,
    front: (
      <>
        <BothSides>
          <path d="M12 34 L6 -22 L40 6Z" fill="#8fa3b8" stroke="#46566a" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M16 20 L13 -6 L30 8Z" fill="#e9c4cf" />
          <path d="M50 -2 C24 -2 8 14 8 40 L0 52 L10 56 L4 70 L16 70 L14 84 L26 78 C20 64 20 50 24 40 C32 32 42 32 50 38Z" fill="#8fa3b8" stroke="#46566a" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M50 14 L44 24 L50 34Z" fill="#dfe8f2" />
        </BothSides>
        <BothSides>
          <path d="M-14 124 L-22 78 L-6 116Z M-2 122 L-4 72 L8 116Z M10 122 L16 80 L20 118Z" fill="#e6f7ff" stroke="#3b8fc4" strokeWidth="2" strokeLinejoin="round" />
          <path d="M-18 128 C-18 112 22 110 24 126Z" fill="#46566a" />
        </BothSides>
      </>
    ),
  },
  storm: {
    back: (
      <>
        <Burst color="#5ad1ff" />
        <path d="M6 52 C-20 78 -26 108 -16 126 L116 126 C126 108 120 78 94 52Z" fill="#1c2f7a" />
      </>
    ),
    front: (
      <>
        <path
          fillRule="evenodd"
          d={`M8 28 L30 34 C40 34 46 36 50 42 C54 36 60 34 70 34 L92 28 C90 40 88 54 74 60 C62 63 55 58 50 53 C45 58 38 63 26 60 C12 54 10 40 8 28Z ${EYE_HOLES}`}
          fill="#2447c9"
          stroke="#101f5e"
          strokeWidth="1.5"
        />
        <path d={BOLT} transform="translate(2 8) rotate(-25) scale(1.5)" fill="#ffe45c" stroke="#b98a00" />
        <path d={BOLT} transform="translate(98 8) scale(-1 1) rotate(-25) scale(1.5)" fill="#ffe45c" stroke="#b98a00" />
        <circle cx="50" cy="104" r="17" fill="#2447c9" stroke="#ffe45c" strokeWidth="4" />
        <path d={BOLT} transform="translate(50 104) scale(0.85)" fill="#ffe45c" />
      </>
    ),
  },
  blizzard: {
    back: (
      <>
        <Burst color="#d8f1ff" />
        <path d="M50 -18 C100 -20 116 24 108 62 C106 84 126 96 116 124 C96 130 86 112 80 96 L20 96 C14 112 4 130 -16 124 C-26 96 -6 84 -8 62 C-16 24 0 -20 50 -18Z" fill="#f4f8ff" stroke="#9db7dd" strokeWidth="2" />
      </>
    ),
    front: (
      <>
        <BothSides>
          <path d="M50 -16 C10 -20 -8 18 0 58 C2 80 -4 96 4 112 C18 100 14 76 18 58 C20 36 36 26 50 14Z" fill="#f4f8ff" stroke="#9db7dd" strokeWidth="1.5" />
          <path d="M38 -4 C14 6 8 30 9 56" fill="none" stroke="#c3d6f0" strokeWidth="3" strokeLinecap="round" />
        </BothSides>
        <path d="M22 24 L28 6 L36 18 L42 0 L50 -20 L58 0 L64 18 L72 6 L78 24 C60 16 40 16 22 24Z" fill="#7fd4ff" stroke="#2a86bd" strokeWidth="1.5" strokeLinejoin="round" />
        <circle cx="50" cy="6" r="5" fill="#fff" stroke="#2a86bd" strokeWidth="1.5" />
        <BothSides>
          <path d="M24 60 l4 3 l-4 3 l-4 -3Z M30 66 l3 2.5 l-3 2.5 l-3 -2.5Z" fill="#7fd4ff" />
        </BothSides>
      </>
    ),
  },
  warrior: {
    back: (
      <>
        <circle cx="50" cy="52" r="74" fill="#8f1024" stroke="#ffd23f" strokeWidth="5" />
        <circle cx="50" cy="52" r="61" fill="none" stroke="#ffd23f" strokeWidth="3" />
      </>
    ),
    front: (
      <>
        <BothSides>
          <path d="M50 -8 C18 -8 6 12 8 40 L18 42 C20 28 34 22 50 26Z" fill="#7a3b12" stroke="#4a2108" strokeWidth="1.5" />
          {[48, 64, 80, 96].map((y) => (
            <ellipse key={y} cx={10 - (y - 48) / 12} cy={y} rx="9" ry="10" fill="#7a3b12" stroke="#4a2108" strokeWidth="1.5" />
          ))}
          <rect x="-2" y="104" width="16" height="7" rx="2" fill="#ffd23f" stroke="#a87a00" />
          <path d="M12 26 C-2 18 -14 4 -16 -12 C-6 -8 0 -4 6 2 C6 -6 8 -10 12 -14 C18 0 20 12 20 24Z" fill="#fff" stroke="#a9b4c6" strokeWidth="1.5" />
        </BothSides>
        <path d="M14 30 C30 18 70 18 86 30 L82 38 C68 30 60 34 50 46 C40 34 32 30 18 38Z" fill="#ffd23f" stroke="#a87a00" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M50 24 L56 31 L50 39 L44 31Z" fill="#1fa3a3" stroke="#0d5c5c" />
      </>
    ),
  },
  star: {
    back: (
      <>
        <Burst color="#ffb3e6" />
        <path d="M50 -24 C104 -26 124 20 112 54 C124 70 122 96 108 112 C100 100 92 90 88 78 L12 78 C8 90 0 100 -8 112 C-22 96 -24 70 -12 54 C-24 20 -4 -26 50 -24Z" fill="#7b2cbf" stroke="#4a148c" strokeWidth="2" />
      </>
    ),
    front: (
      <>
        <path d="M10 46 C2 6 26 -18 54 -16 C86 -16 100 10 90 46 C86 32 78 22 64 18 C44 30 22 28 10 46Z" fill="#9d4edd" stroke="#4a148c" strokeWidth="1.5" />
        <path d="M58 -8 C74 -6 86 6 88 22" fill="none" stroke="#ff8ad8" strokeWidth="4" strokeLinecap="round" />
        <path
          fillRule="evenodd"
          d={`M8 34 L26 37 C38 34 45 38 50 43 C55 38 62 34 74 37 L92 34 C90 48 82 60 68 60 C58 61 54 55 50 53 C46 55 42 61 32 60 C18 60 10 48 8 34Z ${EYE_HOLES}`}
          fill="#ff4fb4"
          stroke="#9c1766"
          strokeWidth="1.5"
        />
        <path d={STAR} transform="translate(22 8) scale(0.9)" fill="#ffe45c" stroke="#b98a00" />
        <circle cx="50" cy="104" r="17" fill="#ff4fb4" stroke="#ffe45c" strokeWidth="4" />
        <path d={STAR} transform="translate(50 104)" fill="#ffe45c" />
      </>
    ),
  },
  idol: {
    back: (
      <>
        <Stage hall="#2a1158" lights={["#ff5fc4", "#5ad1ff", "#c9a2ff"]} />
        <path d="M-6 126 C-6 98 12 84 50 84 C88 84 106 98 106 126Z" fill="#f7f3ff" stroke="#8d6bd1" strokeWidth="2" />
      </>
    ),
    front: (
      <>
        <path d="M14 52 C-2 18 18 -14 52 -14 C88 -16 104 20 86 52 C86 40 82 32 74 26 C70 34 62 36 56 28 C50 38 38 40 30 28 C22 34 16 42 14 52Z" fill="#9b4dff" stroke="#4d168f" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M30 28 C32 14 42 4 56 0 M56 28 C56 18 62 10 72 6" fill="none" stroke="#d9b8ff" strokeWidth="3" strokeLinecap="round" />
        <path d="M13 50 C10 68 18 78 34 76" fill="none" stroke="#1b1b26" strokeWidth="3.5" strokeLinecap="round" />
        <rect x="7" y="42" width="11" height="17" rx="5" fill="#1b1b26" />
        <ellipse cx="36" cy="75" rx="6" ry="4.5" fill="#1b1b26" stroke="#6b6b80" />
        <path d={STAR} transform="translate(87 60) scale(0.6)" fill="#ffe45c" stroke="#b98a00" />
        <BothSides>
          <path d="M50 122 L20 96 L4 104 L2 126 L50 126Z" fill="#f7f3ff" stroke="#8d6bd1" strokeWidth="1.5" />
          <path d="M10 108 L30 122 M8 116 L20 125" stroke="#ffd23f" strokeWidth="2.5" strokeLinecap="round" />
        </BothSides>
      </>
    ),
  },
  diva: {
    back: (
      <>
        <Stage hall="#4a0f4f" lights={["#ffd23f", "#7ff0df", "#ff9be0"]} />
        <path d="M50 -18 C98 -20 112 20 106 58 C104 84 118 100 110 126 L76 126 L70 88 L30 88 L24 126 L-10 126 C-18 100 -4 84 -6 58 C-12 20 2 -20 50 -18Z" fill="#ff7cc8" stroke="#a82a78" strokeWidth="2" />
        <path d="M107 72 C106 92 116 104 110 126 L84 126 C82 104 94 90 107 72Z M-7 72 C-6 92 -16 104 -10 126 L16 126 C18 104 6 90 -7 72Z" fill="#7ff0df" />
      </>
    ),
    front: (
      <>
        <path d="M8 58 C-4 14 18 -16 50 -16 C82 -16 104 14 92 58 C88 48 84 40 80 34 C62 36 38 36 20 34 C16 40 12 48 8 58Z" fill="#ff7cc8" stroke="#a82a78" strokeWidth="1.5" />
        <path d="M30 33 C30 22 32 12 38 2 M50 34 L50 0 M70 33 C70 22 68 12 62 2" fill="none" stroke="#ffc4e8" strokeWidth="3" strokeLinecap="round" />
        <BothSides>
          <circle cx="8" cy="-8" r="16" fill="#ff7cc8" stroke="#a82a78" strokeWidth="1.5" />
          <path d="M0 -10 C4 -18 14 -18 16 -8" fill="none" stroke="#ffc4e8" strokeWidth="3" strokeLinecap="round" />
          <path d={HEART} transform="translate(24 64) scale(0.45)" fill="#ff2d8a" />
          <path d={STAR} transform="translate(13 72) scale(0.7)" fill="#ffe45c" stroke="#b98a00" />
        </BothSides>
      </>
    ),
  },
  dancer: {
    back: (
      <>
        <Stage hall="#101436" lights={["#7b5cff", "#ff5fc4", "#5ad1ff"]} />
        <path d="M-8 126 C-8 98 12 84 50 84 C88 84 108 98 108 126Z" fill="#16161f" stroke="#c0c6d8" strokeWidth="2" />
      </>
    ),
    front: (
      <>
        <BothSides>
          <path d="M16 26 C8 36 8 50 13 60 L18 48 L22 56 L26 34Z" fill="#dfe6f5" stroke="#8792ab" strokeWidth="1.5" strokeLinejoin="round" />
        </BothSides>
        <path d="M20 22 C18 -4 28 -18 50 -18 C72 -18 82 -4 80 22Z" fill="#16161f" stroke="#5a5f78" strokeWidth="1.5" />
        <path d="M20 12 C40 18 60 18 80 12 L80 22 L20 22Z" fill="#9b4dff" />
        <path d="M50 16 C78 16 100 24 106 36 C84 28 66 28 50 28 C34 28 16 28 -6 36 C0 24 22 16 50 16Z" fill="#16161f" stroke="#5a5f78" strokeWidth="1.5" />
        <BothSides>
          <path d="M48 42 L23 40 C22 56 28 60 36 60 C44 60 47 54 48 42Z" fill="#3b2a78" stroke="#c0c6d8" strokeWidth="2" />
          <path d="M28 46 L38 45" stroke="#ff9be0" strokeWidth="3" strokeLinecap="round" />
          <path d="M22 44 L12 42" stroke="#c0c6d8" strokeWidth="2.5" />
        </BothSides>
        <path d="M18 92 C34 106 66 106 82 92" fill="none" stroke="#c0c6d8" strokeWidth="4" strokeDasharray="5 2.5" />
        <path d={BOLT} transform="translate(50 111) scale(0.7)" fill="#ffd23f" />
      </>
    ),
  },
  superfan: {
    back: (
      <>
        <Stage hall="#3a1470" lights={["#c9a2ff", "#ff9be0", "#9b4dff"]} />
        {[[-10, 30], [112, 40], [22, -12], [80, -14]].map(([x, y]) => (
          <path key={`${x},${y}`} d={HEART} transform={`translate(${x} ${y}) scale(0.6)`} fill="#ff8ad8" />
        ))}
      </>
    ),
    front: (
      <>
        <path d="M15 32 C30 10 70 10 85 32" fill="none" stroke="#7b2cbf" strokeWidth="6" strokeLinecap="round" />
        <BothSides>
          <path d="M28 18 L22 2" stroke="#7b2cbf" strokeWidth="3.5" />
          <path d={HEART} transform="translate(20 -8) rotate(-14) scale(1.1)" fill="#c44bff" stroke="#6a1b9a" strokeWidth="1.5" />
          <g transform="translate(-4 98) rotate(-14)">
            <rect x="-5" y="-6" width="10" height="34" rx="4" fill="#f7f3ff" stroke="#8d6bd1" strokeWidth="1.5" />
            <rect x="-5" y="4" width="10" height="5" fill="#9b4dff" />
            <path d={STAR} transform="translate(0 -20) scale(1.5)" fill="#ffe45c" fillOpacity="0.35" />
            <path d={STAR} transform="translate(0 -20) scale(1.15)" fill="#ffe45c" stroke="#b98a00" />
          </g>
          <path d={HEART} transform="translate(27 65) scale(0.4)" fill="#c44bff" />
        </BothSides>
      </>
    ),
  },
  disco: {
    back: (
      <>
        <circle cx="50" cy="50" r="74" fill="#ffb8a8" />
        <path d="M-20 26 A74 74 0 0 1 120 26Z" fill="#c9a8ff" />
        <path d="M-24 50 A74 74 0 0 1 -20 26 L120 26 A74 74 0 0 1 124 50Z" fill="#ffa8d8" />
        <path d="M-18 80 L118 80 A74 74 0 0 1 -18 80Z" fill="#8fe3e8" />
        <path d="M-4 126 C-4 100 14 86 50 86 C86 86 104 100 104 126Z" fill="#fff3b8" stroke="#d9a93f" strokeWidth="2" />
        <BothSides>
          <path d="M10 -28 L10 -8" stroke="#7a86a8" strokeWidth="2" />
          <circle cx="4" cy="4" r="15" fill="#dfe8ff" stroke="#7a86a8" strokeWidth="1.5" />
          <path d="M-11 4 L19 4 M-8 -4 L16 -4 M-8 12 L16 12 M4 -11 L4 19 M-4 -9 C-8 0 -8 8 -4 17 M12 -9 C16 0 16 8 12 17" fill="none" stroke="#7a86a8" strokeWidth="1.2" />
        </BothSides>
      </>
    ),
    front: (
      <>
        <path d="M12 46 C2 34 4 16 14 10 C14 -6 30 -16 40 -12 C48 -22 66 -20 70 -10 C84 -10 92 4 88 14 C98 22 96 38 88 46 C86 38 84 32 80 28 C62 20 38 20 20 28 C16 32 14 38 12 46Z" fill="#b8743a" stroke="#6b3d16" strokeWidth="1.5" />
        <path d="M13 27 C34 12 66 12 87 27 L85 18 C64 4 36 4 15 18Z" fill="#7fd0ff" stroke="#3c86b5" strokeWidth="1.5" />
        <BothSides>
          <path d={HEART} transform="translate(36 48) scale(1.25)" fill="#ff7cc8" fillOpacity="0.55" stroke="#ff4fa8" strokeWidth="2.5" />
        </BothSides>
        <path d="M46 44 L54 44" stroke="#ff4fa8" strokeWidth="3" />
        <path d="M34 92 L50 106 L66 92 L74 100 L58 122 L50 110 L42 122 L26 100Z" fill="#ff9bd0" stroke="#c2528f" strokeWidth="1.5" strokeLinejoin="round" />
      </>
    ),
  },
  poet: {
    back: (
      <>
        <rect x="-22" y="-22" width="144" height="146" rx="3" fill="#c99a4a" stroke="#7d5a20" strokeWidth="2" />
        <rect x="-13" y="-13" width="126" height="128" fill="#16265e" />
        <circle cx="96" cy="4" r="9" fill="#f4efd8" />
        <path d="M-13 82 C14 62 34 74 54 82 C78 66 96 68 113 78 L113 115 L-13 115Z" fill="#2d4fa8" />
        <path d="M-13 98 C20 84 60 104 113 92 L113 115 L-13 115Z" fill="#6f9bea" />
      </>
    ),
    front: (
      <>
        <path d="M14 28 C32 12 68 12 86 28" fill="none" stroke="#3f7d4c" strokeWidth="6" strokeLinecap="round" />
        {[[14, 28, 8, "#5b8def"], [31, 18, 9, "#f4f1ff"], [50, 13, 11, "#3d5fd0"], [69, 18, 9, "#f4f1ff"], [86, 28, 8, "#5b8def"], [8, 104, 10, "#f4f1ff"], [92, 104, 10, "#3d5fd0"], [27, 114, 8, "#5b8def"], [73, 114, 8, "#f4f1ff"]].map(([x, y, size, color]) => (
          <g key={`${x},${y}`} transform={`translate(${x} ${y}) scale(${Number(size) / 10})`}>
            {[0, 72, 144, 216, 288].map((turn) => (
              <ellipse key={turn} cy="-7" rx="4.5" ry="6.5" transform={`rotate(${turn})`} fill={String(color)} stroke="#1c2f7a" strokeWidth="0.8" />
            ))}
            <circle r="3.5" fill="#ffd23f" />
          </g>
        ))}
        <BothSides>
          <circle cx="37" cy="47" r="12" fill="#fff" fillOpacity="0.12" stroke="#c99a4a" strokeWidth="2.5" />
          <path d="M25 45 L14 42" stroke="#c99a4a" strokeWidth="2.5" />
        </BothSides>
        <path d="M48 46 C49 44 51 44 52 46" fill="none" stroke="#c99a4a" strokeWidth="2.5" />
      </>
    ),
  },
  angel: {
    back: (
      <>
        <circle cx="50" cy="50" r="70" fill="#7a0f1e" />
        <circle cx="50" cy="50" r="58" fill="#c21f33" />
        <BothSides>
          <path d="M40 112 C10 118 -8 112 -14 102 L-4 100 C-18 96 -24 86 -26 76 L-13 78 C-24 66 -28 52 -28 40 L-14 46 C-22 28 -26 4 -20 -22 C-6 6 14 18 40 34Z" fill="#17141c" stroke="#6d6678" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M-16 -4 C-6 20 6 34 20 44 M-16 48 C-8 60 2 66 14 70 M-10 82 C-2 88 8 90 18 90" fill="none" stroke="#4b4555" strokeWidth="2.5" strokeLinecap="round" />
        </BothSides>
      </>
    ),
    front: (
      <>
        <path d="M22 -10 C30 -24 58 -26 74 -16 M80 -8 C76 4 40 6 24 -2" fill="none" stroke="#f0d68a" strokeWidth="5" strokeLinecap="round" />
        <path d="M14 50 C6 16 26 0 50 2 C76 -2 94 16 86 50 C84 40 80 34 76 30 C68 36 58 34 52 22 C44 36 28 34 24 32 C18 38 16 44 14 50Z" fill="#17141c" stroke="#6d6678" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M34 26 C34 18 40 12 46 10 M64 26 C64 18 62 14 58 11" fill="none" stroke="#6d6678" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M37 56 L34 61 C32 66 42 66 40 61Z M37 69 L35.5 72 C34.5 75.5 39.5 75.5 38.5 72Z" fill="#dff1ff" stroke="#8fb6d6" />
        <path d="M22 94 C38 106 62 106 78 94" fill="none" stroke="#c0c6d8" strokeWidth="2.5" />
        <path d="M50 102 L56 110 L50 120 L44 110Z" fill="#c21f33" stroke="#f0d68a" strokeWidth="2" />
      </>
    ),
  },
  villain: {
    back: (
      <>
        <circle cx="50" cy="50" r="72" fill="#1a0b33" />
        {[[-12, 20], [112, 30], [-8, 78], [108, 84], [20, -14], [82, -12]].map(([x, y]) => (
          <path key={`${x},${y}`} d={STAR} transform={`translate(${x} ${y}) scale(0.35)`} fill="#d9b8ff" />
        ))}
        <BothSides>
          <path d="M50 126 L-14 126 L-24 36 C-8 58 14 72 50 76Z" fill="#6b1fb3" stroke="#b56bff" strokeWidth="2" />
        </BothSides>
      </>
    ),
    front: (
      <>
        <BothSides>
          <path d="M22 24 C2 20 -14 2 -8 -26 C2 -8 18 0 36 10Z" fill="#e8e0d0" stroke="#7d705a" strokeWidth="1.5" />
          <path d="M50 4 C26 4 12 20 12 46 L12 66 L22 74 L25 42 C32 36 42 36 50 46Z" fill="#4a4e63" stroke="#23253a" strokeWidth="1.5" />
        </BothSides>
        <path d="M50 12 L58 24 L50 38 L42 24Z" fill="#c04bff" stroke="#f0d5ff" strokeWidth="1.5" />
      </>
    ),
  },
  desert: {
    back: (
      <>
        <circle cx="50" cy="50" r="74" fill="#e8843c" />
        <circle cx="-4" cy="4" r="12" fill="#ffe3b0" />
        <circle cx="108" cy="-2" r="7" fill="#ffd08a" />
        <path d="M-22 70 C0 52 20 60 40 70 C70 50 100 52 122 70 C116 100 90 124 50 124 C10 124 -16 100 -22 70Z" fill="#b9562a" />
      </>
    ),
    front: (
      <>
        <path
          fillRule="evenodd"
          d="M50 -14 C98 -14 108 30 104 74 C110 92 106 110 100 118 L0 118 C-6 110 -10 92 -4 74 C-8 30 2 -14 50 -14Z M50 20 C28 20 20 36 21 54 C22 74 36 86 50 86 C64 86 78 74 79 54 C80 36 72 20 50 20Z"
          fill="#a67c4e"
          stroke="#5e4122"
          strokeWidth="1.5"
        />
        <path d="M12 20 C8 44 8 70 16 92 M88 20 C92 44 92 70 84 92 M20 100 C40 110 60 110 80 100" fill="none" stroke="#7d5931" strokeWidth="3" strokeLinecap="round" />
        <path d="M14 22 C36 12 64 12 86 22" fill="none" stroke="#3b2a1a" strokeWidth="7" />
        <BothSides>
          <circle cx="36" cy="18" r="11" fill="#37d6e0" stroke="#3b2a1a" strokeWidth="4" />
          <path d="M30 16a7 7 0 0 1 6 -5" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
        </BothSides>
      </>
    ),
  },
  racer: {
    back: (
      <BothSides>
        <rect x="-4" y="-26" width="4" height="120" fill="#c9ced8" />
        <rect x="-28" y="-26" width="24" height="24" fill="#fff" stroke="#111" />
        {[[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]].map(([col, row]) => (
          <rect key={`${col},${row}`} x={-28 + col * 8} y={-26 + row * 8} width="8" height="8" fill="#111" />
        ))}
      </BothSides>
    ),
    front: (
      <>
        <path
          fillRule="evenodd"
          d="M50 -8 C90 -8 100 26 96 62 C94 82 84 92 72 94 L28 94 C16 92 6 82 4 62 C0 26 10 -8 50 -8Z M20 38 C36 30 64 30 80 38 L80 62 C78 76 66 80 50 80 C34 80 22 76 20 62Z"
          fill="#12b76a"
          stroke="#075e36"
          strokeWidth="1.5"
        />
        <path d="M43 -8 C47 -9 53 -9 57 -8 L57 32 C52 31.5 48 31.5 43 32Z" fill="#fff" />
        <path d="M8 34 C30 20 70 20 92 34 L89 41 C68 29 32 29 11 41Z" fill="#ffcf33" stroke="#a87a00" />
        <circle cx="50" cy="8" r="10" fill="#fff" stroke="#075e36" strokeWidth="2" />
        <text x="50" y="13" textAnchor="middle" fontSize="14" fontWeight="900" fill="#075e36">1</text>
      </>
    ),
  },
  santa: {
    front: (
      <>
        <path d="M20 24 C22 -4 46 -26 72 -20 C96 -14 106 8 108 26 C100 14 90 8 80 10 L81 24Z" fill="#d7263d" stroke="#8f1024" strokeWidth="1.5" />
        <circle cx="108" cy="30" r="10" fill="#fff" stroke="#d5dbe6" />
        <rect x="13" y="16" width="74" height="16" rx="8" fill="#fff" stroke="#d5dbe6" />
      </>
    ),
  },
  reindeer: {
    front: (
      <>
        <BothSides>
          <path d="M34 20 C30 4 18 -2 12 -24 M26 1 C16 2 6 -2 0 -10 M18 -10 C22 -14 24 -20 24 -26" fill="none" stroke="#8a5a2b" strokeWidth="7" strokeLinecap="round" />
          <path d="M24 24 C10 14 -2 18 -6 26 C2 36 14 36 26 30Z" fill="#a8713c" stroke="#6d431c" strokeWidth="1.5" />
        </BothSides>
        <path d="M18 27 C36 14 64 14 82 27" fill="none" stroke="#d7263d" strokeWidth="6" strokeLinecap="round" />
        <circle cx="50" cy="60" r="10" fill="#ff2d3f" stroke="#a30f1e" strokeWidth="1.5" />
        <circle cx="46.5" cy="56.5" r="3" fill="#fff" opacity="0.85" />
      </>
    ),
  },
  elf: {
    front: (
      <>
        <BothSides>
          <path d="M24 44 C12 38 0 30 -10 22 C-8 44 6 62 24 62Z" fill="#f3bf9a" stroke="#b67c55" strokeWidth="1.5" />
        </BothSides>
        <path d="M18 26 C26 2 44 -22 84 -28 C72 -14 76 8 82 26Z" fill="#1f9d55" stroke="#0d5c2f" strokeWidth="1.5" />
        <path d="M14 30 L22 14 L32 26 L41 12 L50 25 L59 12 L68 26 L78 14 L86 30 C64 24 36 24 14 30Z" fill="#d7263d" stroke="#8f1024" strokeWidth="1.5" strokeLinejoin="round" />
        <circle cx="85" cy="-22" r="8" fill="#ffd23f" stroke="#a87a00" strokeWidth="1.5" />
        <path d="M81 -20h8" stroke="#a87a00" strokeWidth="2" />
      </>
    ),
  },
  crown: {
    back: <Burst color="#f5c542" />,
    front: (
      <>
        <path d="M18 24 L12 -14 L31 4 L50 -22 L69 4 L88 -14 L82 24Z" fill="#ffd23f" stroke="#a87a00" strokeWidth="2" strokeLinejoin="round" />
        <path d="M18 14 C38 20 62 20 82 14 L82 28 C62 34 38 34 18 28Z" fill="#f0b400" stroke="#a87a00" strokeWidth="1.5" />
        <circle cx="50" cy="24" r="5.5" fill="#e5484d" />
        <circle cx="30" cy="22" r="4" fill="#3e9bff" />
        <circle cx="70" cy="22" r="4" fill="#3e9bff" />
        <circle cx="12" cy="-16" r="5" fill="#e5484d" />
        <circle cx="50" cy="-23" r="5" fill="#e5484d" />
        <circle cx="88" cy="-16" r="5" fill="#e5484d" />
      </>
    ),
  },
  disguise: {
    front: (
      <>
        <BothSides>
          <path d="M24 33 C30 24 42 26 47 32 L45 37 C38 32 32 33 25 38Z" fill="#2b1a10" />
          <circle cx="37" cy="47" r="13" fill="#fff" fillOpacity="0.15" stroke="#111" strokeWidth="4.5" />
          <path d="M24 45 L6 41" stroke="#111" strokeWidth="4" />
          <path d="M50 70 C42 64 30 66 22 78 C32 82 44 80 50 75Z" fill="#2b1a10" />
        </BothSides>
        <path d="M47 46 C46 54 40 60 41 66 C43 72 57 72 59 66 C60 60 54 54 53 46Z" fill="#f0a884" stroke="#a8623f" strokeWidth="1.5" />
      </>
    ),
  },
};

/** Puts a look's drawings behind and in front of a photo. */
export function Dressed({ look, children }: { look: LookId; children: ReactNode }) {
  if (look === "none") return children;
  const { back, front } = ART[look];
  const layer = (drawing: ReactNode) => (
    <svg className="look-art" viewBox="-30 -30 160 160" aria-hidden="true">
      {drawing}
    </svg>
  );
  return (
    <>
      {back && layer(back)}
      {children}
      {layer(front)}
    </>
  );
}
