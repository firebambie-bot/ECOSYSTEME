import type { Key } from './i18n.ts';
import { t } from './i18n.ts';

/** Genes in the order the engine stores them, with their display range. */
export const GENES: { key: Key; name: 'size' | 'speed' | 'vision' | 'diet' | 'fecundity' | 'hue'; min: number; max: number; step: number }[] = [
  { key: 'size', name: 'size', min: 0.4, max: 3, step: 0.05 },
  { key: 'speedGene', name: 'speed', min: 0.4, max: 3, step: 0.05 },
  { key: 'vision', name: 'vision', min: 0.4, max: 3, step: 0.05 },
  { key: 'diet', name: 'diet', min: 0, max: 1, step: 0.05 },
  { key: 'fecundity', name: 'fecundity', min: 1, max: 6, step: 0.25 },
  { key: 'hue', name: 'hue', min: 0, max: 1, step: 0.02 },
];

/** A mock Latin name: the genus tells the diet, the epithet the boldest trait. */
export function latinName(genes: number[]): string {
  const [size, speed, vision, diet, fecundity] = genes as [number, number, number, number, number];
  const genus = t(diet < 0.3 ? 'g0' : diet < 0.6 ? 'g1' : 'g2');
  const traits: [Key, number][] = [
    ['e0', 0.75 / size], ['e1', size / 1.4], ['e2', speed / 1.6], ['e3', 0.75 / speed],
    ['e4', vision / 1.25], ['e5', fecundity / 3],
  ];
  const [epithet, strength] = traits.reduce((a, b) => (b[1] > a[1] ? b : a));
  return `${genus} ${t(strength > 1 ? epithet : 'e6')}`;
}
