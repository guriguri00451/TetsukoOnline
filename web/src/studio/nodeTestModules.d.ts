// @types/node を入れずに、実物の glb を読むテストだけが使う最小の型
declare module 'node:fs' {
  export function readFileSync(path: string | URL): Uint8Array;
}
