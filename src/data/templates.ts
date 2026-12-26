import hillside from "./templates/hillside.json";
import jumbo from "./templates/jumbo.json";
import panorama from "./templates/panorama.json";
import smallholding from "./templates/smallholding.json";
import valley from "./templates/valley.json";

/**
 * Every handcrafted farm layout, as written. `load.ts` checks them and sorts
 * them smallest first. The first with room for all of a state's fields is the
 * one chosen automatically. To add a template, put its JSON in `templates/`
 * and list it here. See the README.
 */
export const TEMPLATE_FILES: readonly unknown[] = [smallholding, hillside, valley, jumbo, panorama];
