/** Dollhouse palette for the isometric cutaway (fixed: it's an illustration). */

export const INK = "#2B2520";
export const CAP = "#3B332C";
export const TERRA = "#E0603A";
export const TERRA_DEEP = "#B4432A";
export const BUTTER = "#F3C969";
export const SAGE = "#7FA88A";
export const SLAB = "#D9C3A5";
export const GLASS = "#CDE8F3";

/** Floor/wall tint per room category. */
export const CATEGORY_TINT: Record<string, string> = {
  kitchen: "#F2C46B",
  dining_room: "#E9A77B",
  living_room: "#9CC7A4",
  family_room: "#A9CFA0",
  media_room: "#9FB4D9",
  bathroom: "#8EC5D6",
  laundry_room: "#B7B4E0",
  utility_room: "#C3B59B",
  garage: "#C9C2B6",
  workshop: "#C7B79F",
  bedroom: "#E7A6B4",
  guest_room: "#E9B5A8",
  nursery: "#F1C1CF",
  playroom: "#F0B98A",
  office: "#A9C3E8",
  hallway: "#E6D6B8",
  mudroom: "#D8C8A8",
  closet: "#D9CBB6",
  pantry: "#E8CF95",
  storage: "#CFC3AF",
  basement: "#B9B0A2",
  attic: "#D7C2A1",
  gym: "#A8D0C8",
  porch: "#C9A27A",
  patio: "#C8CBB8",
  other: "#D6CCBE",
};

export function tintFor(category: string): string {
  return CATEGORY_TINT[category] ?? CATEGORY_TINT.other;
}

/** Lighten (f > 0) or darken (f < 0) a hex colour. */
export function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) =>
    Math.max(
      0,
      Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f)),
    ),
  );
  return "#" + ch.map((v) => v.toString(16).padStart(2, "0")).join("");
}

const SWATCHES = [
  "#9AA58A",
  "#C9B79C",
  "#8FA9B8",
  "#D8A48F",
  "#B8A6C9",
  "#E3CF9A",
  "#A7B99E",
  "#7F95A8",
];

/** Stable pleasant colour from a string (for paint swatches etc.). */
export function swatchFor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return SWATCHES[Math.abs(h) % SWATCHES.length];
}
