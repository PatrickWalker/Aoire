// Builds src/data/templates/panorama.json from the Valley's pasture shapes:
// six stitched 1280x720 sections of seven pastures (3 far, 2 mid, 2 near).
// Run: node scripts/gen-panorama.mjs
import { readFileSync, writeFileSync } from "node:fs";

const SECTIONS = 6;
const WIDTH = 1280;
const valley = JSON.parse(readFileSync("src/data/templates/valley.json", "utf8"));
const byId = Object.fromEntries(valley.fields.map((f) => [f.id, f]));

// [valley pasture to copy, x shift, label]
const LAYOUT = [
  ["v1", 0, "far left"],
  ["v2", 0, "far centre"],
  ["v3", 0, "far right"],
  ["v5", -210, "mid left"],
  ["v5", 210, "mid right"],
  ["v8", -210, "near left"],
  ["v8", 210, "near right"],
];

const move = (point, dx) => [point[0] + dx, point[1]];
const fields = [];
for (let section = 0; section < SECTIONS; section++) {
  LAYOUT.forEach(([from, shift, label], index) => {
    const src = byId[from];
    const dx = shift + section * WIDTH;
    const field = {
      id: `p${section + 1}-${index + 1}`,
      name: `${section + 1} \u00b7 ${label}`,
      depth: src.depth,
      scale: src.scale,
      polygon: src.polygon.map((p) => move(p, dx)),
      pen: move(src.pen, dx),
      foxPerch: move(src.foxPerch, dx),
      mist: move(src.mist, dx),
      landmark: move(src.landmark, dx),
      bounds: [src.bounds[0] + dx, src.bounds[1], src.bounds[2] + dx, src.bounds[3]],
    };
    fields.push(field);
  });
}

const total = WIDTH * SECTIONS;
const out = {
  id: "panorama",
  title: "Panorama",
  note: "Placeholder layout: six valley sections of seven pastures, stitched side by side and drawn in code. The pastures are the Valley's, moved along. Re-map every coordinate when painted sections arrive. See README, Templates.",
  background: { kind: "placeholder" },
  size: { width: WIDTH, height: 720 },
  sections: SECTIONS,
  coordinateSystem: "pixels, origin top-left; section n starts at x = (n - 1) * 1280",
  openHill: {
    id: "open-hill",
    role: "unwalled ridge band for faint backlog sheep, across every section",
    polygon: [[20, 128], [total - 20, 128], [total - 20, 178], [20, 178]],
    scale: 0.07,
    alpha: 0.62,
    suggestedSheep: [],
  },
  fields: "__FIELDS__",
};
const text = JSON.stringify(out, null, 2).replace(
  '"__FIELDS__"',
  "[\n" + fields.map((f) => "    " + JSON.stringify(f)).join(",\n") + "\n  ]",
);
writeFileSync("src/data/templates/panorama.json", text + "\n");
console.log(`${fields.length} pastures`);
