import { loadFont as inter } from "@remotion/google-fonts/InterTight";
import { loadFont as narrow } from "@remotion/google-fonts/ArchivoNarrow";
import { loadFont as mono } from "@remotion/google-fonts/JetBrainsMono";
import { loadFont as didone } from "@remotion/google-fonts/BodoniModa";
import { loadFont as news } from "@remotion/google-fonts/PlayfairDisplay";
import { loadFont as digits } from "@remotion/google-fonts/Oswald";
import { loadFont as poster } from "@remotion/google-fonts/Anton";
import { loadFont as black } from "@remotion/google-fonts/UnifrakturCook";

const latin = { subsets: ["latin"] as "latin"[] };
export const FONT = {
  /** captions + small paper words */ sans: inter("normal", { ...latin, weights: ["500", "600", "800"] }).fontFamily,
  /** giant keywords */ key: narrow("normal", { ...latin, weights: ["700"] }).fontFamily,
  /** dossier, terminals, typed lines */ mono: mono("normal", { ...latin, weights: ["500", "700"] }).fontFamily,
  /** money */ didone: didone("normal", { ...latin, weights: ["400"] }).fontFamily,
  /** print */ news: news("normal", { ...latin, weights: ["400", "700", "900"] }).fontFamily,
  digits: digits("normal", { ...latin, weights: ["700"] }).fontFamily,
  poster: poster("normal", latin).fontFamily,
  masthead: black("normal", { ...latin, weights: ["700"] }).fontFamily,
};
export const COLOR = { red: "#e5071b", cyan: "#2fe6ff", yellow: "#ffd60a", ink: "#0b0b0c", paper: "#eeece6", white: "#fff" };
export const color = (c?: string, fallback = COLOR.white) => (c ? ((COLOR as Record<string, string>)[c] ?? c) : fallback);
