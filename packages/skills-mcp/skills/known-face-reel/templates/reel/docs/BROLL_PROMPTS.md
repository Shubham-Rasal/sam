# B-roll and asset prompts

The render ships with licensed photos (Wikimedia Commons), free stock clips (Mixkit) and scenes drawn in code. Use the prompts below when you want a generated clip instead, or when a new subject needs a shot stock does not have.

**How to swap one in:** save the file over the id in the "replaces" column (`public/subjects/<id>/clips/<name>.mp4` or `img/<name>.jpg`) and re-render. Clips: 4-7 s, no audio. The grade, grain, vignette and camera creep are added by the template, so ask for a neutral image.

## Rules

- **Real people come from licensed photos only.** Do not generate the subject, a president or any other recognisable person. Every prompt here has no identifiable face, or an invented person.
- No logos, brand names or legible text in the prompt. Generated text is unreadable, and the template sets all type itself.
- Clippings and headlines must state things that happened. Write a made headline as the narrator's line, never as a real newspaper's.

**House style, append to every prompt:** `documentary B-roll, 35mm film look, neutral grade, natural contrast, shallow depth of field, slow deliberate camera, no text, no logos, no watermark`

**Negative:** `text, captions, watermark, logo, brand names, celebrity, recognisable public figure, extra fingers, warped hands, cartoon, HDR glow`

## Prompts that worked, by slot

Written for a banking story. Keep the shape of the prompt (one subject, one move, one light) and change the noun.

| slot | prompt |
|---|---|
| `clips/bill-details` | Extreme macro glide across engraved lines of a banknote, fibres and ink ridges visible, camera sliding left to right, raking side light |
| `clips/smoke-man` | An unidentifiable man in a dark suit in a 1940s study, face mostly lost in shadow, one hard key light from the right catching brow and cheek, slow cigar smoke, near-black background, locked-off camera |
| `clips/emoji-laugh` | Office workers seen from behind laughing at a screen, one slaps the desk, harsh fluorescent light, handheld |
| `clips/bartender` | Bartender's hands and vest only, pouring from a steel shaker behind a dark wooden bar, warm tungsten backlight, camera pushing in, head out of frame |
| `clips/phone-guy` | Invented 30-year-old man with rolled sleeves talking fast into a corded desk phone, cluttered 2005 office, medium close-up, vertical framing |
| `clips/office-party` | Three young office workers throwing banknotes in the air beside filing shelves, slow motion, direct flash look |
| `clips/bill-counter` | Macro of hands flicking through a thick stack of banknotes, shallow focus, bills blurring past the lens |
| `clips/dominoes` | Long curved line of white dominoes on black falling toward camera one by one, hard side light, vertical framing, high contrast |
| `clips/ticker` | LED stock ticker wrapping a curved stone building, amber digits scrolling, telephoto, overcast daylight |
| `clips/crossing` | High-angle telephoto of a dense crowd at a city crossing, everyone moving in different directions, slight time-lapse |
| `clips/suburbs` | Slow aerial over endless identical suburban rooftops at dusk, drone moving forward, haze on the horizon |
| `clips/station` | Silhouettes of commuters streaming through a grand station hall, strong backlight, locked-off wide shot, high contrast |
| `clips/audience` | Woman in a dark cinema laughing hard at the screen, blue light flickering on her face, black background |
| `clips/adding-machine` | Macro of fingers striking keys on a 1970s beige adding machine, dust in the light, top-down three-quarter view |
| `clips/bill-macro` | Macro pan over the treasury seal of a banknote, raking light, camera drifting right |
| `clips/flag` | American flag moving in strong wind against a clean blue sky, telephoto, slight slow motion |
| `clips/rotary`, `clips/rotary-top` | Hand dialling a green rotary phone on a dark desk, single practical lamp, dial spinning back, close-up, one side view and one top-down |
| `clips/phone-pickup` | Hand lifting the handset off a vintage desk phone, coiled cord swinging, low light, close-up |
| `clips/knobs` | Low angle across an audio mixing desk, a hand turning one knob, blue and amber light, foreground out of focus |
| `img/floor-bw` | Black-and-white press photo of a 1980s trading floor, paper slips in the air, blurred traders in jackets, no recognisable faces |
| `img/floor-tall`, `img/floor-wide` | High-angle view over a crowded exchange floor full of monitors and cables, tiny figures, one vertical and one horizontal frame |
| `img/quotron` | 1970s brokerage desk with bulky terminals and keyboards, clerk seen from behind, black-and-white |
| `img/bank-aig` | Extreme low angle up a mirrored skyscraper, converging lines, clouds reflected |

Real institutions should stay photographs of the real buildings.

## Drawn in code, no asset needed

Matrix rain and tracking box (`Dossier`), warp tunnel (`Warp`), halftone Earth, corkboard and string, rolodex, block tower and its collapse (`Jenga`), date drum, slot digits, red line graph, 3D book, torn newspaper, star field, Newton's cradle, logo. Change them through `props` in the subject file.

## Example: replacing stills in the Jeff Bezos reel

This reel uses photos where free data-centre footage does not exist. These prompts would replace them with motion. Save as `clips/<name>.mp4` and change `img/...` to `clips/...` in the shot.

| time | replaces | prompt |
|---|---|---|
| 0:01 | `img/rack-close` | Slow push along the back of a server rack, bundled white cables, small blue and green status lights blinking, dark aisle |
| 0:02, 0:53 | `img/vault.png` | Heavy steel vault door swinging shut in a 1960s concrete corridor, no people, hard side light |
| 0:37, 1:09 | `img/racks` | Dolly down an empty data-centre aisle, black racks on both sides, white floor tiles, fluorescent light |
| 0:47 | `clips/inventory` | Warehouse worker from behind checking parcels against a clipboard, tall blue shelving, soft daylight |
| 0:48 | `img/bookstore` | Slow walk toward the counter of an empty bookstore, floor-to-ceiling shelves, warm light, nobody in frame |
| 1:01 | `img/ashburn` | High aerial over large white windowless warehouse buildings beside a highway, winter light, slow drift |
| 1:06 | `clips/night-city` | City skyline at night from the air, office windows going dark floor by floor until only street lights remain |

The sock puppet, the 1999 desktop, the magazine and the building that goes dark are drawn in code (`SockTv`, `DotComs`, `Magazine`, `Blackout`).
