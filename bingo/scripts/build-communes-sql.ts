/**
 * Génère la migration des communes à partir de supabase/data/communes.csv.gz.
 * Sources : découpage administratif Etalab (codes, noms, codes postaux, population)
 * et centroïdes calculés à partir des contours IGN Admin Express (france-geojson).
 *
 * Usage : npm run communes:sql
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const csv = gunzipSync(readFileSync(join(root, 'supabase/data/communes.csv.gz'))).toString('utf8');
const lines = csv.trim().split('\n').slice(1);

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.replace(/\r$/, ''));
}

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const rows = lines.map((line) => {
  const [insee, nom, cps, dep, lat, lon, pop] = parseCsvLine(line);
  const arr = cps ? `array[${cps.split('|').map(q).join(',')}]` : `'{}'::text[]`;
  return `(${q(insee)},${q(nom)},${arr},${q(dep)},${Number(lat)},${Number(lon)},${Number(pop) || 0})`;
});

const chunks: string[] = [];
for (let i = 0; i < rows.length; i += 1000) {
  chunks.push(
    `insert into public.communes (insee, name, postal_codes, department, lat, lon, population) values\n${rows
      .slice(i, i + 1000)
      .join(',\n')}\non conflict (insee) do update set name = excluded.name, postal_codes = excluded.postal_codes,\n  department = excluded.department, lat = excluded.lat, lon = excluded.lon, population = excluded.population;\n`,
  );
}

const header = `-- Communes de France (${rows.length} communes) — fichier généré par scripts/build-communes-sql.ts.\n-- Données de référence nécessaires en production comme en local (aucune donnée de démonstration).\n-- Licence : Licence Ouverte Etalab / IGN Admin Express.\n\n`;
writeFileSync(join(root, 'supabase/migrations/20261129100200_communes_data.sql'), header + chunks.join('\n'));
console.log(`${rows.length} communes écrites.`);
