# Scenes

33 scenes in `src/scenes/`. Each file starts with its props type; read it before using one. `on` props take a phrase
from the script. `img` props take an id from the assets file, plus `.cut` for a cutout. `src` props take `img/<id>`
or `clips/<id>`.

| The line | Scene | Main props |
| --- | --- | --- |
| almost anything: footage or a photo, with a grade | `Clip` | `src` or `seq`, `grade`, `zoom`, `pos`; add `keyword`, `headline` or `typed` for type |
| the hook, name withheld | `Dossier` | `portraits`, `type`, `tags`, `readout`, `code` |
| "basically the X of Y" | `Noir` | `clip`, `title`, `sub`; leave the character line to it |
| the name | `NameBanner` | `ribbon`, `name`, `img`, `nameOn` |
| three power words | `Warp` | `img`, `tiles`, `lines`, `bg` |
| a small phrase with one huge word | `PaperWords` | `items` with size and position, optional `slit` of footage |
| the whole world, the internet | `HalftoneEarth`, `EarthZoom` | `img`, `word` / `text` |
| connections, a conspiracy board | `Corkboard` | `photos`, `notes` |
| going back to a year | `Rolodex` | `from`, `to` |
| a run of months or days | `CalendarDrum` | `big`, `small`, `spin` |
| the year it all changed | `Year` | `year`, `clip` |
| "12 years later" | `Typed` | `text`, `endOn` |
| a frenzy, many things at once | `ScreenWall`, `Montage` | `screens`, `words`, `portrait` / `tiles` |
| a parade of names | `DotComs`, `BankScatter` | `sites` / `banks`, `words` |
| an absurd ad or TV moment | `SockTv` | `words`, `note` |
| a sum of money | `SlotMoney` | `clip`, `amount`, `small` |
| two people or things side by side | `Split` | `a`, `b` (stacked in 9:16) |
| it was all stacked on one thing, and fell | `Jenga` | `rows`, `lines`, `bg`, `hold` |
| a price falling | `HousingGraph` | `top`, `bottom`, `clip`, `words` |
| walking the other way | `Strips` | `img`, `crowd` |
| the clever bit, in one line | `Highlight` | `phrase`, `pages` |
| "boring" | `RedBook` | `title`, `labels`, `icon` |
| a press moment that really ran | `Magazine` | `masthead`, `lines`, `source` |
| the payoff as front-page news | `Newspaper` | `headline`, `kicker`, `clips`, `stamp` |
| three different fates | `Outcomes` | `panels` |
| an institution, huge | `BigBehind` | `img`, `words`, `roof` (the skyline, as fractions of the photo) |
| everything goes dark | `Blackout` | `tenants`, `allOn` |
| one thing knocks into the next | `Cradle` | `tint` |
| a breath | `Black` | none |
| the end | `Logo` | set in `src/scenes/Logo.tsx` |

Entries (`in`): `cut` for most; `whipL`, `whipR`, `whipU` between places; `punch` for a word that hits; `rgb` for a
turn; `flash` for time jumps; `spin` once.

Grades: `archive` (default), `bw` for the past, `teal` for machines, `night`, `red` for danger, `threshold` for a face
as a poster.

**A new scene:** copy the closest one, take everything from props, and read time from `useShot()` (`at("phrase")` is
the frame it is said). Register it in `src/scenes/index.ts`. Lay out 9:16 and 16:9 separately with `portrait`; do not
crop one from the other. Animate from the frame number only: CSS transitions do not render.
