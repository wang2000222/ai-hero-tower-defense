import { Node, SpriteFrame } from 'cc';
import {
  HERO_RIG_PARTS,
  HeroRig,
  HeroRigPart,
} from './HeroRig';

export const DEEPSEEK_PARTS = [
  'head',
  'torso',
  'thigh',
  'shin',
  'boot',
  'crossbow',
  'skirt',
  'hair-tip',
  'cloth-tab',
] as const;

export type DeepSeekPart = (typeof DEEPSEEK_PARTS)[number];

/**
 * Compatibility wrapper around generalized HeroRig for DeepSeek.
 */
export class DeepSeekRig extends HeroRig {
  constructor(
    host: Node,
    frames: Map<DeepSeekPart, SpriteFrame>,
    scale: number,
  ) {
    const mapped = new Map<HeroRigPart, SpriteFrame>();
    for (const part of HERO_RIG_PARTS) {
      const srcKey: DeepSeekPart = part === 'weapon' ? 'crossbow' : part;
      const sf = frames.get(srcKey);
      if (sf) {
        mapped.set(part, sf);
      }
    }
    super(host, 'deepseek', mapped, scale);
  }
}
