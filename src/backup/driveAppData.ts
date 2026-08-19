const FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';
const UPLOAD_FIELDS = 'id,name,modifiedTime,version';

export type DriveErrorCode =
  | 'OFFLINE'
  | 'UNAUTHORIZED'
  | 'QUOTA'
  | 'CONFLICT'
  | 'INVALID_RESPONSE'
  | 'FAILED';

export interface DriveError { code: DriveErrorCode; message: string }
export interface DriveFile { id: string; name: string; modifiedTime: string; version: string }
export interface UploadedDriveFile extends DriveFile { revision: string | null }

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

export interface DriveAppDataClient {
  list(name?: string): Promise<DriveFile[]>;
  download(fileId: string): Promise<{ content: string; revision: string | null }>;
  create(name: string, content: string, appProperties: Record<string, string>): Promise<UploadedDriveFile>;
  update(fileId: string, content: string, expectedRevision: string | null, appProperties: Record<string, string>): Promise<UploadedDriveFile>;
  remove(fileId: string): Promise<void>;
}

function driveError(code: DriveErrorCode): DriveError {
  return { code, message: 'Google Drive unavailable' };
}

export function driveErrorCode(error: unknown): DriveErrorCode {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = String(error.code);
    if (['OFFLINE', 'UNAUTHORIZED', 'QUOTA', 'CONFLICT', 'INVALID_RESPONSE', 'FAILED'].includes(code)) {
      return code as DriveErrorCode;
    }
  }
  return 'FAILED';
}

function file(value: unknown): DriveFile {
  if (!value || typeof value !== 'object') throw driveError('INVALID_RESPONSE');
  const input = value as Record<string, unknown>;
  if (typeof input.id !== 'string' || typeof input.name !== 'string'
    || typeof input.modifiedTime !== 'string' || typeof input.version !== 'string') {
    throw driveError('INVALID_RESPONSE');
  }
  return { id: input.id, name: input.name, modifiedTime: input.modifiedTime, version: input.version };
}

function mapStatus(status: number): DriveErrorCode {
  if (status === 401) return 'UNAUTHORIZED';
  if (status === 412) return 'CONFLICT';
  if (status === 429 || status === 403) return 'QUOTA';
  return 'FAILED';
}

export function createDriveAppDataClient(
  getAccessToken: () => Promise<string>,
  fetcher: Fetcher = fetch,
): DriveAppDataClient {
  const request = async (url: string, init: RequestInit = {}) => {
    try {
      const token = await getAccessToken();
      const response = await fetcher(url, {
        ...init,
        headers: { Authorization: `Bearer ${token}`, ...(init.headers as Record<string, string> ?? {}) },
      });
      if (!response.ok) throw driveError(mapStatus(response.status));
      return response;
    } catch (error) {
      if (driveErrorCode(error) !== 'FAILED' || (error && typeof error === 'object' && 'code' in error)) {
        throw driveError(driveErrorCode(error));
      }
      if (error instanceof TypeError) throw driveError('OFFLINE');
      throw driveError('FAILED');
    }
  };

  const upload = async (
    url: string,
    method: 'POST' | 'PATCH',
    name: string | null,
    content: string,
    appProperties: Record<string, string>,
    revision: string | null,
  ): Promise<UploadedDriveFile> => {
    const boundary = 'partyplanner-boundary';
    const metadata = {
      ...(name ? { name, parents: ['appDataFolder'] } : {}),
      appProperties,
    };
    const body = [
      `--${boundary}`,
      'Content-Type: application/json; charset=UTF-8',
      '',
      JSON.stringify(metadata),
      `--${boundary}`,
      'Content-Type: application/json',
      '',
      content,
      `--${boundary}--`,
    ].join('\r\n');
    const result = await request(url, {
      method,
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
        ...(revision ? { 'If-Match': revision } : {}),
      },
      body,
    });
    const parsed = file(await result.json());
    return { ...parsed, revision: result.headers.get('etag') };
  };

  return {
    async list(name) {
      const params = new URLSearchParams({
        spaces: 'appDataFolder',
        fields: 'files(id,name,modifiedTime,version)',
      });
      if (name) params.set('q', `name = '${name.replaceAll("'", "\\'")}'`);
      const response = await request(`${FILES_URL}?${params}`);
      const value = await response.json() as { files?: unknown };
      if (value.files === undefined) return [];
      if (!Array.isArray(value.files)) throw driveError('INVALID_RESPONSE');
      return value.files.map(file);
    },
    async download(fileId) {
      const response = await request(`${FILES_URL}/${encodeURIComponent(fileId)}?alt=media`);
      return { content: await response.text(), revision: response.headers.get('etag') };
    },
    async create(name, content, appProperties) {
      const params = new URLSearchParams({ uploadType: 'multipart', fields: UPLOAD_FIELDS });
      return upload(`${UPLOAD_URL}?${params}`, 'POST', name, content, appProperties, null);
    },
    async update(fileId, content, expectedRevision, appProperties) {
      const params = new URLSearchParams({ uploadType: 'multipart', fields: UPLOAD_FIELDS });
      return upload(`${UPLOAD_URL}/${encodeURIComponent(fileId)}?${params}`, 'PATCH', null, content, appProperties, expectedRevision);
    },
    async remove(fileId) {
      await request(`${FILES_URL}/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
    },
  };
}
