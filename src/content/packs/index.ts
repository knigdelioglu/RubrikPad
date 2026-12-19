import type { Rubric } from '../../types.ts';
import { TDE_11_CONTENT_PACK } from './tde11Pack.ts';
import { TDE_GENERAL_CONTENT_PACK } from './tdeGeneralPack.ts';
import { materializeContentPackRubrics, type ContentPack } from './types.ts';

export type { ContentPack };
export { materializeContentPackRubrics, TDE_11_CONTENT_PACK, TDE_GENERAL_CONTENT_PACK };

export const BUILT_IN_CONTENT_PACKS: readonly ContentPack[] = [
  TDE_11_CONTENT_PACK,
  TDE_GENERAL_CONTENT_PACK,
];

/**
 * Resolves all rubrics across the provided declarative content packs
 * (defaults to `BUILT_IN_CONTENT_PACKS`).
 */
export function getContentPackRubrics(
  packs: readonly ContentPack[] = BUILT_IN_CONTENT_PACKS
): Rubric[] {
  return packs.flatMap((pack) => materializeContentPackRubrics(pack));
}
