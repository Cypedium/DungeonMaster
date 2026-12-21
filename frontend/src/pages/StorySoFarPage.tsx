import { useEffect, useState } from 'react';
import { api } from '../services';
import type { StoryEntry } from '../services/types';
import { ErrorBanner, LoadingPage, Paragraphs } from '../components/common';
import { describeDecision } from '../components/PlayPanels';
import { paths } from '../router';
import { sv } from '../i18n/sv';

export function StorySoFarPage({ id }: { id: string }) {
  const [entries, setEntries] = useState<StoryEntry[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    api.getStory(id).then(setEntries).catch(setError);
  }, [id]);

  if (!entries) return error ? <div className="page"><ErrorBanner error={error} /></div> : <LoadingPage />;

  return (
    <div className="page narrow-page story-page">
      <div className="page-title-row">
        <h1>{sv.story.title}</h1>
        <a className="btn" href={paths.play(id)}>
          {sv.story.backToGame}
        </a>
      </div>
      {entries.length === 0 && <p className="muted">{sv.story.empty}</p>}
      <ol className="story-list">
        {entries.map(({ node, decision }) => (
          <li key={node.id} className="story-entry">
            {node.keySceneName && <span className="story-place">{node.keySceneName}</span>}
            <div className="scene-text">
              <Paragraphs text={node.text} />
            </div>
            {decision && <p className="story-decision">→ {describeDecision(decision)}</p>}
          </li>
        ))}
      </ol>
    </div>
  );
}
