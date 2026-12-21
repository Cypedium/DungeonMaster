import type { Difficulty } from './types';

const DIFFICULTY_TEXT: Record<Difficulty, string> = { EASY: 'Lätt', NORMAL: 'Normal', HARD: 'Svår' };

/**
 * Builds the player-facing roll instruction from the rules-agnostic check and the group's
 * own rule notes, e.g. "Den som ror slår för Styrka (Normal). Enligt era regler: T20 under."
 */
export function checkInstruction(who: string, ability: string, difficulty: Difficulty, ruleNotes: string): string {
  const base = `${who} slår för ${ability} (${DIFFICULTY_TEXT[difficulty]}).`;
  return ruleNotes.trim() ? `${base} Enligt era regler: ${ruleNotes.trim()}` : base;
}
