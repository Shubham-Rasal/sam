import type { Topic } from "@/lib/posts";

/** Short edits made with Sam from free stock clips (Pexels). Files: public/samples/<id>.mp4 and .webp. */
export const SAMPLES = {
  business: { kind: "Business advice", ask: "Big captions, colour the key word" },
  duo: { kind: "Podcast, two people", ask: "Stack both speakers" },
  product: { kind: "UGC product ad", ask: "Put the word behind her" },
  gaming: { kind: "Gaming", ask: "Zoom in on the reaction" },
  routine: { kind: "UGC routine", ask: "Captions like a native post" },
  podcast: { kind: "Podcast", ask: "Add captions and a sound wave" },
  recipe: { kind: "Cooking", ask: "Show each step as he does it" },
  coach: { kind: "Fitness coach", ask: "One heavy line at a time" },
  street: { kind: "Street interview", ask: "Put the question on a card" },
  lesson: { kind: "Teaching", ask: "Write the working underneath" },
  vlog: { kind: "Vlog", ask: "Light up each word as she says it" },
  press: { kind: "News interview", ask: "Add a lower third" },
  story: { kind: "Story time", ask: "Pop the words in, push in twice" },
  quote: { kind: "Quote clip", ask: "Make it feel like a film" },
  fitness: { kind: "Gym tips", ask: "Turn it into three rules" },
  radio: { kind: "Radio show", ask: "Add an on air badge" },
} as const satisfies Record<string, { kind: string; ask: string }>;

export type SampleId = keyof typeof SAMPLES;

export const ALL_SAMPLES = Object.keys(SAMPLES) as SampleId[];

/** What to show under each group of guides. */
export const TOPIC_SAMPLES: Record<Topic, SampleId[]> = {
  agents: ["product", "business", "duo", "lesson"],
  clipping: ["duo", "podcast", "street", "gaming"],
  editing: ["recipe", "vlog", "coach", "quote"],
  specs: ["routine", "press", "story", "vlog"],
  tools: ["business", "product", "gaming", "podcast"],
  growth: ["story", "fitness", "routine", "radio"],
};
