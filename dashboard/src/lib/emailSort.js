// Mail lists show the newest message first, like Outlook. Messages with no readable date go to the bottom.
const timeOf = (m) => {
  const t = Date.parse(m?.date || m?.created_at);
  return Number.isNaN(t) ? -Infinity : t;
};

export function sortNewestFirst(list) {
  return [...list].sort((a, b) => {
    const ta = timeOf(a);
    const tb = timeOf(b);
    return ta === tb ? 0 : tb > ta ? 1 : -1;
  });
}
