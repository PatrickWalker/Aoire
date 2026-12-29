# Glen linocut art

Art for the pannable glen view. These files are static assets. Vite serves `public/` from the site root, so `public/glen/fields.json` is available at `/glen/fields.json`.

The base landscape has no sheep, flocks, fox, gate or collie baked in. Place those from data.

## Files

| Path | What it is |
| --- | --- |
| `panorama-base.webp` | The full 4280×1200 linocut glen, flattened. Reference only. The app should draw the layers, not this file. |
| `layers/sky-far-ridge.webp` | Back layer: sky and the far ridge. Opaque. |
| `layers/far-slope.webp` | Far slope patchwork. Transparent above the skyline. |
| `layers/middle.webp` | Valley floor and middle patchwork. |
| `layers/near-foreground.webp` | Near slope, stone wall, fence posts, heather. Front layer. |
| `sprites/sheep-idle.webp` | Lone sheep, standing. |
| `sprites/sheep-graze.webp` | Lone sheep, grazing. |
| `sprites/sheep-walk.webp` | Lone sheep, walking. |
| `sprites/flock-a.webp`, `flock-b.webp`, `flock-c.webp` | Small flock huddles, three variants. |
| `sprites/fox.webp` | Fox. Only beside a sheep with a real deadline. |
| `sprites/gate.webp` | The single wooden gate in the foreground wall. |
| `sprites/overgrowth.webp` | Bramble, bracken and gorse patch for an untended field. |
| `sprites/fog.webp` | Wispy cloud for an unchecked field. |
| `sprites/collie.webp` | Optional single collie, beside the gate. Not one per field. |
| `fields.json` | Field polygons, layers, sprite sizes, gate position. |
| `preview/preview-composite.jpg` | Layers plus flocks, three lone sheep, a fox, the gate, fog on one field and overgrowth on another. |
| `preview/fields-debug.jpg` | Field polygons and ids drawn on the base panorama. |

Layer and sprite files are transparent WebP, except the sky layer, which is opaque.

## Coordinate system

All positions are pixels of the 4280×1200 panorama. Origin is top-left, x increases right, y increases down.

Every layer image is 4280×1200 and aligned to that origin. Do not crop or offset a layer relative to the others when they are at rest.

## Layer order

Draw back to front:

1. `sky-far-ridge` (parallax 0.22)
2. `far-slope` (parallax 0.42)
3. `middle` (parallax 0.70)
4. `near-foreground` (parallax 1.0)

`parallax` is the fraction of the camera's horizontal pan applied to that layer. The foreground moves with the pan. Farther layers move less, which gives depth.

Each layer is painted past the edge of the layer in front, so a modest relative shift does not open a hole. Clamp the pan to the near-foreground layer: the viewport must stay inside that layer's width. A large independent shift will run off the left or right edge of the image, because the layers are not wider than the panorama.

Sprites sit on the layer of their field, and use that layer's parallax, so they stay in the field while panning. The gate and the optional collie use the near-foreground parallax.

Fit the panorama height to the viewport height, then pan horizontally. On a tall phone, letterbox or crop rather than stretching.

## fields.json

- `panorama`: 4280×1200.
- `layers`: file, draw order, parallax.
- `sprites`: file names, `displayWidth`, anchor.
- `gate`: bottom-centre position in the foreground wall.
- `collie`: optional position beside the gate.
- `fields`: 22 fields.

Each field has:

- `id`: `fu1`–`fu6` (far upper), `fl1`–`fl7` (far lower), `m1`–`m5` (middle), `n1`–`n4` (near).
- `band`: `far-upper`, `far-lower`, `middle`, `near`.
- `layer`: which parallax layer the field belongs to.
- `centroid`: a point inside the field.
- `anchor`: where a flock's feet can stand, slightly below the centroid.
- `scale`: depth factor, about 0.37 on the far ridge to about 0.95 in the near fields.
- `polygon`: the field boundary, for placing a flock and for letting a lone sheep wander inside or near it.

There are 22 fields, a little under the 25–35 first hoped for. They are the large, clearly bounded fields in this painting. Splitting them further would cut across open ground rather than follow a hedge.

## Placing sprites

Drawn width in panorama pixels = `sprites.<kind>.displayWidth * field.scale`.

Anchor `[0.5, 1]` means the sprite's bottom centre sits on the placement point. Fog uses `[0.5, 0.5]`.

Suggested reading:

- A flock stands in its field, at `anchor`.
- A lone sheep is an open piece of work. It wanders slowly inside or just beside its flock's field.
- Fog is clipped to the field polygon, or kept inside it, and means unchecked (`status` includes `fog`).
- Overgrowth is clipped to the field and means untended (`untended`).
- The fox stands near a lone sheep whose real deadline is close. No fox otherwise.
- Empty fields have no meaning. Leave them as countryside.

## Style

Simplified linocut, flat limited colour, so the same art can later be reduced to a 6-colour E Ink Spectra 6 frame. Keep replacement art in this layout and coordinate system so it stays swappable.
