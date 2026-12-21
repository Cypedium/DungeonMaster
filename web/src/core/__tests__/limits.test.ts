import { clampKeySceneCount, skeletonStepCount } from '../limits';

describe('limits', () => {
  it('counts skeleton steps: premise, outline and one step per batch of 8 key scenes', () => {
    expect(skeletonStepCount(3)).toBe(3);
    expect(skeletonStepCount(8)).toBe(3);
    expect(skeletonStepCount(9)).toBe(4);
    expect(skeletonStepCount(20)).toBe(5);
    expect(skeletonStepCount(40)).toBe(7);
  });

  it('clamps the key-scene count to 3-40', () => {
    expect(clampKeySceneCount(1)).toBe(3);
    expect(clampKeySceneCount(12.4)).toBe(12);
    expect(clampKeySceneCount(99)).toBe(40);
    expect(clampKeySceneCount(Number.NaN)).toBe(3);
  });
});
