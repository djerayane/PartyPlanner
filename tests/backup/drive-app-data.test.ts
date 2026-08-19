import { createDriveAppDataClient, driveErrorCode } from '@/backup/driveAppData';

function response(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

it('lists and downloads only hidden app-data files', async () => {
  const fetcher = jest.fn()
    .mockResolvedValueOnce(response({ files: [{ id: '1', name: 'partyplanner-current.json', modifiedTime: '2026-08-19T10:00:00Z', version: '4' }] }))
    .mockResolvedValueOnce(response('{"backup":true}'));
  const client = createDriveAppDataClient(async () => 'token', fetcher);

  await expect(client.list('partyplanner-current.json')).resolves.toHaveLength(1);
  await expect(client.download('1')).resolves.toEqual({
    content: '{"backup":true}',
    revision: null,
  });

  expect(fetcher.mock.calls[0][0]).toContain('spaces=appDataFolder');
  expect(fetcher.mock.calls[0][0]).toContain('name+%3D+%27partyplanner-current.json%27');
  expect(fetcher.mock.calls[1][0]).toContain('alt=media');
  expect(fetcher.mock.calls[0][1].headers.Authorization).toBe('Bearer token');
});

it('treats an omitted files field as an empty app-data folder', async () => {
  const client = createDriveAppDataClient(
    async () => 'token',
    jest.fn().mockResolvedValue(response({})),
  );

  await expect(client.list()).resolves.toEqual([]);
});

it('creates multipart content and conditionally updates an existing file', async () => {
  const fetcher = jest.fn()
    .mockResolvedValueOnce(response({ id: '1', name: 'a', modifiedTime: '2026-08-19T10:00:00Z', version: '1' }, 200, { etag: 'etag-1' }))
    .mockResolvedValueOnce(response({ id: '1', name: 'a', modifiedTime: '2026-08-19T10:01:00Z', version: '2' }, 200, { etag: 'etag-2' }));
  const client = createDriveAppDataClient(async () => 'token', fetcher);

  await client.create('a', '{}', { generation: '1' });
  await client.update('1', '{"x":1}', 'etag-1', { generation: '2' });

  expect(fetcher.mock.calls[0][1].body).toContain('"parents":["appDataFolder"]');
  expect(fetcher.mock.calls[0][0]).toContain('fields=id%2Cname%2CmodifiedTime%2Cversion');
  expect(fetcher.mock.calls[1][0]).toContain('fields=id%2Cname%2CmodifiedTime%2Cversion');
  expect(fetcher.mock.calls[1][1].headers['If-Match']).toBe('etag-1');
});

it.each([
  [401, 'UNAUTHORIZED'],
  [412, 'CONFLICT'],
  [429, 'QUOTA'],
])('maps HTTP %s without leaking response content', async (status, code) => {
  const client = createDriveAppDataClient(
    async () => 'secret-token',
    jest.fn().mockResolvedValue(response('sensitive provider response', status)),
  );

  await expect(client.list()).rejects.toEqual({ code, message: 'Google Drive unavailable' });
  expect(driveErrorCode({ code })).toBe(code);
});
