import { MongoServerError } from 'mongodb';
import { MongoConfigError, readMongoConfig } from '../config';
import { assertSafeKeys, fromDoc, isDuplicateKeyError, toDoc, UnsafeDocumentError } from '../documents';
import { jobView, type GenerationJobRecord } from '../generationJobRepository';

// Pure parts of the persistence layer; these run without a database.

describe('readMongoConfig', () => {
  const uri = 'mongodb://user:secret@127.0.0.1:27017/?authSource=admin';

  it('reads and trims MONGO_URI and MONGO_DB', () => {
    expect(readMongoConfig({ MONGO_URI: ` ${uri} `, MONGO_DB: 'adventure_master' })).toEqual({ uri, dbName: 'adventure_master' });
    expect(readMongoConfig({ MONGO_URI: 'mongodb+srv://cluster.example', MONGO_DB: 'db-1' }).uri).toBe('mongodb+srv://cluster.example');
  });

  it.each([
    [{ MONGO_DB: 'db' }, 'MONGO_URI is not set'],
    [{ MONGO_URI: '  ', MONGO_DB: 'db' }, 'MONGO_URI is not set'],
    [{ MONGO_URI: 'http://127.0.0.1', MONGO_DB: 'db' }, 'MONGO_URI must start with'],
    [{ MONGO_URI: uri }, 'MONGO_DB is not set'],
    [{ MONGO_URI: uri, MONGO_DB: 'bad.name' }, 'MONGO_DB may only contain'],
  ])('rejects %p', (env, message) => {
    expect(() => readMongoConfig(env)).toThrow(MongoConfigError);
    expect(() => readMongoConfig(env)).toThrow(message);
  });

  it('never puts the URI (and its password) into the error message', () => {
    try {
      readMongoConfig({ MONGO_URI: 'postgres://user:secret@host', MONGO_DB: 'db' });
      throw new Error('expected a MongoConfigError');
    } catch (error) {
      expect((error as Error).message).not.toContain('secret');
    }
  });
});

describe('toDoc / fromDoc', () => {
  it('maps id to _id and back, dropping storage fields', () => {
    const record = { id: 'a1', title: 'T', nested: { list: [1, 2] } };
    const doc = toDoc(record);
    expect(doc).toEqual({ _id: 'a1', title: 'T', nested: { list: [1, 2] } });
    expect(fromDoc({ ...doc, version: 3, inProgress: true } as typeof doc, ['version', 'inProgress'])).toEqual(record);
  });

  it('rejects field names that MongoDB treats as operators or paths', () => {
    expect(() => toDoc({ id: 'x', meta: { $where: 'sleep(1)' } })).toThrow(UnsafeDocumentError);
    expect(() => toDoc({ id: 'x', list: [{ 'a.b': 1 }] })).toThrow('Unsafe field name at list[0]');
    expect(() => assertSafeKeys({ ['a\0b']: 1 })).toThrow(UnsafeDocumentError);
  });

  it('allows $ and . inside values', () => {
    expect(() => assertSafeKeys({ text: '$where a.b', list: ['$gt'] })).not.toThrow();
  });
});

describe('isDuplicateKeyError', () => {
  it('recognises E11000 only', () => {
    expect(isDuplicateKeyError(new MongoServerError({ code: 11000, errmsg: 'E11000 duplicate key' }))).toBe(true);
    expect(isDuplicateKeyError(new MongoServerError({ code: 2, errmsg: 'bad value' }))).toBe(false);
    expect(isDuplicateKeyError(new Error('E11000'))).toBe(false);
  });
});

describe('jobView', () => {
  const job: GenerationJobRecord = {
    id: 'job1',
    config: {} as GenerationJobRecord['config'],
    status: 'RUNNING',
    step: 2,
    totalSteps: 5,
    createdAt: 1,
    updatedAt: 2,
  };

  it('exposes progress but not the config or timestamps', () => {
    expect(jobView(job)).toEqual({ id: 'job1', status: 'RUNNING', step: 2, totalSteps: 5 });
    expect(jobView({ ...job, status: 'COMPLETE', adventureId: 'adv' })).toMatchObject({ adventureId: 'adv' });
    expect(jobView({ ...job, status: 'FAILED', error: 'AI_TIMEOUT' })).toMatchObject({ error: 'AI_TIMEOUT' });
  });
});
