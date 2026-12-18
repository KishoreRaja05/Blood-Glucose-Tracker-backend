const mockStore = new Map();

const mockClient = {
  get: jest.fn(),
  set: jest.fn(),
  incr: jest.fn(),
};

jest.mock('../src/config/redis', () => ({
  getClient: jest.fn(() => mockClient),
  waitForReady: jest.fn(async () => mockClient),
  isEnabled: jest.fn(() => true),
  quit: jest.fn(async () => {}),
}));

const redis = require('../src/config/redis');
const cache = require('../src/services/cache.service');

describe('Report cache service', () => {
  beforeEach(() => {
    mockStore.clear();
    jest.clearAllMocks();
    redis.getClient.mockReturnValue(mockClient);
    redis.waitForReady.mockResolvedValue(mockClient);

    mockClient.get.mockImplementation(async (key) =>
      mockStore.has(key) ? mockStore.get(key) : null
    );
    mockClient.set.mockImplementation(async (key, value) => {
      mockStore.set(key, value);
      return 'OK';
    });
    mockClient.incr.mockImplementation(async (key) => {
      const next = (Number(mockStore.get(key)) || 0) + 1;
      mockStore.set(key, String(next));
      return next;
    });
  });

  it('stores serialized values and serves subsequent hits without the loader', async () => {
    const payload = { count: 2, stats: { highest: 150, average: 125.5 } };
    const loader = jest.fn(async () => payload);

    const first = await cache.getOrSet('sweety:test:reports', 60, loader);
    const second = await cache.getOrSet('sweety:test:reports', 60, loader);

    expect(first).toEqual(payload);
    expect(second).toEqual(payload);
    expect(loader).toHaveBeenCalledTimes(1);
    expect(mockClient.set).toHaveBeenCalledWith(
      'sweety:test:reports',
      JSON.stringify(payload),
      'EX',
      60
    );
  });

  it('invalidates all report versions for a user after a mutation', async () => {
    const loader = jest.fn(async () => ({ count: 1 }));

    await cache.getReport(7, 'reports', '2026-10-15', loader);
    await cache.getReport(7, 'reports', '2026-10-15', loader);
    expect(loader).toHaveBeenCalledTimes(1);

    const oldKey = cache.buildReportKey(7, 0, 'reports', '2026-10-15');
    expect(mockStore.has(oldKey)).toBe(true);

    await cache.invalidateUser(7);
    expect(mockClient.incr).toHaveBeenCalledWith('sweety:ver:7');

    await cache.getReport(7, 'reports', '2026-10-15', loader);
    expect(loader).toHaveBeenCalledTimes(2);
    expect(
      mockStore.has(cache.buildReportKey(7, 1, 'reports', '2026-10-15'))
    ).toBe(true);
  });

  it('isolates report caches between different users', async () => {
    const loaderA = jest.fn(async () => ({ user: 'A' }));
    const loaderB = jest.fn(async () => ({ user: 'B' }));

    await cache.getReport(1, 'daily', '2026-10-15', loaderA);
    await cache.getReport(2, 'daily', '2026-10-15', loaderB);

    expect(loaderA).toHaveBeenCalledTimes(1);
    expect(loaderB).toHaveBeenCalledTimes(1);
    expect(mockStore.has(cache.buildReportKey(1, 0, 'daily', '2026-10-15'))).toBe(
      true
    );
    expect(mockStore.has(cache.buildReportKey(2, 0, 'daily', '2026-10-15'))).toBe(
      true
    );
  });

  it('bypasses the cache entirely when Redis is disabled', async () => {
    redis.getClient.mockReturnValue(null);
    redis.waitForReady.mockResolvedValue(null);
    const loader = jest.fn(async () => ({ fresh: true }));

    const value = await cache.getReport(7, 'daily', '2026-10-15', loader);

    expect(value).toEqual({ fresh: true });
    expect(loader).toHaveBeenCalledTimes(1);
    expect(mockClient.get).not.toHaveBeenCalled();
    expect(mockClient.set).not.toHaveBeenCalled();
  });

  it('still returns fresh results when Redis commands fail', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockClient.get.mockRejectedValueOnce(new Error('connection lost'));
    mockClient.set.mockRejectedValueOnce(new Error('read only'));
    const loader = jest.fn(async () => ({ count: 5 }));

    try {
      const value = await cache.getOrSet('sweety:test:fallback', 60, loader);
      expect(value).toEqual({ count: 5 });
      expect(loader).toHaveBeenCalledTimes(1);
    } finally {
      warnSpy.mockRestore();
    }
  });
});
