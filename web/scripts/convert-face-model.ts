import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseObj } from './parse-obj.ts';

const objPath = fileURLToPath(new URL('../assets/face/canonical_face_model.obj', import.meta.url));
const jsonPath = fileURLToPath(new URL('../src/face/canonical-face.json', import.meta.url));

const model = parseObj(readFileSync(objPath, 'utf8'));
writeFileSync(jsonPath, JSON.stringify(model) + '\n');
console.log(
  `wrote ${jsonPath}: ${model.positions.length} vertices, ${model.indices.length / 3} triangles`,
);
