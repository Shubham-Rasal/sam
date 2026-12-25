import { AbsoluteFill, Img } from "remotion";
import { Media } from "../components/Media.tsx";
import { Key, Pin, Stage } from "../components/Type.tsx";
import { COLOR, FONT } from "../lib/fonts.ts";
import { fitKey, mix, ramp, useShot } from "../lib/shot.tsx";

type P = { screens: string[]; words?: { text: string; on: string; x: number; y: number }[]; portrait?: string; label?: string; labelOn?: string; /** dim footage behind the monitors */ wall?: string; /** the echo fans out on this word */ echoOn?: string };
/** A wall of monitors in 3D. Either giant red words fly through it, or the subject stands in front of it. */
export const ScreenWall = ({ screens, words = [], portrait: img, label, labelOn, wall = "clips/code", echoOn = "looked" }: P) => {
  const { f, h, portrait, at, asset } = useShot();
  const spots = portrait
    ? [[-290, -700, 500, 330], [300, -610, 480, 380], [-330, -300, 420, 320], [250, -200, 520, 330], [-260, 80, 540, 340], [330, 180, 420, 330], [-300, 480, 460, 380], [270, 580, 560, 370]]
    : [[-690, -330, 460, 290], [-170, -350, 440, 270], [400, -330, 520, 320], [-560, 0, 520, 310], [40, -20, 460, 290], [640, 40, 440, 290], [-420, 350, 500, 290], [330, 350, 560, 310]];
  const ph = portrait ? h * 0.72 : h * 0.98;
  return (
    <AbsoluteFill style={{ background: "#030504" }}>
      <AbsoluteFill style={{ opacity: 0.35 }}><Media src={wall} grade="night" /></AbsoluteFill>
      <Stage>
        <div style={{ perspective: 1500 }}>
          <div style={{ transformStyle: "preserve-3d", transform: `rotateY(${mix(-13, 5, ramp(f, 0, 50))}deg) rotateX(4deg) translateZ(${mix(260, 0, ramp(f, 0, 16)) + f * 1.6}px)` }}>
            {screens.map((s, i) => {
              const [x, y, sw, sh] = spots[i % spots.length], k = ramp(f, i * 1.2, 5);
              return <div key={s} style={{ position: "absolute", left: x - sw / 2, top: y - sh / 2, width: sw, height: sh, background: "#000", border: "7px solid #16181a", boxShadow: "0 0 50px rgba(120,190,255,.16)", opacity: f < i * 1.2 ? 0 : 1, overflow: "hidden", transform: `translateZ(${((i * 53) % 160) - 80}px)`, filter: `brightness(${(img ? 0.62 : 0.9) * (1 + 1.8 * (1 - k))})` }}><Media src={s} grade="archive" /></div>;
            })}
          </div>
        </div>
        {words.map((l, i) => <Key key={l.text} text={l.text} size={fitKey(l.text, portrait ? 860 : 1050, 330)} on={at(l.on)} x={portrait ? l.x * 0.5 : l.x} y={l.y} from={i % 2 ? "right" : "left"} color={COLOR.red} />)}
      </Stage>
      {img ? (
        <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center" }}>
          <div style={{ position: "relative", height: ph, transform: `scale(${1 + f * 0.0012})`, transformOrigin: "50% 100%" }}>
            {[4, 3, 2, 1].map((n) => { const k = ramp(f, at(echoOn) + n, 9); return <Img key={n} src={asset(`img/${img}`)} style={{ position: "absolute", height: ph, left: -n * 44 * k, opacity: k * 0.85, filter: "brightness(.16) drop-shadow(2px 0 0 #fff) drop-shadow(-3px 0 0 #fff)" }} />; })}
            <Img src={asset(`img/${img}`)} style={{ position: "relative", height: ph, filter: "contrast(1.15) saturate(.82) drop-shadow(0 0 26px rgba(0,0,0,.9))" }} />
          </div>
        </AbsoluteFill>
      ) : null}
      {label && f >= at(labelOn) ? <Stage><Pin x={portrait ? 60 : 130} y={portrait ? 500 : 350} rot={-2} scale={1.35 - 0.35 * ramp(f, at(labelOn), 6)}><div style={{ background: COLOR.red, color: "#fff", fontFamily: FONT.key, fontWeight: 700, fontSize: portrait ? 150 : 118, lineHeight: 1, letterSpacing: "-0.03em", padding: "6px 26px 12px" }}>{label}</div></Pin></Stage> : null}
    </AbsoluteFill>
  );
};
