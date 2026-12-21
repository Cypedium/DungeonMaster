import { useEffect, useState } from 'react';
import { api, newIdempotencyKey } from '../services';
import type { Adventure, PartyMember, PlaythroughView } from '../services/types';
import { MAX_PLAYERS } from '../data/ingredients';
import { ErrorBanner, LoadingPage, TextField } from '../components/common';
import { navigate, paths } from '../router';
import { sv } from '../i18n/sv';

const CUSTOM_OPTION = '__custom';

interface PartyRow {
  rowId: string;
  playerName: string;
  /** Character option id, CUSTOM_OPTION, or '' when nothing is chosen. */
  optionId: string;
  customArchetype: string;
  characterName: string;
}

const emptyRow = (): PartyRow => ({ rowId: crypto.randomUUID(), playerName: '', optionId: '', customArchetype: '', characterName: '' });

function rowsFromParty(party: PartyMember[]): PartyRow[] {
  return party.map((member) => ({
    rowId: crypto.randomUUID(),
    playerName: member.playerName,
    optionId: member.characterOptionId ?? (member.customArchetype ? CUSTOM_OPTION : ''),
    customArchetype: member.customArchetype ?? '',
    characterName: member.characterName,
  }));
}

function toPartyMembers(rows: PartyRow[]): PartyMember[] {
  return rows.map((row, index) => ({
    seat: index + 1,
    playerName: row.playerName.trim(),
    characterOptionId: row.optionId && row.optionId !== CUSTOM_OPTION ? row.optionId : undefined,
    customArchetype: row.optionId === CUSTOM_OPTION ? row.customArchetype.trim() : undefined,
    characterName: row.characterName.trim(),
  }));
}

const rowIsValid = (row: PartyRow) =>
  row.playerName.trim() !== '' && (row.optionId === CUSTOM_OPTION ? row.customArchetype.trim() !== '' : row.optionId !== '');

export function PartyPage({ id }: { id: string }) {
  const [playthrough, setPlaythrough] = useState<PlaythroughView | null>(null);
  const [adventure, setAdventure] = useState<Adventure | null>(null);
  const [rows, setRows] = useState<PartyRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [showValidation, setShowValidation] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    (async () => {
      try {
        const view = await api.getPlaythrough(id);
        if (view.status !== 'SETUP') {
          navigate(paths.play(id));
          return;
        }
        const loadedAdventure = await api.getAdventure(view.adventureId);
        setPlaythrough(view);
        setAdventure(loadedAdventure);
        setRows(
          view.party.length > 0
            ? rowsFromParty(view.party)
            : Array.from({ length: loadedAdventure.config.playerCount }, emptyRow),
        );
      } catch (loadError) {
        setError(loadError);
      }
    })();
  }, [id]);

  if (!playthrough || !adventure) return error ? <div className="page"><ErrorBanner error={error} /></div> : <LoadingPage />;

  const updateRow = (rowId: string, patch: Partial<PartyRow>) =>
    setRows((current) => current.map((row) => (row.rowId === rowId ? { ...row, ...patch } : row)));

  const start = async () => {
    if (!rows.every(rowIsValid)) {
      setShowValidation(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.setParty(id, toPartyMembers(rows), newIdempotencyKey());
      await api.startPlaythrough(id, newIdempotencyKey());
      navigate(paths.play(id));
    } catch (startError) {
      setError(startError);
      setBusy(false);
    }
  };

  const ruleNotes = adventure.config.ruleNotes;

  return (
    <div className="page party-page">
      <h1>
        {sv.party.title} – {adventure.title}
      </h1>
      <p className="lead">{sv.party.lead}</p>
      {ruleNotes && <p className="muted">{sv.party.rulesNote(ruleNotes)}</p>}

      <section>
        <h2>{sv.party.optionsTitle}</h2>
        <div className="card-grid">
          {adventure.characterOptions.map((option) => (
            <div key={option.id} className="card option-card">
              <h3>{option.archetype}</h3>
              <p>{option.description}</p>
              <p className="muted">
                {sv.party.strengths}: {option.suggestedStrengths.join(', ')}
              </p>
              <p className="roll-instruction">🎲 {option.rollInstruction}</p>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2>{sv.party.playersTitle}</h2>
        <ol className="party-rows">
          {rows.map((row, index) => {
            const invalid = showValidation && !rowIsValid(row);
            return (
              <li key={row.rowId} className={`card party-row ${invalid ? 'invalid' : ''}`}>
                <h3>{sv.party.seat(index + 1)}</h3>
                <div className="form-row">
                  <TextField label={sv.party.playerName} value={row.playerName} maxLength={40} onChange={(playerName) => updateRow(row.rowId, { playerName })} />
                  <label className="field">
                    <span className="field-label">{sv.party.character}</span>
                    <select value={row.optionId} onChange={(event) => updateRow(row.rowId, { optionId: event.target.value })}>
                      <option value="">{sv.party.choose}</option>
                      {adventure.characterOptions.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.archetype}
                        </option>
                      ))}
                      <option value={CUSTOM_OPTION}>{sv.party.custom}</option>
                    </select>
                  </label>
                  {row.optionId === CUSTOM_OPTION && (
                    <TextField label={sv.party.customArchetype} value={row.customArchetype} maxLength={40} onChange={(customArchetype) => updateRow(row.rowId, { customArchetype })} />
                  )}
                  <TextField label={sv.party.characterName} value={row.characterName} maxLength={40} onChange={(characterName) => updateRow(row.rowId, { characterName })} />
                </div>
                {rows.length > 1 && (
                  <button type="button" className="btn btn-ghost btn-small" onClick={() => setRows(rows.filter((entry) => entry.rowId !== row.rowId))}>
                    {sv.common.remove}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
        {rows.length < MAX_PLAYERS ? (
          <button type="button" className="btn" onClick={() => setRows([...rows, emptyRow()])}>
            {sv.party.addPlayer}
          </button>
        ) : (
          <p className="muted">{sv.party.maxPlayers}</p>
        )}
      </section>

      <div className="sticky-actions">
        {showValidation && !rows.every(rowIsValid) && <div className="banner banner-error">{sv.party.invalid}</div>}
        <ErrorBanner error={error} />
        <div className="button-row">
          <button type="button" className="btn btn-primary btn-large" disabled={busy} onClick={start}>
            {busy ? sv.party.starting : sv.party.start}
          </button>
        </div>
      </div>
    </div>
  );
}
