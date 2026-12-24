import Link from "next/link";
import { DEMO_VIDEO_URL } from "@/lib/links";
import { earlyAccessHref } from "@/lib/x-early-access";
import { SamLogo } from "./SamLogo";

export function AccessButton({ small = false }: { small?: boolean }) {
  return (
    <a className={small ? "btn btn-small" : "btn"} href={earlyAccessHref()} target="_blank" rel="noopener noreferrer">
      Get early access
    </a>
  );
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
        <Link href="/#how">How it works</Link>
        <Link href="/#adds">What it adds</Link>
        <Link href="/#use">Where it runs</Link>
        <Link href="/#faq">FAQ</Link>
      </nav>
      <div className="glass nav-end">
        <a className="nav-demo" href={DEMO_VIDEO_URL} target="_blank" rel="noopener noreferrer">Watch demo</a>
        <AccessButton small />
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
      <AccessButton />
      <div className="footer">
        <div>
          <span className="footer-brand"><Brand /></span>
          <small>© 2026 Sam</small>
        </div>
        <nav aria-label="Sam">
          <b>Sam</b>
          <Link href="/#how">How it works</Link>
          <Link href="/#adds">What it adds</Link>
          <Link href="/#use">Where it runs</Link>
        </nav>
        <nav aria-label="More">
          <b>More</b>
          <Link href="/about">About</Link>
          <a href={DEMO_VIDEO_URL} target="_blank" rel="noopener noreferrer">Watch demo</a>
          <a href="https://x.com/bluequbit" target="_blank" rel="noopener noreferrer">X</a>
        </nav>
      </div>
    </footer>
  );
}
