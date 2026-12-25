import { AbsoluteFill } from "remotion";
import { Paper } from "../components/Film.tsx";
import { Caret, Pin, Stage, typedText } from "../components/Type.tsx";
import { COLOR, FONT } from "../lib/fonts.ts";
import { useShot } from "../lib/shot.tsx";

type P = { text: string; bg?: "paper" | "black"; endOn: string };
export const Typed = ({ text, bg = "paper", endOn }: P) => {
  const { f, portrait, at } = useShot();
  const paper = bg === "paper";
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      {paper ? <Paper /> : null}
      <Stage scale={1 + f * 0.002}><Pin><div style={{ fontFamily: FONT.sans, fontWeight: 600, fontSize: portrait ? 122 : 116, letterSpacing: "-0.06em", color: paper ? COLOR.ink : "#fff" }}>{typedText(text, f, 1, at(endOn, 20) + 8)}<Caret f={f} /></div></Pin></Stage>
    </AbsoluteFill>
  );
};
