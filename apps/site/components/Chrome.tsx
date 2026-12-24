import Link from "next/link";
import { SETUP_PROMPT } from "@/lib/agents";
import { DMG_URL, RELEASES_URL } from "@/lib/links";
import { CopyButton } from "./Connect";
import { SamLogo } from "./SamLogo";

export function DownloadButton() {
  return (
    <a className="btn btn-light" href={DMG_URL}>
      <svg width="17" height="17" viewBox="0 0 17 17" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M8.500 1.500v9M4.500 7l4 4 4-4M2 15h13" />
      </svg>
      Download for Mac
    </a>
  );
}

/** The main action: one click copies a message that makes any agent install Sam. */
export function InstallButton() {
  return <CopyButton text={SETUP_PROMPT} label="Copy install message" done="Copied. Now paste it" big />;
}

function Brand() {
  return (
    <>
      <SamLogo className="brand-mark" priority />
      Sam
    </>
  );
}

export function Nav() {
  return (
    <header className="nav">
      <Link href="/" className="glass nav-logo"><Brand /></Link>
      <nav className="glass nav-links" aria-label="Primary">
        <Link href="/#try">Try it</Link>
        <Link href="/#agent">For your agent</Link>
        <Link href="/#mac">For Mac</Link>
        <Link href="/blog">Guides</Link>
        <Link href="/#faq">FAQ</Link>
      </nav>
      <div className="glass nav-end">
        <Link className="btn btn-small" href="/#agent">Install Sam</Link>
      </div>
    </header>
  );
}

/** The closing panel, with the footer inside it. */
export function Closing() {
  return (
    <footer className="mist closing">
      <h2>
        You talk. <em>Sam edits.</em>
      </h2>
      <div className="ctas">
        <InstallButton />
        <DownloadButton />
      </div>
      <div className="footer">
        <div>
          <span className="footer-brand"><Brand /></span>
          <small>© 2026 Sam</small>
        </div>
        <nav aria-label="Sam">
          <b>Sam</b>
          <Link href="/#agent">For your agent</Link>
          <Link href="/#mac">For Mac</Link>
          <a href={RELEASES_URL}>All versions</a>
        </nav>
        <nav aria-label="More">
          <b>More</b>
          <Link href="/#demo">Watch demo</Link>
          <Link href="/blog">Guides</Link>
          <Link href="/about">About</Link>
          <a href="https://x.com/bluequbit" target="_blank" rel="noopener noreferrer">X</a>
        </nav>
      </div>
    </footer>
  );
}
