---
name: web-references
description: Turn a source the speaker cites (blog post, docs, paper, news story, tweet) into on-screen references - clean screenshots of the right paragraphs with phrases swept in yellow highlighter as they are said, zooming in on each line. Use when a video should show its sources or quote a page.
---

# Web references

## Find the source

If the speaker names or paraphrases a source, find the original page (search for exact phrases). Read it and
note, for every place the speaker refers to it, the paragraph and the exact phrase to highlight, as written
on the page (copy it: curly quotes and dashes matter less, the tool evens them out).

Prefer the primary source (the company's post, the paper) over coverage of it. Name it on screen with
`source=` ("COURTESY: COGNITION BLOG").

## Capture

`capture_page` with one section per moment:

```json
{ "url": "https://example.com/post", "out_dir": "<project>/work/refs",
  "sections": [
    { "id": "record", "from": "RSA-260 (a 260 digit number)", "to": "roughly a billion times harder",
      "marks": ["state-of-the-art RSA public keys contain 2048 bit"] } ] }
```

- `from` / `to` are bits of text in the first and last block (paragraph, list, heading) of the crop. Keep crops
  to 1-3 paragraphs so the text stays big on screen.
- Each mark comes back as line boxes in the crop; `MISSING` means the phrase is not on the page exactly as
  given: copy it again from the page text.
- The page is shot at 2x with sticky headers and cookie banners hidden. Look at each PNG before using it.

## Place

`f.doc('record', f.at('new record') - 0.2, 'record', [(0, f.at('2048'))], 'work/refs/manifest.json', label='THE RECORD', source='Cognition blog')`

Each mark gets a highlighter sweep and a zoom when it is said. Keep a reference up only while its lines are
being said and read: one to three marks per card, then back to the speaker.

Add the page to `CREDITS.md`. Quote only short passages; a screenshot of a paragraph used to comment on it is
normal fair use, a whole article is not.
