# Aoire

To-do, but make it calm.

Aoire is a small farm for looking at work instead of a list. Each walled field is something you have taken on. Sheep still out grazing are active bets. Sheep tucked in the stone pen shipped this week. You look out from the house: the hillside is the overview, and stepping into a pasture is how you tend one thread.

## On the hillside

| On the farm | In the work |
| --- | --- |
| Sheep grazing in a field | Active bets, at most three in a field |
| Sheep tucked behind a quiet corner pen's front wall and wooden gate | Shipped this week. In the overview the pen is drawn only when that field has penned sheep |
| Soft wool mist sitting on a field | Unchecked |
| Overgrowth | Untended. 0 is a bright meadow, then duller grass and wall tufts, then brambles, bracken and gorse |
| A sheep standing in the mud | Blocked |
| A fox perched on the field's stone wall | A real deadline |
| The farmer and the collie | Active work, and the company you keep when you step out |
| Faint sheep on the open hill | The backlog, left uncounted |
| A hawthorn, cairn, reed bend, bench, standing stone, or two pitch markers, once a felt sprite exists | Which field you are looking at |
| The corner tag | How many are out, and how many were penned this week |
| The gatepost sign | The field's name, once you are out in it |

The view keeps a 16:9 frame. Everything is placed in a 1600×900 design space. The felt panorama itself is 1280×720 and is scaled up to that frame. Depth scales the side-on sprites: far slopes around 0.55, mid fields around 0.7, foreground 1.0.

## Shepherding

**Add a sheep** in the bar opens a form from the window or from a pasture. Choose the field, or the open ridge, then give the sheep a short title and what home (done) looks like. Out in a field, that pasture is already selected. Tap a field once you are out in it, then **Shepherd**, to tend the sheep already there. The **Ridge** button in the bar opens the upper open ridge.

- **Add a sheep** with a short title and what home (done) looks like. Optionally add a real deadline (a date and a reason it is real) and a rough horizon. A pasture holds three; a fourth waits on the ridge, uncounted.
- A sheep with a real deadline within 7 days, or overdue, puts the fox on the wall. It leaves when that sheep is penned, let go, or its date is further out.
- **Bring home** pens it. **Stuck in mud** toggles blocked with an optional note. **To the ridge** and **Pull into pasture** move it between the two. **Let go** drops it with no fuss. **Tend field** resets the overgrowth and lifts the mist.

In the state, a field with a `sheep` list takes its `active` count and its `mud` and `fox` flags from it. `ridge` lists the sheep on the upper ridge. A field with no `sheep` list is still a plain count; its sheep show as unnamed the first time you shepherd it.

## Run it

```bash
npm install
npm run dev
```

Open the local URL Vite prints. `npm run build` typechecks and writes `dist/`.

## Deploy

Aoire is a static Vite build served by Cloudflare Workers Static Assets.

**Cloudflare Workers Builds.** In the Cloudflare dashboard, go to **Workers & Pages** → **Create** → **Import repository** and connect `PatrickWalker/Aoire`. Set the build command to `npm run build` and the deploy command to `npx wrangler deploy`. Pushes to `main` deploy production. Preview URLs are switched off in `wrangler.jsonc` for now.

**Manual deploy.** From a machine logged into the Cloudflare account:

```bash
npm run deploy
```

`aoire.app` is the production custom domain. Point `www.aoire.app` at it with a redirect after the zone is ready.

## Saved farm state

The Worker in `src/worker.ts` answers `/api/farm`; every other path is a static asset. State lives in the Cloudflare D1 database `aoire` (binding `DB`, schema in `migrations/`).

- `GET /api/farm` returns `{ state, version }`. `state` is `null` while the farm is empty, and the page then shows the bundled sample.
- `PUT /api/farm` takes `{ state, version, source }`. `version` must be the one last read; if someone else wrote first the answer is `409` with the current copy, so a phone and a laptop never silently overwrite each other. Every accepted write is also kept in `farm_history`.
- The page loads from `/api/farm`, then the last copy cached in `localStorage`, then the sample. Under `npm run dev` there is no Worker, so it runs on the cache and the sample and says "this device only".
- The Aoire panel shows a quiet sync line and has **Export JSON** / **Import JSON**. Import checks the file against the field map before it saves.

**Before the first deploy**, apply the migration to the real database (once, and again for any new file in `migrations/`):

```bash
npx wrangler d1 migrations apply aoire --remote
```

Try it locally with `npx wrangler d1 migrations apply aoire --local` then `npx wrangler dev`.

## Layout

```
public/assets/          side-on sprites, and templates/ for painted backgrounds
src/data/               state, sprite manifest, typed loaders
src/data/templates/     one JSON field map per farm template
src/scene/              PixiJS scene and one file per layer
src/ui/                 the Aoire chip, field card, and export buttons
src/export/             capture, Spectra 6 dither, and the e-ink tag
```

## State

Edit `src/data/state-v3.json` and reload.

```json
{
  "backlog": 17,
  "fields": {
    "fg-left": { "active": 2, "penned": 3, "untended": 0.4, "status": ["farmer"] },
    "mid-left": { "active": 1, "penned": 3, "untended": 0, "status": ["fog"] },
    "fg-right": { "active": 1, "penned": 3, "untended": 0.4, "status": ["mud"] }
  }
}
```

A field is a key in `fields`. On the painted Hillside the keys are its slot names: `upper-left`, `upper-hill`, `mid-left`, `centre`, `mid-right`, `fg-left`, `fg-right`. On any other template, or when the key is not a slot name, the field takes the next free slot (see [Templates](#templates)).

- `template` — optional, top level: `smallholding`, `hillside`, `valley`, or `jumbo`. Left out, the smallest template with room for every field is used.
- `name` — optional, per field: what the gatepost sign and card say, such as `"Life admin"`. Left out, it is the slot's own name.
- `slot` — optional, per field: the slot to stand on. Left out, it is the key if that is a slot, then the next free slot.

- `active` — roaming sheep in that field. The scene draws at most three.
- `penned` — sheep drawn inside the stone pen, behind the front wall and gate.
- `untended` — from `0` to `1`. `0` is a bright, short meadow. Around `0.2`–`0.5` the grass dulls and tufts creep in along the walls. From `0.6` upward, brambles, bracken and gorse push inward. While `farmer` is in `status`, the field is drawn kept: work clears it back to tidy pasture, and the stored level stays put for when the work moves on.
- `status` — any of `farmer`, `fog`, `mud`, `fox`. A field may carry more than one. An empty list is a quiet field. The mist toggle still uses the `fog` key.
- `landmark` — optional: `hawthorn`, `cairn`, `bench`, `reeds`, `standing-stone`, or `pitch-markers`. The hillside draws it only when a matching felt sprite is in the manifest.
- `backlog` — how many faint sheep sit on the open hill. They are not part of the corner count.

The corner tag is computed from the state: the sum of `active` ("out") and the sum of `penned` ("penned this week").

The geometry lives in the template files, described below. Sprite anchors, base scales, and the gatepost board area live in `src/data/sprites.json`.

## Templates

The farm can grow and shrink without a map being generated. Four handcrafted layouts ship, each with its own background and its own field map:

| Template | Slots | Background |
| --- | --- | --- |
| `smallholding` | 4 | Placeholder |
| `hillside` | 7 | Painted. The original window view |
| `valley` | 9 | Placeholder |
| `jumbo` | 14 | Placeholder. For arriving on day one with a lot of threads |
| `panorama` | 42 | Placeholder. Six stitched valley sections of seven pastures, for up to ~40 fields |

**Choosing one.** The state's `template` wins. Without it, the smallest template with room for every field is used, so 5 to 7 fields is the Hillside and 8 or 9 is the Valley. A state with more fields than the largest template is an error. The Aoire chip has a **template** list that previews each one with the same fields. It leaves the state alone and keeps the choice in the address as `?template=valley`. **automatic** goes back to the state. A template too small for the fields is greyed out.

**Slots.** Each field in the state stands on one slot of the template. A field's `slot` is used first, then a key that is itself a free slot name, then the next free slot in the order they are listed in the template file. A slot with no field on it is open hill: no wall, no pen, no sheep, no overgrowth, and it cannot be clicked.

On the placeholder templates the walls are drawn from the field polygons, so an empty slot really is open hill. A painted background has its walls in the picture. On the Hillside, an empty slot therefore still shows its painted wall, with nothing inside it. Walls only disappear with art that paints each slot without one.

**Files.** A template is one JSON file in `src/data/templates/`, listed in `src/data/templates.ts`. Its painted background, if it has one, is in `public/assets/templates/`. All coordinates are pixels in the 1280×720 frame of the background.

```json
{
  "id": "valley",
  "title": "Valley",
  "background": { "kind": "placeholder" },
  "size": { "width": 1280, "height": 720 },
  "fields": [ { "id": "v1", "name": "top-left", "depth": "far", "scale": 0.44, "...": "..." } ],
  "openHill": { "polygon": [[20, 128], [1260, 128], [1260, 178], [20, 178]], "scale": 0.07, "alpha": 0.62, "suggestedSheep": [] },
  "foregroundFrame": { "topEdgeY": 600 }
}
```

- `id`, `title` — the id is what `state.template` and `?template=` use.
- `background` — `{ "kind": "painted", "url": "/assets/templates/<id>.jpg" }` or `{ "kind": "placeholder" }`. A placeholder is drawn in code in the felt palette, with a banner reading "PLACEHOLDER ART" so it is never mistaken for finished art.
- `fields` — the slots. In the order unplaced fields are given them. Each has:
  - `id`, `name`, `depth` (`far`, `mid`, or `foreground`), and `scale`. Sprites in the field are drawn at their base size times `scale`: about 0.55 on far slopes, 0.7 mid, 1.0 in the foreground. Smaller fields want a smaller scale.
  - `polygon` — the safe interior, inside the walls. Sheep, the farmer and the collie stay inside it, and a click inside it picks the field.
  - `bounds` — `[x0, y0, x1, y1]` around the polygon. The close-up frames this, and the first roam slots are found inside it.
  - `pen` — the point the pen stands on, at the bottom centre of the pen. The pen sprite is drawn and sized for you.
  - `foxPerch` — a point on the wall where the fox sits.
  - `mist` — where the wool mist settles.
  - `landmark` — optional: the ground point for the field's landmark.
  - `sign` — optional: the gatepost sign. By default it stands beside the pen.
- `openHill` — the unwalled band where backlog sheep graze, as a `polygon` with a sheep `scale` and `alpha`, and optional `suggestedSheep` points.
- `foregroundFrame.topEdgeY` — optional: where a painted foreground fence starts, so sprites stay behind it. Leave it out when there is no fence.

The counter tag is always in the top-right corner, so keep the open hill band and the first row of fields clear of it.

**Adding a template.**

1. Paint the background at 1280×720 and save it as `public/assets/templates/<id>.jpg`.
2. Copy `src/data/templates/valley.json` to `<id>.json`. Set `id`, `title`, and `"background": { "kind": "painted", "url": "/assets/templates/<id>.jpg" }`.
3. For each wall in the painting, trace a `polygon` just inside it and fill in `bounds`, `pen`, `foxPerch`, `mist`, `landmark`, `depth`, and `scale`. List the slots in the order you want them filled.
4. Trace the `openHill` band, and add `foregroundFrame` if the painting has a fence along the bottom.
5. Import the file in `src/data/templates.ts` and add it to `TEMPLATE_FILES`. Capacity is the number of slots, and templates are sorted by it, so there is nothing else to register.
6. Run `npm run dev` and open `?template=<id>`. Check every slot with a state that fills it, a state that leaves some empty, and each field's close-up.

**Art each placeholder needs.** To replace a placeholder, paint these and re-trace the coordinates over them. The numbers below are the current placeholder layout, which the painting should follow or replace.

| Template | Painted art | Field map |
| --- | --- | --- |
| `smallholding` | 4 big, easy walled pastures in two rows, each about 550×220 px, with room for three sheep, a pen, and a close-up. Sky and rolling ridge above, and an unwalled ridge band at y 128–178 | Slots `s1`–`s4`, scales 0.6 and 0.75 |
| `valley` | 9 walled pastures in three rows of three, each about 360×140 px, stepping down the valley. Same sky and ridge band | Slots `v1`–`v9`, scales 0.44, 0.5, 0.56 by row |
| `jumbo` | 14 smaller pastures in rows of 5, 5, and 4, each about 220×140 px. Keep wide lanes between them so the overview stays calm, and keep the middle of each field open | Slots `j1`–`j14`, scales 0.3, 0.33, 0.36 by row |

The sprites are shared and scaled by each field's `scale`, so a painting with differently sized pastures only needs its `scale` values adjusted, not new sprites.

The limit is the number of slots in one 1280×720 picture, except for a template with `"sections"`. The Panorama is `sections` pictures wide: the frame is always one 1280×720 section, and the camera travels along the rest. A field's coordinates in section `n` (counting from 1) start at x = (n − 1) × 1280. Its placeholder art is drawn across the whole width with a stone cairn on the ridge at each seam, and `scripts/gen-panorama.mjs` rebuilds `panorama.json` from the Valley's pasture shapes. Painted backgrounds are still one section wide.

## Land Registry

The **Land Registry** button in the bar lists every field. From it you can:

- **Add a field.** Give it a name (it is stamped on the gatepost sign), an optional short note (shown on its card), and either the next free pasture or a valley section. The Panorama's picker shows how many pastures are free in each section.
- **Rename** a field or edit its note, then **Save**.
- **Visit** a field to step out into it.
- **Return to hill.** The pasture goes back to quiet open hill. The field moves to a *Returned to open hill* list, where **Wall off again** brings it back with its name, note, and sheep.

The registry is stored apart from the farm state, so a name and a sheep count never overwrite each other. `GET`/`PUT /api/registry` take `{ registry, version }` with the same version check as `/api/farm`, in the D1 table `registry` (`migrations/0002_registry.sql`; apply it with `npx wrangler d1 migrations apply aoire --remote`). Until the registry is first used, the fields come from the farm state, and the first edit saves them as the registry. Once there is one, it decides which fields exist: a field in the farm state that is not in the registry is left out. Sheep counts, status, and landmark still come from the farm state, and a registry field with none starts quiet.

```json
{
  "fields": [{ "id": "taxes", "name": "Tax returns", "place": 14, "note": "Year-end filing" }],
  "archived": [{ "id": "old-idea", "name": "Old idea", "place": 3, "archivedAt": "2026-12-26T10:00:00.000Z" }]
}
```

`place` is the field's pasture as the nth slot (from 0) of whichever template is drawn, so archiving a neighbour never moves it, and a high place grows the farm into a larger template on its own. The same `place` and `note` keys work in the farm state's fields. **Import JSON** also replaces the registry with the imported fields, and drops the returned list.

## Looking around

**At the window** is the rolling hillside. Drag to pan, and pinch or scroll to zoom, so a narrow screen can turn across the valley. On the Panorama a strip of numbered buttons jumps to a valley section, the ‹ and › buttons or the left and right arrow keys move one section, and a sideways scroll pans along the valley. The corner tag stays in the frame as you pan. The **Aoire** chip opens layer switches for mist, fox, mud, the farmer (and the collie), the backlog, and motion. Closing a switch hides that layer. **Growth** sits with them and cycles `as written`, `kept`, `slipping`, and `overgrown`.

Click a field, or press **Evening round**, to step **out in the field**. The camera frames that pasture with the farmer, the collie, the active sheep, the wooden-gated pen, and a modest gatepost sign with the field's name on the board. **‹ Prev** and **Next ›**, the left and right arrow keys, step through the fields. **To the window** or Escape goes back to the hillside. The **out in the field** switch in the chip goes in and out too. **Add a sheep** stays in the bar in both views.

In the pasture, click the field again to read how untended it is and its status. Click it once more, click open ground, or press Escape to put the card away.

If the system asks for reduced motion, the hillside starts still. Motion in the chip starts it again.

## Saving a picture

**Save PNG** downloads the current view, window or pasture, at 1600×900. On the Panorama that is the valley section in view. The chip, the card, and the buttons are HTML, so they are not in the frame.

**E-ink** downloads an 800×450 PNG of the current view. It is rendered at that size, then Floyd–Steinberg dithered onto the six Spectra 6 inks:

| Ink | Hex |
| --- | --- |
| Black | `#000000` |
| White | `#ffffff` |
| Yellow | `#ffff00` |
| Red | `#ff0000` |
| Blue | `#0000ff` |
| Green | `#00ff00` |

The nearest ink is chosen in OKLab, so the fields stay green. The error itself spreads in sRGB, and each row runs the opposite direction of the one above it.

The corner tag, or the field name on the gatepost board, is left out of the dither and stamped on afterwards in pure panel inks, so the text stays sharp. For this export only, the backlog sheep are drawn solid and a little larger, and overgrown fields (0.6 and up) lose the olive wash and get darker brambles. The screen and **Save PNG** are unaffected.
