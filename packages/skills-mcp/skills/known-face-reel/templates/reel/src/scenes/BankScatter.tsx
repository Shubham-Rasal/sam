import { AbsoluteFill, Img } from "remotion";
import { Paper } from "../components/Film.tsx";
import { Caret, Key, Pin, Stage, typedText } from "../components/Type.tsx";
import { COLOR, FONT } from "../lib/fonts.ts";
import { mix, ramp, useShot } from "../lib/shot.tsx";

type P = { banks: string[]; words: { text: string; on: string }[]; typed: string; typedOn: string };
export const BankScatter = ({ banks, words, typed, typedOn }: P) => {
  const { f, portrait, at, asset } = useShot();
  const last = at(words.at(-1)!.on), open = ramp(f, last, 14), t0 = at(typedOn);
  const out = portrait ? [[-370, -720, 420, 300], [340, -590, 400, 430], [-400, 480, 380, 300], [380, 420, 360, 440], [-190, 760, 460, 310], [330, 810, 380, 280]] : [[-740, -340, 460, 300], [640, -350, 420, 330], [-760, 300, 400, 300], [760, 190, 360, 380], [-180, 430, 460, 230], [330, 420, 380, 260]];
  const S = portrait ? 400 : 360;
  return (
    <AbsoluteFill>
      <Paper />
      <Stage>
        {banks.map((b, i) => { const [x, y, w, h] = out[i % out.length], on = i * 3, k = ramp(f, on, 6); return f < on ? null : <Pin key={b} x={mix((i - 2.5) * 22, x, open)} y={mix((i - 2.5) * 14, y, open)} rot={mix((i % 2 ? 1 : -1) * 3, (i % 2 ? 1 : -1) * 4, open)} scale={(1.15 - 0.15 * k) * mix(1.5, 1, open)}><Img src={asset(`img/${b}`)} style={{ width: w, height: h, objectFit: "cover", objectPosition: b === "bank-lehman" || b === "bank-aig" ? "50% 88%" : "50% 50%", filter: "contrast(1.1) saturate(.75)", boxShadow: "0 10px 28px rgba(0,0,0,.28)" }} /></Pin>; })}
        {words.map((w, i) => { const isLast = i === words.length - 1; if (!isLast && open > 0.25) return null; return <Key key={w.text} text={w.text} size={isLast ? S * 1.12 : S * 0.78} on={at(w.on)} x={isLast ? 0 : i ? 150 : -170} y={isLast ? -40 : i ? 275 : -275} color={COLOR.ink} shadow={false} from={isLast ? "scale" : "left"} />; })}
        {f >= t0 ? <Pin y={S * 0.46}><div style={{ fontFamily: FONT.sans, fontWeight: 600, fontSize: portrait ? 104 : 88, letterSpacing: "-0.06em", color: COLOR.ink }}>{typedText(typed, f, t0, t0 + 11)}<Caret f={f} /></div></Pin> : null}
      </Stage>
    </AbsoluteFill>
  );
};
