/**
 * Activity types — pure constants, safe to import from client code (the
 * activity module itself pulls in the D1 client).
 */

export type ActivityType =
  | "maintenance"
  | "purchase"
  | "improvement"
  | "repair"
  | "inspection"
  | "other";

export const ACTIVITY_TYPES: Array<ActivityType> = [
  "maintenance",
  "purchase",
  "improvement",
  "repair",
  "inspection",
  "other",
];

export type EntityType = "room" | "system" | "item";
