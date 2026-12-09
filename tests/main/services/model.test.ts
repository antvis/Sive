import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRepositories } from '../../../src/main/db/repository';
import { ModelService } from '../../../src/main/services/model';
import { createTestDb } from '../../helpers/db';

vi.mock('electron', () => ({ safeStorage: {} }));

const provider = {
  name: 'First provider',
  baseURL: 'https://example.com/v1',
  apiKey: '',
  modelIds: ['first-model', 'second-model'],
};

describe('ModelService', () => {
  let testDb: Awaited<ReturnType<typeof createTestDb>>;
  let repositories: ReturnType<typeof createRepositories>;
  let service: ModelService;

  beforeEach(async () => {
    testDb = await createTestDb();
    repositories = createRepositories(testDb.database);
    service = new ModelService(testDb.database, repositories);
  });

  afterEach(() => testDb.close());

  it('sets the first provider and its first model as the default', () => {
    service.save(provider);

    expect(repositories.settings.getActiveModel()).toEqual({
      providerId: service.list()[0].id,
      model: 'first-model',
    });
    expect(service.getDefaultModelConfig()).toMatchObject({
      baseURL: provider.baseURL,
      model: 'first-model',
    });
  });

  it('keeps the selected default when adding another provider', () => {
    service.save(provider);
    const [{ id }] = service.list();
    service.activate(id, 'second-model');

    service.save({ ...provider, name: 'Another provider', modelIds: ['other-model'] });

    expect(repositories.settings.getActiveModel()).toEqual({ providerId: id, model: 'second-model' });
  });

  it('does not auto-select a new provider while an existing provider remains', () => {
    service.save(provider);
    const [{ id }] = service.list();
    service.activate(id);
    service.save({ ...provider, name: 'Another provider' });
    service.remove(id);

    service.save({ ...provider, name: 'Third provider' });

    expect(repositories.settings.getActiveModel()).toEqual({ providerId: '' });
  });
});
