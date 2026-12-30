import type { Build } from "./kit";
import { heritage, heritageRS, twin, vintage } from "./classics";
import { grand } from "./grand";
import { muscle } from "./muscle";
import { retro } from "./retro";
import { roadster } from "./roadster";
import { scooter } from "./scooter";
import { scrambler, street } from "./streets";
import { adventure, mountain, rally, summit } from "./tourers";
import { triple660, triple765 } from "./triples";
import type { BikeId } from "./specs";

/**
 * One of the maker's colour schemes, matched by eye to photos, as makers publish names and not numbers. The main colour is in front, the
 * second behind a slanting stripe this wide, in metres; ink is the lettering. With a sill, the main colour also runs back along the bottom edge.
 */
export interface Paint { name: string; year: string; main: number; second: number; stripe: number; ink: number; wide?: number; sill?: true;
  /** Wheel rims and seat when they are not black, a flat finish, and the name of a pattern of its own. */
  rim?: number; hide?: number; frame?: number; matt?: true; art?: string }

/** How a motorcycle looks: the name shown, what draws it, and its paints. docs/bike-looks.md lists what every drawing must get right. */
export interface Look { name: string; maker: Maker; kind: string; build: Build; paints: Paint[] }
/** Who makes the real bike each one is modelled on. Shown only as headings in the garage; no name or logo is on any bike. */
export type Maker = "Honda" | "KTM" | "Royal Enfield" | "Triumph";

const BLACK = 0x0a0b0d, STORM = 0x484a4d, PEWTER = 0x4b4c4c, PEARL = 0xe9e7e1, WHITE = 0xefece6, SILVER = 0xb4b6b8, GREY = 0x7b7b7a, ORANGE = 0xe85a08, GREEN = 0x3b4030;
/** The scooter's brown seat and inner panels, the same with every paint. */
const COCOA = { second: 0x4a3a31, hide: 0x52392c, stripe: SILVER, ink: BLACK };

/** One look for each id in specs.ts; leaving one out does not compile. */
export const LOOKS: Record<BikeId, Look> = {
  "roadster-400": {
    name: "Roadster 400", maker: "Triumph", kind: "Roadster", build: roadster,
    paints: [
      { name: "Carnival Red / Phantom Black", year: "2023", main: 0x6a0a16, second: BLACK, stripe: SILVER, wide: 0.036, ink: WHITE },
      { name: "Caspian Blue / Storm Grey", year: "2023", main: 0x10186a, second: STORM, stripe: SILVER, wide: 0.036, ink: WHITE },
      { name: "Phantom Black / Storm Grey", year: "2023", main: BLACK, second: STORM, stripe: SILVER, wide: 0.036, ink: WHITE },
      { name: "Racing Yellow / Pearl Metallic White", year: "India, latest", main: 0xdc9c00, second: PEARL, stripe: GREY, wide: 0.064, ink: BLACK, sill: true },
      { name: "Racing Red / Pearl Metallic White", year: "India, latest", main: 0xb30510, second: PEARL, stripe: GREY, wide: 0.064, ink: WHITE, sill: true },
      { name: "Phantom Black / Pewter Grey", year: "India, latest", main: BLACK, second: PEWTER, stripe: GREY, wide: 0.064, ink: WHITE, sill: true },
      { name: "Pearl Metallic White / Pewter Grey", year: "India, latest", main: PEARL, second: PEWTER, stripe: GREY, wide: 0.064, ink: BLACK, sill: true },
      { name: "Pearl Metallic White / Phantom Black", year: "2026, abroad", main: PEARL, second: BLACK, stripe: 0x9a7a35, wide: 0.052, ink: BLACK },
      { name: "Lava Red Gloss / Storm Grey", year: "2026, abroad", main: 0x8a0410, second: STORM, stripe: 0xa3a4a5, wide: 0.058, ink: WHITE },
      { name: "Racing Red / Pewter Grey", year: "2027, abroad", main: 0xb30510, second: 0x7d807e, stripe: BLACK, wide: 0.052, ink: BLACK },
    ],
  },
  "scrambler-400": {
    name: "Scrambler 400", maker: "Triumph", kind: "Scrambler", build: scrambler,
    paints: [
      { name: "Matt Khaki Green / Fusion White", year: "India", main: 0x4b4d38, second: 0xe4e0d6, stripe: 0x9a9a90, ink: WHITE, hide: 0x3b2622 },
      { name: "Volcanic Red / Phantom Black", year: "India", main: 0x8e1210, second: BLACK, stripe: SILVER, ink: WHITE, hide: 0x3b2622 },
      { name: "Phantom Black / Silver Ice", year: "India", main: BLACK, second: 0xa4a7aa, stripe: SILVER, ink: WHITE, hide: 0x3b2622 },
      { name: "Pearl Metallic White / Phantom Black", year: "India, latest", main: PEARL, second: BLACK, stripe: SILVER, ink: BLACK, hide: 0x3b2622 },
    ],
  },
  "triple-660": {
    name: "Triple 660", maker: "Triumph", kind: "Roadster", build: triple660,
    paints: [
      { name: "Cosmic Yellow", year: "2026", main: 0xe5a200, second: BLACK, stripe: 0xdfe0e0, ink: BLACK },
      { name: "Stone Grey", year: "2026", main: 0x8c8e8c, second: BLACK, stripe: 0xdfe0e0, ink: BLACK },
      { name: "Snowdonia White", year: "2026", main: PEARL, second: BLACK, stripe: 0x8a1016, ink: BLACK },
      { name: "Cobalt Blue / Sapphire Black", year: "2025", main: 0x163a86, second: BLACK, stripe: SILVER, ink: WHITE, art: "plain" },
      { name: "Diablo Red / Sapphire Black", year: "2025", main: 0xa30c12, second: BLACK, stripe: SILVER, ink: WHITE, art: "plain" },
      { name: "Jet Black", year: "2025", main: BLACK, second: 0x141517, stripe: 0x606264, ink: WHITE, art: "plain" },
    ],
  },
  "triple-765": {
    name: "Triple 765", maker: "Triumph", kind: "Sport roadster", build: triple765,
    paints: [
      { name: "Carnival Red", year: "India", main: 0x960a14, second: 0x17181a, stripe: 0x4c4d4f, ink: 0xb43a3e },
      { name: "Cosmic Yellow", year: "India", main: 0xe0a010, second: 0x17181a, stripe: 0x4c4d4f, ink: 0x9a6c08 },
      { name: "Silver Ice", year: "India", main: 0xa9acaf, second: 0x17181a, stripe: 0x4c4d4f, ink: 0x6f7275 },
      { name: "Granite", year: "India", main: 0x56585a, second: 0x17181a, stripe: 0x4c4d4f, ink: 0xd9b310 },
      { name: "Phantom Black", year: "India", main: BLACK, second: 0x26282a, stripe: 0x303234, ink: 0x77797b },
    ],
  },
  "rally-900": {
    name: "Rally 900", maker: "Triumph", kind: "Adventure", build: rally,
    paints: [
      { name: "Matt Khaki Green", year: "2024", main: 0x50523c, second: BLACK, stripe: 0x9fa1a2, ink: WHITE, matt: true },
      { name: "Ash Grey / Intense Orange", year: "2024", main: 0x85888a, second: 0xd9480c, stripe: 0x9fa1a2, ink: BLACK },
      { name: "Carbon Black / Sapphire Black", year: "2024", main: 0x1b1c1e, second: BLACK, stripe: 0x6a6c6e, ink: WHITE, art: "dark", frame: 0x707274 },
    ],
  },
  "retro-350": {
    name: "Retro 350", maker: "Triumph", kind: "Modern classic", build: retro,
    paints: [
      { name: "Meriden Blue / Tangerine", year: "T40, 2026", main: 0x8fb4c8, second: 0xd8560a, stripe: 0xe9e7e1, ink: BLACK, rim: 0x7e8285 },
      { name: "Aegean Blue / Fusion White", year: "T40, 2026", main: 0x0a72c4, second: 0xd9d4c4, stripe: 0x202224, ink: BLACK, rim: 0x7e8285 },
      { name: "Fusion White / Phantom Black", year: "T40, 2026", main: 0xe2ddd0, second: 0x121315, stripe: SILVER, ink: WHITE, rim: 0x7e8285 },
      { name: "Black", year: "T40 Black, 2026", main: 0x1b1c1d, second: 0x0f1011, stripe: 0x6d7072, ink: WHITE, hide: 0x33261f, frame: BLACK, matt: true },
      { name: "Competition Green", year: "T4, 2026", main: 0x003a26, second: BLACK, stripe: SILVER, ink: WHITE, frame: BLACK, art: "plain" },
      { name: "Carnival Red", year: "T4, 2026", main: 0x7e0508, second: BLACK, stripe: SILVER, ink: WHITE, frame: BLACK, art: "plain" },
      { name: "Phantom Black", year: "T4, 2026", main: BLACK, second: 0x1c1d1f, stripe: SILVER, ink: WHITE, frame: BLACK, art: "plain" },
    ],
  },
  "twin-1200": {
    name: "Twin 1200", maker: "Triumph", kind: "Modern classic", build: twin,
    paints: [
      { name: "Carnival Red / Sapphire Black", year: "2025", main: 0x7e0a14, second: BLACK, stripe: SILVER, ink: WHITE },
      { name: "Aluminium Silver", year: "2025", main: 0xa8abad, second: BLACK, stripe: 0x2a2b2d, ink: BLACK },
      { name: "Crystal White / Sapphire Black", year: "2025", main: 0xe8e8e5, second: BLACK, stripe: 0xd9861a, ink: BLACK, art: "bold" },
      { name: "Baja Orange / Sapphire Black", year: "2025", main: 0xd05a10, second: BLACK, stripe: SILVER, ink: WHITE, art: "bold" },
      { name: "Sapphire Black", year: "2025", main: BLACK, second: 0x1c1d1f, stripe: SILVER, ink: WHITE },
    ],
  },
  "muscle-2500": {
    name: "Muscle 2500", maker: "Triumph", kind: "Muscle roadster", build: muscle,
    paints: [
      { name: "Korosi Red", year: "India", main: 0x9a0b10, second: BLACK, stripe: 0x2c2d2f, ink: WHITE },
      { name: "Phantom Black", year: "India", main: BLACK, second: 0x18191b, stripe: SILVER, ink: WHITE },
      { name: "Silver Ice / Cranberry Red", year: "India", main: 0xa7aaad, second: 0x6e0c18, stripe: 0xe8e8e6, ink: WHITE, art: "split" },
      { name: "Jet Black, chrome tank", year: "Special edition", main: 0xd2d5d8, second: BLACK, stripe: SILVER, ink: WHITE, art: "top" },
    ],
  },
  "street-390": {
    name: "Street 390", maker: "KTM", kind: "Sport roadster", build: street,
    paints: [
      { name: "Electronic Orange", year: "India", main: ORANGE, second: 0x1b1c1e, stripe: 0x1b1c1e, ink: WHITE, rim: ORANGE, frame: ORANGE },
      { name: "Atlantic Blue", year: "India", main: 0x182c4c, second: 0x1b1c1e, stripe: ORANGE, ink: WHITE, rim: ORANGE, frame: ORANGE },
      { name: "Gun Metal Grey", year: "India, latest", main: 0x55585b, second: 0x1b1c1e, stripe: ORANGE, ink: WHITE, frame: ORANGE },
      { name: "Black", year: "India, latest", main: 0x121315, second: 0x232528, stripe: ORANGE, ink: WHITE, frame: 0x2a2b2d },
    ],
  },
  "adventure-390": {
    name: "Adventure 390", maker: "KTM", kind: "Adventure", build: adventure,
    paints: [
      { name: "Electronic Orange", year: "India", main: ORANGE, second: PEARL, stripe: 0x15161a, ink: WHITE, frame: 0x17181a },
      { name: "Ceramic White", year: "India", main: PEARL, second: 0x1b1c1e, stripe: ORANGE, ink: BLACK, frame: ORANGE },
    ],
  },
  "heritage-350": {
    name: "Heritage 350", maker: "Honda", kind: "Classic", build: heritage,
    paints: [
      { name: "Pearl Nightstar Black", year: "DLX Pro Chrome", main: BLACK, second: 0xb9bcbf, stripe: 0xc9ccd0, ink: WHITE, hide: 0x3a261c },
      { name: "Matte Marshal Green", year: "DLX", main: GREEN, second: BLACK, stripe: 0x1c1d1f, ink: WHITE, matt: true },
      { name: "Pearl Siren Blue", year: "DLX Pro", main: 0x12264e, second: 0xc4c6c8, stripe: 0x9a9c9e, ink: WHITE, art: "loop" },
      { name: "Mat Massive Grey", year: "DLX", main: 0x55575a, second: 0x18191b, stripe: 0x1c1d1f, ink: WHITE, matt: true, art: "bars" },
    ],
  },
  "scooter-125": {
    name: "Scooter 125", maker: "Honda", kind: "Scooter", build: scooter,
    paints: [
      { name: "Rebel Red Metallic", year: "India, 2025", main: 0x560813, ...COCOA },
      { name: "Pearl Siren Blue", year: "India, 2025", main: 0x111c40, ...COCOA },
      { name: "Pearl Deep Ground Gray", year: "India, 2025", main: 0x66796c, ...COCOA },
      { name: "Pearl Igneous Black", year: "India, 2025", main: 0x141416, ...COCOA },
      { name: "Mat Axis Gray Metallic", year: "India, 2025", main: 0x4d4f51, ...COCOA },
      { name: "Pearl Precious White", year: "India, 2025", main: PEARL, ...COCOA },
    ],
  },
  "heritage-350-rs": {
    name: "Heritage 350 RS", maker: "Honda", kind: "Scrambler", build: heritageRS,
    paints: [
      { name: "Radiant Red Metallic", year: "India", main: 0x8f0d12, second: 0x15161a, stripe: 0xd8d8d4, ink: WHITE },
      { name: "Pearl Igneous Black", year: "India", main: 0x141416, second: 0x4a4c4f, stripe: 0xa0301c, ink: WHITE },
      { name: "Pearl Deep Ground Grey", year: "India", main: 0x6b6e70, second: BLACK, stripe: 0x202224, ink: WHITE, art: "bars" },
      { name: "Athletic Blue Metallic", year: "Hue Edition", main: 0x173d78, second: BLACK, stripe: 0xd8d8d4, ink: WHITE, art: "bars" },
      { name: "Matte Axis Grey Metallic", year: "India", main: 0x3d4043, second: BLACK, stripe: 0xb23a1a, ink: WHITE, matt: true },
    ],
  },
  "grand-1800": {
    name: "Grand 1800", maker: "Honda", kind: "Luxury tourer", build: grand,
    paints: [
      { name: "Gunmetal Black Metallic", year: "India, 2026", main: 0x1d1e21, second: BLACK, stripe: 0x8a7a66, ink: WHITE },
      { name: "Bordeaux Red Metallic", year: "50th anniversary", main: 0x4a0a12, second: BLACK, stripe: 0x8a7a66, ink: WHITE },
      { name: "Candy Ardent Red", year: "2018", main: 0x84060e, second: BLACK, stripe: 0xa9a49a, ink: WHITE, rim: 0x8a8780 },
    ],
  },
  "mountain-450": {
    name: "Mountain 450", maker: "Royal Enfield", kind: "Adventure", build: mountain,
    paints: [
      { name: "Kaza Brown", year: "India", main: 0x6b4a32, second: 0x1a1b1c, stripe: 0x2b2420, ink: WHITE, matt: true },
      { name: "Slate Poppy Blue", year: "India", main: 0x4d5b68, second: 0x1a1b1c, stripe: 0x2c7aa8, ink: WHITE, art: "band" },
      { name: "Hanle Black", year: "India", main: 0x121314, second: 0x1b1c1e, stripe: 0xb98a2c, ink: 0xb98a2c, rim: 0xb98a2c, art: "band" },
      { name: "Kamet White", year: "India", main: 0xdad9d3, second: 0x1a1b1c, stripe: 0x9a9c98, ink: BLACK, art: "camo" },
      { name: "Mana Black", year: "India, latest", main: 0x17181a, second: 0x101112, stripe: 0x313436, ink: 0x8a8c8e, matt: true, art: "camo" },
    ],
  },
  "mountain-750": {
    name: "Mountain 750", maker: "Royal Enfield", kind: "Adventure tourer", build: summit,
    paints: [
      { name: "Tectonic Black", year: "India", main: 0x151618, second: 0x0e0f10, stripe: 0xb98a2c, ink: 0xd9d5c8, art: "block" },
      { name: "Aztec Green", year: "India", main: 0x2f4a3c, second: 0x1a1b1c, stripe: 0xb9bcae, ink: WHITE },
      { name: "Viking Bronze", year: "India", main: 0x6e5236, second: 0x1a1b1c, stripe: 0xc2a070, ink: WHITE },
      { name: "Siberia White", year: "India", main: 0xdedcd4, second: 0x1a1b1c, stripe: 0xd4371c, ink: BLACK, art: "sunrise" },
      { name: "Antarctic Silver", year: "India", main: 0x9fa2a5, second: 0x1d1e20, stripe: 0xb01a1a, ink: BLACK, art: "line" },
    ],
  },
  "vintage-350": {
    name: "Vintage 350", maker: "Royal Enfield", kind: "Classic", build: vintage,
    paints: [
      { name: "Redditch Red", year: "India", main: 0x7c1216, second: 0x141516, stripe: 0xc8a552, ink: 0xd8c08a },
      { name: "Madras Red", year: "India", main: 0x5a1016, second: 0x5a1016, stripe: 0xc8a552, ink: 0xd9d2be, art: "panel", hide: 0x3f281b },
      { name: "Emerald", year: "India, latest", main: 0x0f3a2c, second: 0x0f3a2c, stripe: 0xc8a552, ink: 0xd8c08a, art: "body", hide: 0x5a3a24 },
      { name: "Medallion Bronze", year: "India", main: 0x6a5236, second: 0x18191a, stripe: 0xb9a070, ink: 0xe0d4b4, hide: 0x3f281b },
      { name: "Commando Sand", year: "India", main: 0x8f7f5c, second: 0x8f7f5c, stripe: 0x4a3a26, ink: 0x2a241a, matt: true, art: "sand" },
      { name: "Stealth Black", year: "India", main: 0x131415, second: 0x131415, stripe: 0x2c2d2f, ink: 0xa02018, matt: true, frame: 0x17181a },
    ],
  },
};
