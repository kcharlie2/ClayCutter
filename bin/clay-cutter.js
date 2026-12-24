#!/usr/bin/env node
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { makeModel, toStl, OPTIONS, TYPES } from '../src/index.js';

const kebab = s => s.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
const spec = { type: { type: 'string', short: 't' }, out: { type: 'string', short: 'o' }, x: { type: 'string' }, y: { type: 'string' }, scale: { type: 'string' }, mirror: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } };
for (const [id, d] of Object.entries(OPTIONS)) spec[kebab(id)] = { type: typeof d.value === 'boolean' ? 'boolean' : 'string' };

function help() {
  const row = (a, b) => `  ${a.padEnd(26)}${b}`;
  return [
    'Usage: clay-cutter drawing.svg [more.svg ...] [options]', '',
    row('-t, --type', `${TYPES.join(' | ')} (default cutter)`),
    row('-o, --out', 'output .stl file, or a folder (default: next to the SVG)'),
    row('--x, --y', 'size in mm; give one to keep proportions, both to stretch'),
    row('--scale', 'scale factor, used when no size is given; 1 is the size set in the SVG'),
    row('--no-mirror', 'by default the model is flipped left to right so the pressed clay matches the drawing'),
    ...TYPES.flatMap(t => ['', `For ${t}:`, ...Object.entries(OPTIONS).filter(([, d]) => d.types[0] === t).map(([id, d]) =>
      row('--' + kebab(id), [d.label, d.choices ? d.choices.join(' | ') : typeof d.value === 'number' ? 'mm' : '', d.note, d.value === false ? '' : `default ${d.value}`, d.types.length > 1 ? `also ${d.types.slice(1).join(', ')}` : ''].filter(Boolean).join('; ')))]),
  ].join('\n');
}

try {
  const { values, positionals } = parseArgs({ options: spec, allowPositionals: true, allowNegative: true });
  if (values.help || !positionals.length) { console.log(help()); process.exit(values.help ? 0 : 1); }
  const { out, help: _, ...rest } = values;
  const options = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k.replace(/-(.)/g, (_, c) => c.toUpperCase()), v]));
  const toFile = out?.toLowerCase().endsWith('.stl');
  if (toFile && positionals.length > 1) throw Error('Give a folder for --out when converting several drawings.');
  for (const file of positionals) {
    const model = makeModel(readFileSync(file, 'utf8'), options);
    const target = toFile ? out : join(out ?? dirname(file), `${basename(file).replace(/\.svg$/i, '')}-${options.type ?? 'cutter'}.stl`);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, toStl(model.positions));
    console.log(`${target}: ${model.overall.map(n => +n.toFixed(1)).join(' x ')} mm`);
    for (const n of model.notes) console.log(`  note: ${n}`);
  }
} catch (e) { console.error(`Error: ${e.message}`); process.exit(1); }
