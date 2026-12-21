import { useState } from 'react';
import type { ChoiceView, CombatResult, DecisionView, PendingCheck, StoryNodeView } from '../services/types';
import { Paragraphs } from './common';
import { sv } from '../i18n/sv';

const MAX_CUSTOM_TEXT = 300;
const COMBAT_RESULTS: CombatResult[] = ['WON', 'FLED', 'LOST'];

export function describeDecision(decision: DecisionView): string {
  const parts: string[] = [];
  if (decision.choiceLabel) parts.push(decision.choiceLabel);
  if (decision.customText) parts.push(`${sv.play.customPrefix}: ”${decision.customText}”`);
  if (decision.checkResult) parts.push(sv.enums.checkResult[decision.checkResult]);
  if (decision.combatResult) parts.push(`${sv.play.combatPrefix}: ${sv.enums.combatResult[decision.combatResult]}`);
  return parts.join(' – ');
}

export function SceneCard({ node }: { node: StoryNodeView }) {
  return (
    <article className={`scene-card scene-${node.type.toLowerCase()}`}>
      {node.type === 'COMBAT' && <span className="badge badge-combat">{sv.play.combatBadge}</span>}
      {node.type === 'ENDING' && <span className="badge badge-ending">{sv.play.endingBadge}</span>}
      <div className="scene-text">
        <Paragraphs text={node.text} />
      </div>
      {node.boardInstruction && (
        <div className="board-instruction">
          <strong>{sv.play.board}:</strong> {node.boardInstruction}
        </div>
      )}
    </article>
  );
}

interface ChoiceListProps {
  choices: ChoiceView[];
  disabled: boolean;
  onChoose: (choiceId: string) => void;
}

export function ChoiceList({ choices, disabled, onChoose }: ChoiceListProps) {
  return (
    <ol className="choices">
      {choices.map((choice, index) => (
        <li key={choice.id}>
          <button type="button" className="choice" disabled={disabled} onClick={() => onChoose(choice.id)}>
            <span className="choice-key">{index + 1}</span>
            <span className="choice-label">{choice.label}</span>
            {choice.check && (
              <span className="choice-check">
                🎲 {sv.play.requiresCheck(choice.check.ability, sv.enums.difficulty[choice.check.difficulty])}
              </span>
            )}
          </button>
        </li>
      ))}
    </ol>
  );
}

export function CustomChoice({ disabled, onSubmit }: { disabled: boolean; onSubmit: (text: string) => void }) {
  const [text, setText] = useState('');
  const trimmed = text.trim();

  return (
    <form
      className="custom-choice"
      onSubmit={(event) => {
        event.preventDefault();
        if (!trimmed) return;
        onSubmit(trimmed);
        setText('');
      }}
    >
      <label className="field">
        <span className="field-label">{sv.play.customLabel}</span>
        <textarea
          rows={2}
          value={text}
          maxLength={MAX_CUSTOM_TEXT}
          placeholder={sv.play.customPlaceholder}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <button type="submit" className="btn" disabled={disabled || !trimmed}>
        {sv.play.customSubmit}
      </button>
    </form>
  );
}

export function CheckPanel({ check, disabled, onResult }: { check: PendingCheck; disabled: boolean; onResult: (success: boolean) => void }) {
  return (
    <section className="action-panel check-panel" aria-labelledby="check-title">
      <h2 id="check-title">🎲 {sv.play.checkTitle}</h2>
      <p className="check-instruction">{check.instruction}</p>
      <p>{sv.play.checkQuestion}</p>
      <div className="button-row">
        <button type="button" className="btn btn-success btn-large" disabled={disabled} onClick={() => onResult(true)}>
          <span className="choice-key">1</span> {sv.enums.checkResult.SUCCESS}
        </button>
        <button type="button" className="btn btn-danger btn-large" disabled={disabled} onClick={() => onResult(false)}>
          <span className="choice-key">2</span> {sv.enums.checkResult.FAILURE}
        </button>
      </div>
    </section>
  );
}

export function CombatPanel({ disabled, onResult }: { disabled: boolean; onResult: (result: CombatResult) => void }) {
  return (
    <section className="action-panel combat-panel" aria-labelledby="combat-title">
      <h2 id="combat-title">⚔️ {sv.play.combatTitle}</h2>
      <p>{sv.play.combatQuestion}</p>
      <div className="button-row">
        {COMBAT_RESULTS.map((result, index) => (
          <button key={result} type="button" className="btn btn-large" disabled={disabled} onClick={() => onResult(result)}>
            <span className="choice-key">{index + 1}</span> {sv.enums.combatResult[result]}
          </button>
        ))}
      </div>
    </section>
  );
}

export { COMBAT_RESULTS };
