# Aoire

To-do, but make it calm.

Aoire is a small farm for looking at work instead of a list. Each walled field is something you have taken on. Sheep still out grazing are active bets. Sheep tucked in the stone pen shipped this week. You look out from the house: the hillside is the overview, and stepping into a pasture is how you tend one thread.

## On the hillside

| On the farm | In the work |
| --- | --- |
| Sheep grazing in a field | Active bets, at most three in a field |
| Sheep tucked behind the pen's front wall and wooden gate | Shipped this week |
| Soft wool mist sitting on a field | Unchecked |
| Overgrowth | Untended. 0 is a bright meadow, then duller grass and wall tufts, then brambles, bracken and gorse |
| A sheep standing in the mud | Blocked |
| A fox perched on the field's stone wall | A real deadline |
| The farmer and the collie | Active work, and the company you keep when you step out |
| Faint sheep on the open hill | The backlog, left uncounted |
| A hawthorn, cairn, reed bend, bench, standing stone, or two pitch markers | Which field you are looking at |
| The corner tag | How many are out, and how many were penned this week |
| The gatepost sign | The field's name, once you are out in it |

The view keeps a 16:9 frame. Everything is placed in a 1600×900 design space. The felt panorama itself is 1280×720 and is scaled up to that frame. Depth scales the side-on sprites: far slopes around 0.55, mid fields around 0.7, foreground 1.0.

## Run it

```bash
npm install
npm run dev
```

Open the local URL Vite prints. `npm run build` typechecks and writes `dist/`.

## Deploy

Aoire is a static Vite build served by Cloudflare Workers Static Assets.

**Cloudflare Workers Builds.** In the Cloudflare dashboard, go to **Workers & Pages** → **Create** → **Import repository** and connect `PatrickWalker/Aoire`. Set the build command to `npm run build` and the deploy command to `npx wrangler deploy`. Pushes to `main` deploy production; pull requests get preview URLs.

**Manual deploy.** From a machine logged into the Cloudflare account:

```bash
npm run deploy
```

Preview URLs are public unless Cloudflare Access is configured.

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
public/assets/          felt panorama and side-on sprites
src/data/               state, field map, sprite manifest, typed loaders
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

Field ids follow the panorama: `upper-left`, `upper-hill`, `mid-left`, `centre`, `mid-right`, `fg-left`, `fg-right`.

- `active` — roaming sheep in that field. The scene draws at most three.
- `penned` — sheep drawn inside the stone pen, behind the front wall and gate.
- `untended` — from `0` to `1`. `0` is a bright, short meadow. Around `0.2`–`0.5` the grass dulls and tufts creep in along the walls. From `0.6` upward, brambles, bracken and gorse push inward. While `farmer` is in `status`, the field is drawn kept: work clears it back to tidy pasture, and the stored level stays put for when the work moves on.
- `status` — any of `farmer`, `fog`, `mud`, `fox`. A field may carry more than one. An empty list is a quiet field. The mist toggle still uses the `fog` key.
- `landmark` — optional: `hawthorn`, `cairn`, `bench`, `reeds`, `standing-stone`, or `pitch-markers`.
- `backlog` — how many faint sheep sit on the open hill. They are not part of the corner count.

The corner tag is computed from the state: the sum of `active` ("out") and the sum of `penned` ("penned this week").

`src/data/field-map.json` holds the panorama geometry in 1280×720 pixels: each field polygon, pen, fox perch, mist, and landmark, plus depth scales, the open-hill backlog band, and the foreground fence line. The loader scales those points into the 1600×900 frame. Sprite anchors, base scales, and the gatepost board area live in `src/data/sprites.json`.

## Looking around

**At the window** is the rolling hillside. Drag to pan, and pinch or scroll to zoom, so a narrow screen can turn across the valley. The **Aoire** chip opens layer switches for mist, fox, mud, the farmer (and the collie), the backlog, and motion. Closing a switch hides that layer. **Growth** sits with them and cycles `as written`, `kept`, `slipping`, and `overgrown`.

Click a field, or press **Evening round**, to step **out in the field**. The camera frames that pasture with the farmer, the collie, the active sheep, the wooden-gated pen, and a gatepost sign with the field's name on the board. **‹ Prev** and **Next ›**, the left and right arrow keys, step through the fields. **To the window** or Escape goes back to the hillside. The **out in the field** switch in the chip goes in and out too.

In the pasture, click the field again to read how untended it is and its status. Click it once more, click open ground, or press Escape to put the card away.

If the system asks for reduced motion, the hillside starts still. Motion in the chip starts it again.

## Saving a picture

**Save PNG** downloads the current view, window or pasture, at 1600×900. The chip, the card, and the buttons are HTML, so they are not in the frame.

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
