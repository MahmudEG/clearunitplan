// Which advice sections to show. Answers stay in the browser.
export function matchOptions({goal, transport, help, distance}) {
  const keys = new Set([goal]);
  if (goal !== 'clear-unit') {
    if (transport !== 'car') keys.add('truck');
    if (transport !== 'truck') keys.add('car');
    if (distance === 'long') keys.add('long-distance');
  }
  if (help === 'yes') keys.add('help');
  return keys;
}
