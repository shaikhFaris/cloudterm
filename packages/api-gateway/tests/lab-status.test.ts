import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';
import type { Request, Response } from 'express';
import { ApiError } from 'shared/utils/ApiError';

const userId = '83bcfe2d-bcaa-41e5-8b3a-4875ee43019a';
const labId = '4d3f5c21-cfde-4e53-a7d5-bf43a513d153';
process.env.DB_URL ??= 'postgresql://test:test@127.0.0.1:5432/test';
const services = await import('../src/modules/lab/lab-services');
const labCountStore = await import('shared/db/lab-count');
const {
  handleCreateLab, handleGetActiveLab, handleGetLabActivity, handleGetLabStatus, handleGetRunningLabCount,
} = await import('../src/modules/lab/lab-controller');
let getLabStatus: ReturnType<typeof spyOn<typeof services, 'getLabStatus'>>;
afterEach(() => mock.restore());

function response() {
  const res = { status: mock(), json: mock(), set: mock() };
  res.status.mockReturnValue(res);
  return res;
}

describe('running lab count handler', () => {
  test('requires authentication before reading the snapshot', async () => {
    const getCount = spyOn(labCountStore, 'getRunningLabCount');
    await expect(handleGetRunningLabCount({} as Request, response() as unknown as Response, mock()))
      .rejects.toMatchObject({ status: 401 });
    expect(getCount).not.toHaveBeenCalled();
  });

  test('distinguishes a missing snapshot from an observed count of zero', async () => {
    const snapshot = { runningLabs: 0, observedAt: new Date() };
    spyOn(labCountStore, 'getRunningLabCount').mockResolvedValueOnce(null).mockResolvedValueOnce(snapshot);

    for (const expected of [null, snapshot]) {
      const res = response();
      await handleGetRunningLabCount({ user: { id: userId } } as Request, res as unknown as Response, mock());
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(expected);
      expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
    }
  });
});

test('lab activity requires authentication and returns the combined counts uncached', async () => {
  const snapshot = { queue: { queuedLabs: 3, pendingLabs: 1 }, running: null };
  const getActivity = spyOn(services, 'getLabActivity').mockResolvedValue(snapshot);
  const res = response();

  await expect(handleGetLabActivity({} as Request, res as unknown as Response, mock()))
    .rejects.toMatchObject({ status: 401 });
  expect(getActivity).not.toHaveBeenCalled();
  await handleGetLabActivity({ user: { id: userId } } as Request, res as unknown as Response, mock());
  expect(res.status).toHaveBeenCalledWith(200);
  expect(res.json).toHaveBeenCalledWith(snapshot);
  expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
});

describe('lab status handler', () => {
  beforeEach(() => {
    getLabStatus = spyOn(services, 'getLabStatus');
  });

  test('requires an authenticated user before calling the service', async () => {
    await expect(handleGetLabStatus({ params: { labId } } as unknown as Request,
      response() as unknown as Response, mock())).rejects.toMatchObject({ status: 401 });
    expect(getLabStatus).not.toHaveBeenCalled();
  });

  test('rejects missing, malformed, and non-string lab IDs before calling the service', async () => {
    for (const invalidId of [undefined, '', 'not-a-uuid', ['one', 'two'], 123]) {
      const res = response();
      await handleGetLabStatus({ user: { id: userId }, params: { labId: invalidId } } as unknown as Request,
        res as unknown as Response, mock());
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'Validation Error', details: [
        { path: 'params.labId', message: expect.any(String) },
      ] });
    }
    expect(getLabStatus).not.toHaveBeenCalled();
  });

  test('passes the authenticated user and validated lab ID to the status service', async () => {
    const status = { labId, status: 'running' as const, expiresAt: new Date() };
    getLabStatus.mockResolvedValue(status);
    const res = response();
    await handleGetLabStatus({ user: { id: userId }, params: { labId } } as unknown as Request,
      res as unknown as Response, mock());
    expect(getLabStatus).toHaveBeenCalledWith(userId, labId);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(status);
    expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
  });

  test('propagates service errors to the global error handler', async () => {
    getLabStatus.mockRejectedValue(new ApiError(404, 'Lab not found.'));
    await expect(handleGetLabStatus({ user: { id: userId }, params: { labId } } as unknown as Request,
      response() as unknown as Response, mock())).rejects.toMatchObject({ status: 404 });
  });
});

describe('lab creation and recovery handlers', () => {
  test('requires authentication for creation and active-lab discovery', async () => {
    for (const handler of [handleCreateLab, handleGetActiveLab]) {
      await expect(handler({} as Request, response() as unknown as Response, mock()))
        .rejects.toMatchObject({ status: 401 });
    }
  });

  test('requires a single valid UUID idempotency header before creating a lab', async () => {
    const create = spyOn(services, 'createLab');
    for (const header of [undefined, '', 'not-a-uuid', `${labId}, ${labId}`, 'a'.repeat(300)]) {
      await expect(handleCreateLab({ user: { id: userId }, get: () => header } as unknown as Request,
        response() as unknown as Response, mock())).rejects.toMatchObject({ status: 400 });
    }
    expect(create).not.toHaveBeenCalled();
  });

  test('normalizes keys and returns 202 for queued labs and 200 for replayed terminal labs', async () => {
    const create = spyOn(services, 'createLab');
    for (const status of ['queued', 'running', 'deleted'] as const) {
      create.mockResolvedValue({ labId, jobId: labId, status });
      const res = response();
      await handleCreateLab({ user: { id: userId }, get: () => labId.toUpperCase() } as unknown as Request,
        res as unknown as Response, mock());
      expect(create).toHaveBeenLastCalledWith(userId, labId);
      expect(res.status).toHaveBeenCalledWith(status === 'queued' ? 202 : 200);
      expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
    }
  });

  test('returns only the authenticated user\'s active lab without caching', async () => {
    const active = spyOn(services, 'getActiveLab').mockResolvedValue(null);
    const res = response();
    await handleGetActiveLab({ user: { id: userId } } as Request, res as unknown as Response, mock());
    expect(active).toHaveBeenCalledWith(userId);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(null);
    expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
  });
});
