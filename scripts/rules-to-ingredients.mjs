// Turns rules/table-a1.json into the app's ingredient shape (see data/sample.json).
export function ingredientsFromRules({ entries, aliases }) {
  const out = {};
  for (const e of entries) {
    for (const name of e.names) {
      out[name] ??= { name, aliases: aliases[name] ?? [], rules: [] };
      const { routes, status, reviewed, source, wait, condition, maxDose, use, from, group } = e;
      out[name].rules.push({ routes, status, reviewed, wait, condition, maxDose, use, from, group,
        source: `Table A1, page ${e.page}, ${e.group}: ${source}` });
    }
  }
  return out;
}
