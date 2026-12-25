import type { ComponentType } from "react";
import { BankScatter } from "./BankScatter.tsx";
import { BigBehind } from "./BigBehind.tsx";
import { Blackout } from "./Blackout.tsx";
import { Black } from "./Black.tsx";
import { CalendarDrum } from "./CalendarDrum.tsx";
import { Clip } from "./Clip.tsx";
import { Corkboard } from "./Corkboard.tsx";
import { Cradle } from "./Cradle.tsx";
import { Dossier } from "./Dossier.tsx";
import { DotComs } from "./DotComs.tsx";
import { EarthZoom } from "./EarthZoom.tsx";
import { HalftoneEarth } from "./HalftoneEarth.tsx";
import { Highlight } from "./Highlight.tsx";
import { HousingGraph } from "./HousingGraph.tsx";
import { Jenga } from "./Jenga.tsx";
import { Logo } from "./Logo.tsx";
import { Magazine } from "./Magazine.tsx";
import { Montage } from "./Montage.tsx";
import { NameBanner } from "./NameBanner.tsx";
import { Newspaper } from "./Newspaper.tsx";
import { Noir } from "./Noir.tsx";
import { Outcomes } from "./Outcomes.tsx";
import { PaperWords } from "./PaperWords.tsx";
import { RedBook } from "./RedBook.tsx";
import { Rolodex } from "./Rolodex.tsx";
import { ScreenWall } from "./ScreenWall.tsx";
import { SlotMoney } from "./SlotMoney.tsx";
import { SockTv } from "./SockTv.tsx";
import { Split } from "./Split.tsx";
import { Strips } from "./Strips.tsx";
import { Typed } from "./Typed.tsx";
import { Warp } from "./Warp.tsx";
import { Year } from "./Year.tsx";

/** `scene` in the shot list -> component. Add a scene by dropping a file here and listing it. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const SCENES: Record<string, ComponentType<any>> = { BankScatter, BigBehind, Black, Blackout, CalendarDrum, Clip, Corkboard, Cradle, Dossier, DotComs, EarthZoom, HalftoneEarth, Highlight, HousingGraph, Jenga, Logo, Magazine, Montage, NameBanner, Newspaper, Noir, Outcomes, PaperWords, RedBook, Rolodex, ScreenWall, SlotMoney, SockTv, Split, Strips, Typed, Warp, Year };
