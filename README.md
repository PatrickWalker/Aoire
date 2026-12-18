# Aoire

To-do, but make it calm.

Aoire is a small farm for looking at work instead of a list. Each walled field is something you have taken on. Sheep still out grazing are active bets. Sheep in the stone pen shipped this week. The cottage is home, and the chimney is still lit.

## On the hillside

| On the farm | In the work |
| --- | --- |
| Sheep grazing in a field | Active bets, at most three in a field |
| Sheep tucked in the stone pen | Shipped this week |
| The pen gate swung open | The field is being worked right now |
| Fog sitting on a field | Unchecked |
| Overgrowth | Untended. 0 is a bright meadow, then longer grass along the wall, then brambles |
| A sheep standing in the mud | Blocked |
| A fox by the wall | A real deadline |
| The farmer and two sheepdogs | Active work |
| Faint sheep on the open hill | The backlog, left uncounted |
| A hawthorn, cairn, reed bend, bench, standing stone, or two pitch markers | Which field you are looking at |
| The corner tag | How many are out, and how many were penned this week |

The view keeps a 16:9 frame. Everything is placed in a 1600×900 design space. The painted background itself is 1280×720 and is scaled up to that frame.

## Run it

```bash
npm install
npm run dev
```

Open the local URL Vite prints. `npm run build` typechecks and writes `dist/`.

## Layout

```
public/assets/          painted background and felt sprites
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
    "1": { "active": 2, "penned": 3, "untended": 0.4, "status": ["farmer"] },
    "3": { "active": 1, "penned": 3, "untended": 0.4, "status": ["mud"] },
    "4": { "active": 2, "penned": 2, "untended": 0.9, "status": [] }
  }
}
```

- `active` — roaming sheep in that field. The scene draws at most three, using the field's roam slots.
- `penned` — sheep drawn inside the stone pen.
- `untended` — from `0` to `1`. `0` is a bright, short meadow. Around `0.2`–`0.5` the grass dulls and longer tufts creep in along the walls. From `0.6` upward, brambles, bracken and gorse push inward from the walls. While `farmer` is in `status`, the field is drawn kept: work clears it back to tidy pasture, and the stored level stays put for when the work moves on.
- `status` — any of `farmer`, `fog`, `mud`, `overgrowth`, `fox`. A field may carry more than one. An empty list is a quiet field.
- `landmark` — optional: `hawthorn`, `cairn`, `bench`, `reeds`, `standing-stone`, or `pitch-markers`. It is drawn at the field's `landmark` point in the field map, and sheep, dogs, and the farmer keep off it. To swap in a painted sprite, add `landmark-<name>.png` to `public/assets/sprites/` and list it in `sprites.json`.
- `backlog` — how many faint sheep sit on the open hill. They are not part of the corner count.

The corner tag is computed from the state: the sum of `active` ("out") and the sum of `penned` ("penned this week").

`src/data/field-map.json` holds the geometry in the same 1600×900 frame: each field polygon (a safe interior inside the walls), the pen ellipse, the gate point at the front of each pen, roam slots as `[x, y, headingDegrees]`, the cottage and chimney, the open hill and the rocks to avoid, and the corner reserved for the tag. Field 6's pen is not painted into the background, so the scene places `pen-stone.png` there. Sprite anchors and on-screen widths live in `src/data/sprites.json`.

## Looking around

The **Aoire** chip opens layer switches for fog, fox, mud, the farmer (and the dogs), the backlog, and motion. Closing a switch hides that layer. **Growth** sits with them and cycles `as written`, `kept`, `slipping`, and `overgrown`. As written follows each field's `untended` level. The other three preview that stage on every field. None of this changes the state, or the count on the tag.

Click a field to move in close. A wooden tag names it and gives its active and penned counts, and the corner tally steps aside. **‹ Prev** and **Next ›**, the left and right arrow keys, or a sideways swipe step through the fields. **Overview** or Escape goes back to the whole hillside. The **close-up** switch in the chip goes in and out too.

In close-up, click the field again to read how untended it is and its status. Click it once more, click open ground, or press Escape to put the card away.

If the system asks for reduced motion, the hillside starts still. Motion in the chip starts it again.

## Saving a picture

**Save PNG** downloads the current view, hillside or close-up, at 1600×900. The chip, the card, and the buttons are HTML, so they are not in the frame.

**E-ink** downloads an 800×450 PNG of the current view. It is rendered at half resolution, then Floyd–Steinberg dithered onto the six Spectra 6 inks:

| Ink | Hex |
| --- | --- |
| Black | `#000000` |
| White | `#ffffff` |
| Yellow | `#ffff00` |
| Red | `#ff0000` |
| Blue | `#0000ff` |
| Green | `#00ff00` |

The nearest ink is chosen in OKLab, so the fields stay green and the paths stay yellow. The error itself spreads in sRGB, and each row runs the opposite direction of the one above it.

The corner tag, or the name tag in close-up, is left out of the dither and stamped on afterwards in pure panel inks, so its text stays sharp. For this export only, the backlog sheep are drawn solid with a black rim, and overgrown fields (0.6 and up) lose the olive wash and get darker brambles. The screen and **Save PNG** are unaffected.
