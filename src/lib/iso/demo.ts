/**
 * A fictional sample house for the landing page and OG image. Not user data.
 */
import { rectPolygon } from "./geometry";
import type { LayoutFloor } from "./layout";
import type { PropInput } from "./props";

const r = (
  id: string,
  name: string,
  category: string,
  x: number,
  y: number,
  w: number,
  d: number,
) => ({
  roomId: id,
  shapeId: null,
  name,
  category,
  polygon: rectPolygon(x, y, w, d),
});

export const DEMO_FLOORS: Array<LayoutFloor> = [
  {
    id: "demo-ground",
    name: "Ground",
    virtual: true,
    rooms: [
      r("kitchen", "Kitchen", "kitchen", 0, 0, 6, 5),
      r("dining", "Dining Room", "dining_room", 6, 0, 5, 5),
      r("living", "Living Room", "living_room", 0, 5, 8, 6),
      r("powder", "Powder Room", "bathroom", 8, 5, 3, 3),
      r("laundry", "Laundry", "laundry_room", 8, 8, 3, 3),
      r("garage", "Garage", "garage", 11, 0, 6, 11),
    ],
  },
  {
    id: "demo-upstairs",
    name: "Upstairs",
    virtual: true,
    rooms: [
      r("primary", "Primary Bedroom", "bedroom", 0, 0, 6, 6),
      r("kids", "Kids' Room", "bedroom", 6, 0, 5, 6),
      r("office", "Office", "office", 0, 6, 5, 5),
      r("bath", "Bath", "bathroom", 5, 6, 3, 5),
      r("hall", "Hallway", "hallway", 8, 6, 3, 5),
    ],
  },
];

const items = (
  room: string,
  list: Array<[string, string | null]>,
): Array<[string, PropInput]> =>
  list.map(([name, cat], i) => [
    room,
    { id: `${room}-${i}`, name, templateCategory: cat },
  ]);

const ALL: Array<[string, PropInput]> = [
  ...items("kitchen", [
    ["Fridge", "appliance"],
    ["Dishwasher", "appliance"],
    ["Kitchen island table", null],
    ["Sage walls", "paint"],
  ]),
  ...items("dining", [
    ["Oak dining table", "furniture"],
    ["Bay window", "window"],
  ]),
  ...items("living", [
    ["Linen sofa", "furniture"],
    ["Coffee table", "furniture"],
    ["Bookshelf", "furniture"],
    ["TV", null],
  ]),
  ...items("powder", [
    ["Vanity sink", null],
    ["Toilet", null],
  ]),
  ...items("laundry", [
    ["Washer", "appliance"],
    ["Dryer", "appliance"],
  ]),
  ...items("garage", [
    ["Car", null],
    ["Water heater", "appliance"],
    ["Workbench desk", null],
  ]),
  ...items("primary", [
    ["Bed", "furniture"],
    ["Dresser", "furniture"],
    ["Reading lamp", null],
  ]),
  ...items("kids", [
    ["Bunk bed", "furniture"],
    ["Toy crate", "furniture"],
  ]),
  ...items("office", [
    ["Standing desk", "furniture"],
    ["Desk chair", "furniture"],
    ["Shelf", "furniture"],
  ]),
  ...items("bath", [
    ["Bathtub", null],
    ["Vanity sink", null],
  ]),
  ...items("hall", [["Thermostat", null]]),
];

export const DEMO_ITEMS: Map<string, Array<PropInput>> = ALL.reduce(
  (m, [room, p]) => {
    m.set(room, [...(m.get(room) ?? []), p]);
    return m;
  },
  new Map<string, Array<PropInput>>(),
);

export const DEMO_BADGES = new Map([
  ["kitchen", { count: 1, status: "soon" as const }],
  ["garage", { count: 1, status: "overdue" as const }],
]);
