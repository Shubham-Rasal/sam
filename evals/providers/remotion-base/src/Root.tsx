import { AbsoluteFill, Composition } from "remotion";
const Main = () => <AbsoluteFill style={{ backgroundColor: "black" }} />;
export const Root = () => <Composition id="Main" component={Main} durationInFrames={90} fps={30} width={1280} height={720} />;
