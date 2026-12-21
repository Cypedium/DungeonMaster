import { useEffect, useMemo, useState } from 'react';
import { api, isMockMode } from '../services';
import type { AdventureConfig, AdventureLength, Difficulty } from '../services/types';
import {
  clampKeySceneCount,
  DEFAULT_KEY_SCENES,
  INGREDIENT_CATEGORIES,
  MAX_KEY_SCENES,
  MAX_PLAYERS,
  MIN_KEY_SCENES,
  type TagState,
} from '../data/ingredients';
import { IngredientLegend, IngredientPicker } from '../components/IngredientPicker';
import { ErrorBanner, TextField } from '../components/common';
import { navigate, paths } from '../router';
import { sv } from '../i18n/sv';

const DRAFT_KEY = 'am.generatorDraft.v1';
export const LAST_CONFIG_KEY = 'am.lastConfig.v1';

const DIFFICULTIES: Difficulty[] = ['EASY', 'NORMAL', 'HARD'];
const LENGTHS: AdventureLength[] = ['SHORT', 'MEDIUM', 'LONG'];

interface GeneratorDraft {
  tagStates: Record<string, TagState>;
  title: string;
  notes: string;
  difficulty: Difficulty;
  length: AdventureLength;
  keySceneCount: number;
  playerCount: number;
  ruleNotes: string;
}

const DEFAULT_DRAFT: GeneratorDraft = {
  tagStates: { hunt: 'SELECTED', mountains: 'SELECTED', lake: 'SELECTED', epic: 'SELECTED', humorous: 'SELECTED', dragons: 'REQUIRED', giants: 'SELECTED' },
  title: '',
  notes: '',
  difficulty: 'NORMAL',
  length: 'MEDIUM',
  keySceneCount: DEFAULT_KEY_SCENES.MEDIUM,
  playerCount: 4,
  ruleNotes: '',
};

function loadDraft(): GeneratorDraft {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    return raw ? { ...DEFAULT_DRAFT, ...(JSON.parse(raw) as Partial<GeneratorDraft>) } : DEFAULT_DRAFT;
  } catch {
    return DEFAULT_DRAFT;
  }
}

/** Builds the AdventureConfig sent to the backend from the chip states and form fields. */
export function buildConfig(draft: GeneratorDraft): AdventureConfig {
  const categories: Record<string, string[]> = {};
  for (const category of INGREDIENT_CATEGORIES) {
    const chosen = category.tags.filter((tag) => draft.tagStates[tag] === 'SELECTED' || draft.tagStates[tag] === 'REQUIRED');
    if (chosen.length > 0) categories[category.id] = chosen;
  }
  const tagsIn = (state: TagState) => Object.keys(draft.tagStates).filter((tag) => draft.tagStates[tag] === state);
  return {
    title: draft.title.trim(),
    categories,
    requiredTags: tagsIn('REQUIRED'),
    excludedTags: tagsIn('EXCLUDED'),
    notes: draft.notes.trim(),
    difficulty: draft.difficulty,
    length: draft.length,
    keySceneCount: clampKeySceneCount(draft.keySceneCount),
    playerCount: draft.playerCount,
    ruleNotes: draft.ruleNotes.trim(),
  };
}

function findWarnings(draft: GeneratorDraft): string[] {
  const isOn = (tag: string) => draft.tagStates[tag] === 'SELECTED' || draft.tagStates[tag] === 'REQUIRED';
  const warnings: string[] = [];
  const typeTags = INGREDIENT_CATEGORIES.find((category) => category.id === 'types')?.tags ?? [];
  const creatureTags = INGREDIENT_CATEGORIES.find((category) => category.id === 'creatures')?.tags ?? [];

  if (!typeTags.some(isOn)) warnings.push(sv.generator.warnings.noType);
  if (draft.tagStates.combat === 'EXCLUDED' && creatureTags.filter(isOn).length >= 2) {
    warnings.push(sv.generator.warnings.combatExcludedWithCreatures);
  }
  if (isOn('horror') && isOn('humorous')) warnings.push(sv.generator.warnings.horrorAndHumor);
  if (isOn('heroic') && isOn('dark')) warnings.push(sv.generator.warnings.heroicAndDark);
  return warnings;
}

function TagSummary({ title, tags }: { title: string; tags: string[] }) {
  return (
    <div className="summary-group">
      <h3>{title}</h3>
      <p>{tags.length > 0 ? tags.map((tag) => sv.ingredients.tags[tag] ?? tag).join(', ') : sv.generator.summaryNone}</p>
    </div>
  );
}

export function GeneratorPage() {
  const [draft, setDraft] = useState<GeneratorDraft>(loadDraft);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  }, [draft]);

  const config = useMemo(() => buildConfig(draft), [draft]);
  const warnings = useMemo(() => findWarnings(draft), [draft]);
  const selectedOnly = Object.keys(draft.tagStates).filter((tag) => draft.tagStates[tag] === 'SELECTED');
  const update = (patch: Partial<GeneratorDraft>) => setDraft((current) => ({ ...current, ...patch }));

  const generate = async () => {
    setSubmitting(true);
    setError(null);
    try {
      sessionStorage.setItem(LAST_CONFIG_KEY, JSON.stringify(config));
      const { jobId } = await api.generateAdventure(config);
      navigate(paths.generation(jobId));
    } catch (generateError) {
      setError(generateError);
      setSubmitting(false);
    }
  };

  return (
    <div className="page generator-page">
      <h1>{sv.generator.title}</h1>
      <p className="lead">{sv.generator.lead}</p>
      <IngredientLegend />

      <div className="generator-layout">
        <div className="generator-main">
          <IngredientPicker tagStates={draft.tagStates} onChange={(tagStates) => update({ tagStates })} />

          <div className="card form-grid">
            <TextField label={sv.generator.titleLabel} value={draft.title} placeholder={sv.generator.titlePlaceholder} onChange={(title) => update({ title })} />
            <TextField label={sv.generator.notesLabel} value={draft.notes} placeholder={sv.generator.notesPlaceholder} multiline onChange={(notes) => update({ notes })} />

            <fieldset className="radio-group">
              <legend>{sv.generator.difficultyLabel}</legend>
              {DIFFICULTIES.map((difficulty) => (
                <label key={difficulty}>
                  <input type="radio" name="difficulty" checked={draft.difficulty === difficulty} onChange={() => update({ difficulty })} />
                  {sv.enums.difficulty[difficulty]}
                </label>
              ))}
            </fieldset>

            <fieldset className="radio-group">
              <legend>{sv.generator.lengthLabel}</legend>
              {LENGTHS.map((length) => (
                <label key={length}>
                  <input
                    type="radio"
                    name="length"
                    checked={draft.length === length}
                    onChange={() => update({ length, keySceneCount: DEFAULT_KEY_SCENES[length] })}
                  />
                  {sv.enums.length[length]}
                </label>
              ))}
            </fieldset>

            <label className="field">
              <span className="field-label">{sv.generator.keySceneCountLabel(config.keySceneCount)}</span>
              <div className="range-row">
                <input
                  type="range"
                  min={MIN_KEY_SCENES}
                  max={MAX_KEY_SCENES}
                  value={config.keySceneCount}
                  aria-label={sv.generator.keySceneCountAria}
                  onChange={(event) => update({ keySceneCount: Number(event.target.value) })}
                />
                <input
                  type="number"
                  className="range-number"
                  min={MIN_KEY_SCENES}
                  max={MAX_KEY_SCENES}
                  value={draft.keySceneCount}
                  aria-label={sv.generator.keySceneCountAria}
                  onChange={(event) => update({ keySceneCount: Number(event.target.value) })}
                  onBlur={() => update({ keySceneCount: clampKeySceneCount(draft.keySceneCount) })}
                />
              </div>
              <span className="field-hint">{sv.generator.keySceneCountHint(MIN_KEY_SCENES, MAX_KEY_SCENES)}</span>
            </label>

            <fieldset className="radio-group">
              <legend>{sv.generator.playersLabel}</legend>
              {Array.from({ length: MAX_PLAYERS }, (_, index) => index + 1).map((count) => (
                <label key={count}>
                  <input type="radio" name="players" checked={draft.playerCount === count} onChange={() => update({ playerCount: count })} />
                  {count}
                </label>
              ))}
            </fieldset>

            <TextField
              label={sv.generator.ruleNotesLabel}
              value={draft.ruleNotes}
              placeholder={sv.generator.ruleNotesPlaceholder}
              hint={sv.generator.ruleNotesHint}
              onChange={(ruleNotes) => update({ ruleNotes })}
            />
          </div>
        </div>

        <aside className="generator-summary card">
          <h2>{sv.generator.summaryTitle}</h2>
          <TagSummary title={sv.generator.summaryRequired} tags={config.requiredTags} />
          <TagSummary title={sv.generator.summarySelected} tags={selectedOnly} />
          <TagSummary title={sv.generator.summaryExcluded} tags={config.excludedTags} />
          <p className="muted">
            {sv.enums.difficulty[draft.difficulty]} · {sv.enums.length[draft.length]} · {sv.generator.keySceneSummary(config.keySceneCount)} · {draft.playerCount} {sv.generator.playersLabel.toLowerCase()}
          </p>
          {warnings.length > 0 && (
            <ul className="warnings">
              {warnings.map((warning) => (
                <li key={warning}>⚠️ {warning}</li>
              ))}
            </ul>
          )}
          <ErrorBanner error={error} />
          <button type="button" className="btn btn-primary btn-large btn-block" disabled={submitting} onClick={generate}>
            {submitting ? sv.generator.generating : sv.generator.generate}
          </button>
          {isMockMode && <p className="mock-note">{sv.generator.mockNote}</p>}
        </aside>
      </div>
    </div>
  );
}
