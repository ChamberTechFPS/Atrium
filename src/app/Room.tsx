import { useId, type ReactNode } from "react";

/** The arched niche behind the desk: crown at y 92, floor at y 556. */
const arch = "M713 556V284a190 190 0 0 1 380 0v272";
const niche = arch + "z";
const slats = Array.from({ length: 26 }, (_, i) => 1112 + i * 11);

/** Things in the room, back to front. Each one is lit by the cove behind the desk or the screen. */
function Desk({ paint }: { paint: (name: string) => string }) {
  return (
    <g>
      <ellipse
        className="roomShadow"
        cx="910"
        cy="582"
        rx="235"
        ry="15"
        opacity=".7"
        filter={paint("soft")}
      />
      {/* Legs, then the top with its lit front edge. */}
      <path
        className="roomShade"
        d="M716 404h10l-3 176h-6zM1104 404h10l-1 176h-6z"
      />
      <path
        className="roomShade"
        d="M985 404h105v52a4 4 0 0 1-4 4h-97a4 4 0 0 1-4-4z"
      />
      <path className="roomEdge" d="M985 432h105" opacity=".3" />
      <path fill={paint("walnut")} d="M706 388h418l12 8H692z" />
      <path className="roomShade" d="M692 396h444v7H692z" />
      <path className="roomEdge" d="M692 396h444" opacity=".45" />
      {/* The screen's light on the desk. */}
      <ellipse
        className="roomPale"
        cx="905"
        cy="392"
        rx="118"
        ry="5"
        opacity=".5"
        filter={paint("fine")}
      />
      {/* Books and a vase. */}
      <path className="roomShade" d="M728 383h58v7h-58zM733 377h50v6h-50z" />
      <path className="roomEdge" d="M728 383h58M733 377h50" opacity=".35" />
      <path
        className="roomShade"
        d="M752 377c-9-6-10-19-3-26l1-8h8l1 8c7 7 6 20-3 26z"
      />
      <path
        className="roomTwig"
        d="M754 344c-1-22-8-38-17-55M754 330c3-20 11-30 14-49M746 306c-6-3-10-4-15-3M760 306c5-3 8-7 14-8"
      />
      <Computer paint={paint} />
      <Screen paint={paint} />
    </g>
  );
}

function Computer({ paint }: { paint: (name: string) => string }) {
  return (
    <g>
      <rect
        fill={paint("case")}
        x="1052"
        y="306"
        width="36"
        height="84"
        rx="3"
      />
      <path className="roomEdge" d="M1053 309v78" opacity=".5" />
      <path
        className="roomLine"
        d="M1060 316v64M1064 316v64M1068 316v64M1072 316v64M1076 316v64M1080 316v64"
      />
      <circle className="roomPale" cx="1084" cy="312" r="1.1" />
    </g>
  );
}

function Screen({ paint }: { paint: (name: string) => string }) {
  return (
    <g>
      <path className="roomShade" d="M899 362h12v24h26v4h-64v-4h26z" />
      <rect
        className="roomShade"
        x="783"
        y="224"
        width="244"
        height="141"
        rx="5"
      />
      <svg x="787" y="228" width="236" height="132" viewBox="0 0 236 132">
        <rect width="236" height="132" fill={paint("sky")} />
        <circle
          className="roomSun"
          cx="158"
          cy="54"
          r="26"
          opacity=".3"
          filter={paint("soft")}
        />
        <circle className="roomSun" cx="158" cy="54" r="9.5" />
        <path
          className="hill1"
          d="M0 80l22-9 25-17 17 9 24-20 21 16 18 5 27 14 24-10 21 9 37-11v66H0z"
        />
        <path
          className="hill2"
          d="M0 88c26-3 41-16 66-15 28 1 37 13 64 13 34 0 61-15 106-10v56H0z"
        />
        <path fill={paint("lake")} d="M0 95h236v37H0z" />
        <path
          className="roomSun"
          d="M147 99h23M151 103h15M144 108h29M153 114h10"
          fill="none"
        />
        <path
          className="hill3"
          d="M0 92c24-2 38 4 58 10 21 7 45 8 62 17 9 5 13 9 16 13H0z"
        />
        <path
          className="hill3"
          d="M236 100c-15 1-25 6-36 13-12 8-28 13-40 19h76z"
        />
      </svg>
      <rect
        className="roomEdge"
        x="783.5"
        y="224.5"
        width="243"
        height="140"
        rx="5"
        opacity=".28"
      />
      {/* Keyboard and mouse. */}
      <path
        className="roomShade"
        d="M856 389h88l4 5h-96zM966 390c4-2 12-2 14 0l1 4h-16z"
      />
    </g>
  );
}

/** A lounge chair seen from behind, pulled up to the desk. */
function Chair({ paint }: { paint: (name: string) => string }) {
  return (
    <g>
      <ellipse
        className="roomShadow"
        cx="716"
        cy="676"
        rx="140"
        ry="17"
        opacity=".8"
        filter={paint("soft")}
      />
      <path className="roomShade" d="M711 630h10l3 38h-16z" />
      <ellipse className="roomShade" cx="716" cy="670" rx="58" ry="8" />
      <path className="roomEdge" d="M668 665.500c22-5 74-5 96 0" opacity=".5" />
      <path
        fill={paint("leather")}
        d="M604 548c0-24 14-36 33-38 0-64 20-116 79-116s79 50 81 116c20 2 34 14 34 38 0 48-14 76-45 87-36 9-104 9-140 0-28-11-42-39-42-87z"
      />
      <path
        fill={paint("shell")}
        d="M637 510c0-64 20-116 79-116s79 50 81 116c4 50 0 94-11 125-36 9-104 9-138 0-10-32-14-76-11-125z"
      />
      <path
        className="roomSeam"
        d="M716 395c-3 80-3 160 0 246M637 510c-3 49 1 93 11 125M797 510c4 50 0 94-11 125"
      />
      {/* Light from the niche on the edges that face it. */}
      <path
        fill="none"
        stroke={paint("rim")}
        strokeWidth="1.6"
        d="M637 510c0-64 20-116 79-116s79 50 81 116c20 2 34 14 34 38 0 30-7 56-20 72M604 548c0-24 14-36 33-38"
      />
    </g>
  );
}

function Light({
  id,
  stops,
  ...at
}: { id: string; stops: ReactNode } & Record<string, unknown>) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1" {...at}>
      {stops}
    </linearGradient>
  );
}

/**
 * The study on Home at night: a desk in an arched niche, lit from behind the arch. Only a picture.
 * lounge.css mixes its paint from the theme, so it changes with every theme.
 */
export function Room() {
  const id = useId();
  const paint = (name: string) => `url(#${id}${name})`;
  const name = (part: string) => id + part;
  return (
    <div className="room" aria-hidden="true">
      <svg viewBox="0 0 1200 750" preserveAspectRatio="xMaxYMid slice">
        <defs>
          <filter
            id={name("fine")}
            x="-20%"
            y="-200%"
            width="140%"
            height="500%"
          >
            <feGaussianBlur stdDeviation="3" />
          </filter>
          <filter
            id={name("soft")}
            x="-60%"
            y="-300%"
            width="220%"
            height="700%"
          >
            <feGaussianBlur stdDeviation="9" />
          </filter>
          <filter
            id={name("wide")}
            x="-40%"
            y="-40%"
            width="180%"
            height="180%"
          >
            <feGaussianBlur stdDeviation="26" />
          </filter>
          <radialGradient
            id={name("spill")}
            gradientUnits="userSpaceOnUse"
            cx="905"
            cy="330"
            r="620"
          >
            <stop className="stopSpill" />
            <stop offset="1" className="stopSpill" stopOpacity="0" />
          </radialGradient>
          <Light
            id={name("back")}
            stops={
              <>
                <stop className="stopBackTop" />
                <stop offset=".62" className="stopBackLow" />
                <stop offset="1" className="stopDark" />
              </>
            }
          />
          <Light
            id={name("ceiling")}
            stops={
              <>
                <stop className="stopBg" />
                <stop offset="1" className="stopBg" stopOpacity="0" />
              </>
            }
          />
          <Light
            id={name("floor")}
            stops={
              <>
                <stop className="stopFloor" />
                <stop offset="1" className="stopBg" />
              </>
            }
          />
          <Light
            id={name("mirror")}
            stops={
              <>
                <stop className="stopGlow" stopOpacity=".62" />
                <stop offset="1" className="stopGlow" stopOpacity="0" />
              </>
            }
          />
          <Light
            id={name("slat")}
            x2="1"
            y2="0"
            stops={
              <>
                <stop className="stopSlatLit" />
                <stop offset=".45" className="stopSlat" />
                <stop offset="1" className="stopDark" />
              </>
            }
          />
          <Light
            id={name("walnut")}
            x2="1"
            y2="0"
            stops={
              <>
                <stop className="stopSlat" />
                <stop offset=".5" className="stopSlatLit" />
                <stop offset="1" className="stopSlat" />
              </>
            }
          />
          <Light
            id={name("case")}
            x2="1"
            y2="0"
            stops={
              <>
                <stop className="stopSlat" />
                <stop offset=".35" className="stopDark" />
              </>
            }
          />
          <Light
            id={name("sky")}
            stops={
              <>
                <stop className="stopSkyTop" />
                <stop offset=".6" className="stopSkyLow" />
              </>
            }
          />
          <Light
            id={name("lake")}
            stops={
              <>
                <stop className="stopSkyLow" />
                <stop offset="1" className="stopSkyTop" />
              </>
            }
          />
          <Light
            id={name("shell")}
            x2="1"
            y2="0"
            stops={
              <>
                <stop className="stopDark" />
                <stop offset=".7" className="stopShell" />
                <stop offset="1" className="stopShellLit" />
              </>
            }
          />
          <Light
            id={name("leather")}
            x2="1"
            y2="0"
            stops={
              <>
                <stop className="stopDark" />
                <stop offset="1" className="stopShell" />
              </>
            }
          />
          <Light
            id={name("rim")}
            gradientUnits="userSpaceOnUse"
            x1="604"
            x2="831"
            y2="0"
            stops={
              <>
                <stop className="stopGlow" stopOpacity=".12" />
                <stop offset="1" className="stopGlow" stopOpacity=".95" />
              </>
            }
          />
          <clipPath id={name("arch")}>
            <path d={niche} />
          </clipPath>
        </defs>
        <rect className="roomWall" width="1200" height="750" />
        <rect width="1200" height="750" fill={paint("spill")} />
        {slats.map((x) => (
          <rect key={x} x={x} width="7" height="556" fill={paint("slat")} />
        ))}
        <rect width="1200" height="260" fill={paint("ceiling")} />
        {/* The floor, with the niche mirrored in it. */}
        <rect y="556" width="1200" height="194" fill={paint("floor")} />
        <path
          d="M735 556h340l46 170H689z"
          fill={paint("mirror")}
          filter={paint("wide")}
        />
        <path className="roomEdge" d="M0 556h1200" opacity=".1" />
        {/* The niche. Light comes from behind its rim, so the edge is brightest. */}
        <g clipPath={paint("arch")}>
          <path d={niche} fill={paint("back")} />
          <path
            className="roomShade"
            d="M783 236h244v150H783z"
            opacity=".4"
            filter={paint("wide")}
          />
          <path className="coveFar" d={arch} filter={paint("wide")} />
          <path className="coveNear" d={arch} filter={paint("soft")} />
        </g>
        <path className="coveRim" d={arch} />
        <Desk paint={paint} />
        <Chair paint={paint} />
      </svg>
      <i />
    </div>
  );
}
