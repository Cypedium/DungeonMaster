import { decidePacing } from '../pacing';
import { keyScene } from './fixtures';

const scenes = [keyScene(2, 'b'), keyScene(1, 'a'), keyScene(3, 'c')];
const nodes = (...ids: string[]) => ids.map((keySceneId) => ({ type: 'SCENE' as const, keySceneId }));

describe('PacingPolicy', () => {
  it('starts in the first key scene by order', () => {
    const pacing = decidePacing(scenes, 'MEDIUM', []);
    expect(pacing.allowedKeySceneIds).toEqual(['a']);
    expect(pacing.mustEnterNextKeyScene).toBe(true);
  });

  it('allows staying or moving on while intermediate scenes remain', () => {
    const pacing = decidePacing(scenes, 'MEDIUM', nodes('a', 'a'));
    expect(pacing).toMatchObject({ currentKeySceneId: 'a', nextKeySceneId: 'b', intermediateScenesUsed: 1, intermediateScenesRemaining: 1 });
    expect(pacing.allowedKeySceneIds).toEqual(['a', 'b']);
    expect(pacing.mayEnd).toBe(false);
  });

  it('forces the next key scene when the length limit is reached', () => {
    const short = decidePacing(scenes, 'SHORT', nodes('a', 'a'));
    expect(short.mustEnterNextKeyScene).toBe(true);
    expect(short.allowedKeySceneIds).toEqual(['b']);
  });

  it('allows an ending only in the final key scene and forces it when exhausted', () => {
    expect(decidePacing(scenes, 'SHORT', nodes('a', 'b', 'c')).mayEnd).toBe(true);
    const exhausted = decidePacing(scenes, 'SHORT', nodes('a', 'b', 'c', 'c'));
    expect(exhausted.mustEnd).toBe(true);
    expect(exhausted.allowedKeySceneIds).toEqual([]);
  });

  it('reports a finished story', () => {
    expect(decidePacing(scenes, 'LONG', [...nodes('a', 'b', 'c'), { type: 'ENDING', keySceneId: 'c' }]).finished).toBe(true);
  });

  it('uses the last node that names a key scene', () => {
    const pacing = decidePacing(scenes, 'LONG', [...nodes('a', 'b'), { type: 'COMBAT' }]);
    expect(pacing.currentKeySceneId).toBe('b');
  });

  it('rejects an adventure without key scenes', () => {
    expect(() => decidePacing([], 'SHORT', [])).toThrow();
  });
});
