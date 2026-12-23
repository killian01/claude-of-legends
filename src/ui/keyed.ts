// A label and the key that does the same, "Close (P)": on a touch screen,
// which has no such key, the label alone.
export function keyed(label: string, key: string, touch: boolean): string {
  return touch ? label : `${label} (${key})`;
}
