// Small, scalable illustrations for the two optimization destinations.
export function HardwareArt({ pc = false }: { pc?: boolean }) {
  const id = pc ? "tower" : "pad";
  return (
    <svg
      className="art"
      aria-hidden="true"
      viewBox="0 0 200 160"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2=".9" y2="1">
          <stop stopColor="currentColor" stopOpacity=".42" />
          <stop offset="1" stopColor="#151523" stopOpacity=".95" />
        </linearGradient>
      </defs>
      <g opacity=".16" strokeWidth=".7">
        {Array.from({ length: 9 }, (_, i) => (
          <path
            key={i}
            d={`M${i * 32 - 100} 160l220 -110 M${i * 32 + 50} 160l-220 -110`}
          />
        ))}
      </g>
      {pc ? (
        <g>
          <path fill="#181721" d="M47 38L111 12L163 30V120L99 149L47 128Z" />
          <path fill="url(#tower)" d="M47 38L111 12L163 30L99 58Z" />
          <path fill="url(#tower)" d="M47 38L99 58V149L47 128Z" />
          <path d="M99 58L163 30M105 62L157 40V116L105 139Z" />
          <g transform="matrix(1 .39 0 1 73 60)">
            {[12, 50].map((y) => (
              <g key={y} transform={"translate(0 " + y + ")"}>
                <circle r="17" />
                <circle r="4" fill="currentColor" />
                {[0, 60, 120, 180, 240, 300].map((a) => (
                  <path
                    key={a}
                    transform={"rotate(" + a + ")"}
                    d="M0 -4Q-8 -9 0 -15Q9 -11 2 -4"
                    fill="currentColor"
                    opacity=".42"
                  />
                ))}
              </g>
            ))}
          </g>
          <path d="M111 98L151 81V90L111 107Z M111 115L151 98 M111 121L151 104 M111 127L151 110M131 60V81M136 58V79M141 56V77M146 54V75" />
          <ellipse
            cx="118"
            cy="78"
            rx="9"
            ry="12"
            transform="rotate(17 118 78)"
            fill="url(#tower)"
          />
          <path
            strokeWidth="3"
            d="M54 48l11 4M104 22l26 10M97 25l26 10M90 28l26 10"
          />
        </g>
      ) : (
        <g transform="rotate(-15 105 80)">
          <path
            fill="#15232c"
            d="M45 51Q53 28 79 42Q104 50 131 41Q155 34 164 58Q180 100 172 130Q162 147 141 120L126 103H84L63 125Q34 153 33 121Q29 91 45 51Z"
          />
          <path
            fill="url(#pad)"
            d="M42 52Q51 26 78 37H129Q155 25 163 55L169 108Q172 144 150 121L127 95H81L54 119Q29 142 34 107Z"
          />
          <path d="M82 41L87 59H121L127 41M94 65H114" />
          <path d="M54 55H61V48H68V55H75V62H68V69H61V62H54Z" fill="#16202a" />
          {[84, 125].map((x) => (
            <g key={x}>
              <circle cx={x} cy="79" r="12" fill="#152532" />
              <circle cx={x} cy="77" r="8" fill="url(#pad)" />
            </g>
          ))}
          {[0, 90, 180, 270].map((a) => (
            <circle
              key={a}
              transform={"rotate(" + a + " 142 57)"}
              cx="142"
              cy="48"
              r="3.6"
              fill="currentColor"
            />
          ))}
        </g>
      )}
    </svg>
  );
}
