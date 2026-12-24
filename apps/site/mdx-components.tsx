import Link from "next/link";
import type { ReactNode } from "react";
import type { MDXComponents } from "mdx/types";
import { Code } from "@/components/blog/Code";
import * as diagrams from "@/components/blog/Diagrams";
import { TrySam } from "@/components/blog/TrySam";
import { AspectCalculator, Checklist, ClipEarnings, DataTable, EditCost, FfmpegBuilder, FileSizeCalculator, FillerWords, HookBuilder, McpConfig, Picker, ScriptTimer, SrtMaker, TranscriptCut } from "@/components/blog/tools/text";
import { BrollTimeline, CaptionLab, CutSilence, FrameRates, JumpCut, KenBurns, Loudness, MatchCut, Reframe, SafeZones, SplitEdit, TextBehind } from "@/components/blog/tools/visual";
import { slugs } from "@/lib/slugs";

type A = { href?: string; children?: ReactNode };

const components = {
  a: ({ href = "", children }: A) => {
    // A guide can mention one that isn't published yet; it becomes a link when that one is.
    const guide = href.match(/^\/blog\/([a-z0-9-]+)/)?.[1];
    if (guide && !slugs().includes(guide)) return <>{children}</>;
    return href.startsWith("/") ? <Link href={href}><>{children}</></Link> : <a href={href}>{children}</a>;
  },
  pre: ({ children }: { children?: ReactNode }) => <Code>{children}</Code>,
  table: ({ children }: { children?: ReactNode }) => <div className="b-table" tabIndex={0} role="region" aria-label="Table"><table>{children}</table></div>,
  ...diagrams,
  AspectCalculator,
  Checklist,
  ClipEarnings,
  DataTable,
  EditCost,
  FfmpegBuilder,
  FileSizeCalculator,
  FillerWords,
  HookBuilder,
  McpConfig,
  Picker,
  ScriptTimer,
  SrtMaker,
  TranscriptCut,
  BrollTimeline,
  CaptionLab,
  CutSilence,
  FrameRates,
  JumpCut,
  KenBurns,
  Loudness,
  MatchCut,
  Reframe,
  SafeZones,
  SplitEdit,
  TextBehind,
  TrySam,
};

export function useMDXComponents(): MDXComponents {
  return components;
}
