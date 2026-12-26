import { auth } from './firebase';

export type RestWriteOp =
  | {
      type: 'set';
      collection: string;
      docId: string;
      data: Record<string, unknown>;
      merge?: boolean;
    }
  | {
      type: 'update';
      collection: string;
      docId: string;
      data: Record<string, unknown>;
    }
  | {
      type: 'delete';
      collection: string;
      docId: string;
    };

let restPreferred = false;

export function isRestPreferred(): boolean {
  return restPreferred;
}

export function markRestPreferred(): void {
  restPreferred = true;
}

async function authHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to access Firestore.');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 15000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Firestore request timed out.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

async function parseJsonOrThrow(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = { error: text };
    }
  }
  if (!res.ok) {
    const errMsg =
      typeof json.error === 'string'
        ? json.error
        : `Firestore request failed (HTTP ${res.status}).`;
    throw new Error(errMsg);
  }
  return json;
}

export async function restGetDoc<T>(
  collectionName: string,
  docId: string
): Promise<T | null> {
  const headers = await authHeaders();
  const res = await fetchWithTimeout(
    `/api/firestore/doc/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`,
    { method: 'GET', headers },
    10000
  );
  const json = await parseJsonOrThrow(res);
  if (!json.exists || !json.data) return null;
  return json.data as T;
}

export async function restListCollection<T>(
  collectionName: string,
  max = 500
): Promise<T[]> {
  const headers = await authHeaders();
  const res = await fetchWithTimeout(
    `/api/firestore/collection/${encodeURIComponent(collectionName)}?limit=${encodeURIComponent(String(max))}`,
    { method: 'GET', headers },
    15000
  );
  const json = await parseJsonOrThrow(res);
  return Array.isArray(json.docs) ? (json.docs as T[]) : [];
}

export async function restCommitWrites(
  writes: RestWriteOp[],
  onProgress?: (status: string) => void
): Promise<void> {
  if (writes.length === 0) return;
  const headers = await authHeaders();
  const CHUNK_SIZE = 380;
  const totalChunks = Math.ceil(writes.length / CHUNK_SIZE);

  for (let i = 0; i < writes.length; i += CHUNK_SIZE) {
    const chunk = writes.slice(i, i + CHUNK_SIZE);
    const chunkIdx = Math.floor(i / CHUNK_SIZE) + 1;
    if (totalChunks > 1) {
      onProgress?.(`Saving batch ${chunkIdx} of ${totalChunks} (${chunk.length} writes)...`);
    } else {
      onProgress?.(`Saving ${chunk.length} writes to Firestore...`);
    }
    const res = await fetchWithTimeout(
      '/api/firestore/commit',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ writes: chunk }),
      },
      25000
    );
    await parseJsonOrThrow(res);
  }
}
