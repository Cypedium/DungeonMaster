import { MAX_INTERMEDIATE_SCENES } from './limits';
import type { AdventureLength, KeyScene, NodeType } from './types';

// PacingPolicy (technical-description.md §6.3): pure rules for what the next generated node may be.
// Everything is derived from the live (non-undone) nodes, so undo automatically rewinds pacing too.

export interface PacedNode {
  type: NodeType;
  keySceneId?: string;
}

export interface PacingDecision {
  /** True when the story already reached an ending; nothing more may be generated. */
  finished: boolean;
  currentKeySceneId?: string;
  nextKeySceneId?: string;
  /** Scenes generated after entering the current key scene. */
  intermediateScenesUsed: number;
  intermediateScenesRemaining: number;
  /** The next node must enter `nextKeySceneId`. */
  mustEnterNextKeyScene: boolean;
  /** The final key scene is exhausted; the next node must be an ENDING. */
  mustEnd: boolean;
  /** An ENDING is allowed (only within the final key scene). */
  mayEnd: boolean;
  /** Key scene ids a non-ending node may use. Empty when `mustEnd` or `finished`. */
  allowedKeySceneIds: string[];
}

export function orderedKeyScenes(keyScenes: KeyScene[]): KeyScene[] {
  return [...keyScenes].sort((a, b) => a.order - b.order);
}

export function decidePacing(keyScenes: KeyScene[], length: AdventureLength, liveNodes: PacedNode[]): PacingDecision {
  const ordered = orderedKeyScenes(keyScenes);
  const maxIntermediate = MAX_INTERMEDIATE_SCENES[length];
  const base = { finished: false, intermediateScenesUsed: 0, mustEnd: false, mayEnd: false };

  if (ordered.length === 0) throw new Error('An adventure needs at least one key scene');

  const last = liveNodes.at(-1);
  if (!last) {
    return {
      ...base,
      nextKeySceneId: ordered[0].id,
      intermediateScenesRemaining: maxIntermediate,
      mustEnterNextKeyScene: true,
      allowedKeySceneIds: [ordered[0].id],
    };
  }

  if (last.type === 'ENDING') {
    return { ...base, finished: true, intermediateScenesRemaining: 0, mustEnterNextKeyScene: false, allowedKeySceneIds: [] };
  }

  const currentKeySceneId = [...liveNodes].reverse().find((node) => node.keySceneId)?.keySceneId ?? ordered[0].id;
  const index = Math.max(0, ordered.findIndex((scene) => scene.id === currentKeySceneId));
  const next = ordered[index + 1];

  // Count the trailing run of nodes in the current key scene; the first of them is the key scene itself.
  let inCurrent = 0;
  for (let i = liveNodes.length - 1; i >= 0 && liveNodes[i].keySceneId === currentKeySceneId; i--) inCurrent++;
  const used = Math.max(0, inCurrent - 1);
  const exhausted = used >= maxIntermediate;

  if (!next) {
    return {
      ...base,
      currentKeySceneId,
      intermediateScenesUsed: used,
      intermediateScenesRemaining: Math.max(0, maxIntermediate - used),
      mustEnterNextKeyScene: false,
      mustEnd: exhausted,
      mayEnd: true,
      allowedKeySceneIds: exhausted ? [] : [currentKeySceneId],
    };
  }

  return {
    ...base,
    currentKeySceneId,
    nextKeySceneId: next.id,
    intermediateScenesUsed: used,
    intermediateScenesRemaining: Math.max(0, maxIntermediate - used),
    mustEnterNextKeyScene: exhausted,
    allowedKeySceneIds: exhausted ? [next.id] : [currentKeySceneId, next.id],
  };
}
