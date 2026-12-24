"use client";

import Image from "next/image";
import { useState } from "react";
import { Card, Range, Segmented } from "./ui";

export function TextBehind({ text = "TALK", size = 37, height = 5 }: { text?: string; size?: number; height?: number }) {
  const [word, setWord] = useState(text);
  const [big, setBig] = useState(size);
  const [top, setTop] = useState(height);
  const [order, setOrder] = useState<"behind" | "front">("behind");

  return (
    <Card title="Text behind a person" hint="Three layers: the frame, your text, then the person cut out on top.">
      <div className="tv-split">
        <div className="tv-phone">
          <Image className="tv-fill" src="/blog/tv-back.webp" alt="A man in a cream jacket talking in front of a curtain" width={720} height={1280} />
          <p className="tv-bigword" style={{ top: `${top}%`, fontSize: `${big}cqw`, zIndex: order === "front" ? 2 : 0 }}>{word}</p>
          <Image className="tv-fill tv-cutout" src="/blog/tv-person.webp" alt="" width={720} height={1280} />
        </div>
        <div className="tv-side">
          <label className="tv-field">
            <span>Text</span>
            <input type="text" value={word} maxLength={16} onChange={(e) => setWord(e.target.value)} />
          </label>
          <Range label="Size" value={big} min={10} max={50} onChange={setBig} show={`${big}% of width`} />
          <Range label="Height from top" value={top} min={2} max={70} onChange={setTop} show={`${top}%`} />
          <Segmented label="Layer order" value={order} onChange={setOrder} options={[["behind", "Behind"], ["front", "In front"]]} />
        </div>
      </div>
    </Card>
  );
}
