// Reuse the still renderer's calibrated lens and shader verbatim except for
// the extensions below. The byte-identical source still verifies the v1 PNGs.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('./', import.meta.url));
export async function build(folder) {
  const out = resolve(folder);
  await mkdir(out, { recursive: true });
  const source = await readFile(join(here, '../expose.cpp'), 'utf8');
  function at(section) {
    const i = source.indexOf(section);
    if (i < 0 || i !== source.lastIndexOf(section)) throw new Error('Missing or ambiguous shader section ' + section);
    return i;
  }
  const insertions = [
    ['struct Box {', 'struct Material {', '#include "trace.h"\n'],
    ['  V radiance(Ray', '  V radiance(Ray', '#include "eyelids.h"\n'],
    ['      if(id==COAT && x<243', '      if(id==COAT && x<243', '      if(id==FACE) tint=eyeSurface(x,y,tint);\n'],
    ['    if(id==BRASS)diffuse=', '    if(id==BRASS)diffuse=', '#include "fill.h"\n'],
    ['  void render(ofstream& out) const {', '};\n} // namespace', '#include "shutter.h"\n'],
    ['int main(int argc,char** argv) {', null, ''],
  ];
  let last = 0, result = '';
  for (const [start, stop, replacement] of insertions) {
    if (at(start) < last) throw Error('Shader order changed');
    result += source.slice(last, at(start)) + replacement;
    last = stop ? at(stop) : source.length;
  }
  await writeFile(join(out, 'motion-stage.h'), result);
  for (const name of ['film', 'finish']) {
    const flags = ['-O3', '-march=native', '-std=c++17', '-fopenmp'];
    if (name === 'film') flags.push('-ffp-contract=fast', '-fno-math-errno', '-I' + here, '-I' + out);
    const libs = name === 'film' ? ['-l:libembree4.so.4'] : [];
    execFileSync(process.env.CXX || 'c++', [...flags, join(here, name + '.cpp'), '-o', join(out, name), ...libs], { stdio: 'inherit' });
  }
}

if (resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) await build(process.argv[2]);
