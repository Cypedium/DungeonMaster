import { INGREDIENT_CATEGORIES, nextTagState, type TagState } from '../data/ingredients';
import { sv } from '../i18n/sv';

interface IngredientPickerProps {
  tagStates: Record<string, TagState>;
  onChange: (tagStates: Record<string, TagState>) => void;
}

const STATE_SYMBOL: Record<TagState, string> = { SELECTED: '•', REQUIRED: '✓', EXCLUDED: '✕' };

/** Chips per category; each click cycles a tag through selected → required → excluded → off. */
export function IngredientPicker({ tagStates, onChange }: IngredientPickerProps) {
  const toggle = (tag: string) => {
    const next = nextTagState(tagStates[tag]);
    const updated = { ...tagStates };
    if (next) updated[tag] = next;
    else delete updated[tag];
    onChange(updated);
  };

  return (
    <div className="ingredients">
      {INGREDIENT_CATEGORIES.map((category) => (
        <fieldset key={category.id} className="ingredient-category">
          <legend>{sv.ingredients.categories[category.id]}</legend>
          <div className="chips">
            {category.tags.map((tag) => {
              const state = tagStates[tag];
              const label = sv.ingredients.tags[tag] ?? tag;
              return (
                <button
                  key={tag}
                  type="button"
                  className={`chip ${state ? `chip-${state.toLowerCase()}` : ''}`}
                  aria-label={`${label}: ${sv.generator.stateAria[state ?? 'OFF']}`}
                  onClick={() => toggle(tag)}
                >
                  {state && <span aria-hidden="true">{STATE_SYMBOL[state]} </span>}
                  {label}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

export function IngredientLegend() {
  return (
    <div className="legend">
      <span className="chip chip-selected">• {sv.generator.legendSelected}</span>
      <span className="chip chip-required">✓ {sv.generator.legendRequired}</span>
      <span className="chip chip-excluded">✕ {sv.generator.legendExcluded}</span>
    </div>
  );
}
