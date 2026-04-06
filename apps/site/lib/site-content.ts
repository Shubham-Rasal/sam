/** Static copy for marketing subpages — SAM agentic video editor (public beta, not open source). */

export type PageSection = { heading: string; paragraphs: string[] };

export type SitePage = {
  title: string;
  description: string;
  sections: PageSection[];
};

const p = (lines: string[]): PageSection["paragraphs"] => lines;

export const mainPages: Record<string, SitePage> = {
  features: {
    title: "Features",
    description: "What SAM does — agentic editing, local workspace, Remotion preview, and more.",
    sections: [
      {
        heading: "Agent chat that executes",
        paragraphs: p([
          "SAM connects an AI assistant to real editor tools: timeline mutations, stock search and media import, TTS with captions, transcript search, perception over media, and undo when you need to rewind.",
        ]),
      },
      {
        heading: "Explore and Edit modes",
        paragraphs: p([
          "Explore mode is for story planning: scripts, segments, sourcing from your workspace or stock. Edit mode applies changes directly to the timeline with approval gates on sensitive operations.",
        ]),
      },
      {
        heading: "Preview and export",
        paragraphs: p([
          "Composition preview is Remotion-backed so the timeline and output stay aligned. Export runs through your local project — no mandatory hosted timeline.",
        ]),
      },
    ],
  },
  workflows: {
    title: "Workflows",
    description: "Explore, Edit, and Ship — how work moves through SAM.",
    sections: [
      {
        heading: "Explore",
        paragraphs: p([
          "Start from a script or idea. Break it into segments, attach visual intent, search workspace footage, and pull stock when needed. Story tools keep planning separate from destructive timeline edits.",
        ]),
      },
      {
        heading: "Edit",
        paragraphs: p([
          "Use natural language or the UI to add clips, split, captions, voiceover, and overlays. The agent uses the same operations you would — with confirmations where configured.",
        ]),
      },
      {
        heading: "Ship",
        paragraphs: p([
          "Preview in the player, validate timing, then render and export. Assets stay under your project paths so you always know where files live.",
        ]),
      },
    ],
  },
  beta: {
    title: "Public beta",
    description: "SAM is in public beta — not generally available yet.",
    sections: [
      {
        heading: "How it works",
        paragraphs: p([
          "We’re onboarding testers in waves. Join the beta to get install instructions and updates when your cohort is invited. There is no public app store release or open download yet.",
        ]),
      },
      {
        heading: "What to expect",
        paragraphs: p([
          "Desktop builds for macOS and Windows (Electron). Some features need API keys you supply (models, stock, TTS). Feedback during beta directly shapes stability and polish before a wider launch.",
        ]),
      },
    ],
  },
  docs: {
    title: "Documentation",
    description: "How SAM and the agent behave during the beta.",
    sections: [
      {
        heading: "Getting oriented",
        paragraphs: p([
          "Beta participants receive onboarding notes with the build. In-app, Explore vs Edit behavior follows the same rules: story planning tools in one mode, timeline tools in the other, with approvals where it matters.",
        ]),
      },
      {
        heading: "Agent capabilities",
        paragraphs: p([
          "The assistant invokes structured editor operations — not vague text-only suggestions. Exact tool names and parameters are documented for beta testers in the materials we ship with the app.",
        ]),
      },
    ],
  },
  "agent-tools": {
    title: "Agent tools",
    description: "What the assistant can invoke in SAM.",
    sections: [
      {
        heading: "Edit mode",
        paragraphs: p([
          "Timeline: add or delete clips, split, captions, overlays, audio placement, navigation. Media: search workspace and stock, import footage, TTS and word-timed captions. Perception: transcripts, analysis, frames, subclips, undo.",
        ]),
      },
      {
        heading: "Explore mode",
        paragraphs: p([
          "Story tools: set script, segments, update segments with clips, summaries, and saved plans — without calling timeline mutation tools until you switch context intentionally.",
        ]),
      },
    ],
  },
  faq: {
    title: "FAQ",
    description: "Common questions about SAM.",
    sections: [
      {
        heading: "Agent and data",
        paragraphs: p([
          "The assistant runs tools with approval on sensitive edits. Files stay in your workspace unless you configure external APIs. See the home page FAQ for more.",
        ]),
      },
    ],
  },
  privacy: {
    title: "Privacy",
    description: "Privacy practices for SAM.",
    sections: [
      {
        heading: "Local-first",
        paragraphs: p([
          "SAM is designed around a local workspace: your videos, projects, and SQLite state stay on your machine. Optional network calls (e.g. model or stock APIs) use keys you provide.",
        ]),
      },
      {
        heading: "No mandatory cloud timeline",
        paragraphs: p([
          "There is no requirement to upload your timeline to a vendor cloud to edit. Third-party services are optional and configured by you.",
        ]),
      },
    ],
  },
  security: {
    title: "Security",
    description: "Security considerations when using SAM.",
    sections: [
      {
        heading: "Secrets",
        paragraphs: p([
          "Store API keys in environment files or your OS secret store. Don’t paste keys into shared documents. Rotate keys if they leak.",
        ]),
      },
      {
        heading: "Agent actions",
        paragraphs: p([
          "Review approvals before destructive operations. The agent can modify timelines and export media; treat prompts like running automation with file access.",
        ]),
      },
    ],
  },
  contact: {
    title: "Contact",
    description: "Reach the SAM team.",
    sections: [
      {
        heading: "Beta and support",
        paragraphs: p([
          "For beta access, feedback, or partnership questions, use the channel we share with testers (e.g. email or form — add your real contact here). This site is a placeholder until you wire a form or help desk.",
        ]),
      },
    ],
  },
  terms: {
    title: "Terms of service",
    description: "Terms for using SAM software and this site.",
    sections: [
      {
        heading: "Software",
        paragraphs: p([
          "SAM is proprietary software offered during a public beta. It is not open source. Your use is subject to the beta agreement and any license terms provided with the build. You are responsible for compliance with third-party APIs, media rights, and export rules in your jurisdiction.",
        ]),
      },
      {
        heading: "This website",
        paragraphs: p([
          "This marketing site is informational. Joining the beta may require a separate sign-up. Replace this section with your legal entity’s terms when you publish them.",
        ]),
      },
    ],
  },
};

export const useCasePages: Record<string, SitePage> = {
  "youtube-social": {
    title: "YouTube & social cuts",
    description: "Fast assembly for short-form and social video.",
    sections: [
      {
        heading: "Why SAM",
        paragraphs: p([
          "Use Explore to rough a script into segments, pull stock or workspace clips, then Edit to tighten pacing, captions, and voiceover. Ship when the preview matches what you want to post.",
        ]),
      },
    ],
  },
  courses: {
    title: "Course & tutorial videos",
    description: "Structured lessons and walkthroughs.",
    sections: [
      {
        heading: "Workflow",
        paragraphs: p([
          "Plan chapters in storyboard form, attach B-roll queries per segment, and iterate on the timeline with transcript-aware edits. TTS can help draft narration drafts locked to captions.",
        ]),
      },
    ],
  },
  "internal-comms": {
    title: "Internal comms",
    description: "Updates and demos for teams.",
    sections: [
      {
        heading: "Local control",
        paragraphs: p([
          "Keep sensitive footage on disk inside the workspace. Share exports selectively; no required upload of raw timelines to a vendor cloud.",
        ]),
      },
    ],
  },
  "rough-assembly": {
    title: "Rough assembly",
    description: "String clips together before fine cut.",
    sections: [
      {
        heading: "Agent-assisted",
        paragraphs: p([
          "Ask the agent to place takes, split dead air, and layer scratch voiceover. You stay in the driver’s seat for creative decisions and approvals.",
        ]),
      },
    ],
  },
  "b-roll": {
    title: "B-roll assembly",
    description: "Match coverage to script beats.",
    sections: [
      {
        heading: "Sourcing",
        paragraphs: p([
          "Search the workspace first, then stock providers when needed. Import into the tree and let the agent snap clips to segment boundaries.",
        ]),
      },
    ],
  },
};

export const mainPageSlugs = Object.keys(mainPages);
export const useCaseSlugs = Object.keys(useCasePages);
