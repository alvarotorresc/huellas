/** What the author of a sighting can still change once an owner has confirmed it. */
export const EDITABLE_WHEN_CONFIRMED = [
  'comment',
  'currentLocation',
  'photo',
  'marksNote',
] as const;
