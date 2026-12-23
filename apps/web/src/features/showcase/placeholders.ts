// Neutral stand-ins for photos, drawn here: the sample page ships no pictures of
// real animals.

interface Scene {
  wall: string;
  floor: string;
  coat: string;
}

const SCENES = [
  { wall: '#b9b4ae', floor: '#8d877f', coat: '#5b534b' },
  { wall: '#c9c2b6', floor: '#a39a8c', coat: '#8a6c4d' },
  { wall: '#9fa4a3', floor: '#6f7573', coat: '#2f2d2c' },
  { wall: '#aaa39a', floor: '#7d756b', coat: '#d9d3c8' },
] as const satisfies readonly Scene[];

const SHAPES = {
  dog: '<ellipse cx="180" cy="252" rx="104" ry="58"/><path d="M96 262h30v96H96zM146 280h28v80h-28zM216 280h28v80h-28zM254 250h30v108h-30z"/><path d="M228 232l26-96 56 40-30 82z"/><circle cx="270" cy="142" r="48"/><path d="M296 132q52 4 58 30q-4 22-58 20z"/><path d="M232 104q-24 10-22 70q24 10 38-18l12-44z"/><path d="M84 238q-48-20-44-72q22 6 32 34q8 20 34 22z"/>',
  cat: '<path d="M140 358q-24-140 70-160q92 20 70 160z"/><circle cx="212" cy="172" r="62"/><path d="M158 146l-8-78l56 42zM266 146l8-78l-56 42z"/><path d="M146 350q-90 4-84-70q2-30 30-32q10 0 10 12q-18 6-16 24q4 40 66 36z"/>',
};

export type Animal = keyof typeof SHAPES;

export interface Placeholder {
  src: string;
  focal: { x: number; y: number };
}

export function placeholder(animal: Animal, scene: number): Placeholder {
  const { wall, floor, coat } = SCENES[scene % SCENES.length]!;
  const eyes =
    animal === 'dog'
      ? '<circle cx="284" cy="132" r="7"/><circle cx="348" cy="160" r="9"/>'
      : '<circle cx="190" cy="166" r="8"/><circle cx="236" cy="166" r="8"/>';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400"><path fill="${wall}" d="M0 0h400v400H0z"/><path fill="${floor}" d="M0 312h400v88H0z"/><g fill="${coat}">${SHAPES[animal]}</g><g fill="#161312">${eyes}</g></svg>`;
  return {
    src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    focal: animal === 'dog' ? { x: 0.72, y: 0.36 } : { x: 0.53, y: 0.4 },
  };
}
