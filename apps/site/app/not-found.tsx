import Link from "next/link";
import { Closing, Nav } from "@/components/Chrome";

export default function NotFound() {
  return (
    <>
      <Nav />
      <main>
        <section className="mist prose">
          <h1>This page got cut</h1>
          <p>It doesn’t exist, or it has moved.</p>
          <Link href="/" className="btn">Back to home</Link>
        </section>
      </main>
      <Closing />
    </>
  );
}
