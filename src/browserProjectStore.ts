import { archiveSchema, type LocalProject, type ProjectArchive, type ProjectRecord, type Snapshot } from '../shared/project';

const DB_NAME = 'briefready-projects';
const STORE_NAME = 'projects';

type StoredEntry = {
  record: ProjectRecord;
  archive: ProjectArchive;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Browser IndexedDB storage is unavailable.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'record.id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Unable to open browser project storage.'));
  });
}

async function withStore<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    const store = tx.objectStore(STORE_NAME);
    const req = fn(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Browser project operation failed.'));
    tx.oncomplete = () => db.close();
  });
}

function buildMessages(snapshot: Snapshot, existing: ProjectRecord['messages'] = []): ProjectRecord['messages'] {
  const now = new Date().toISOString();
  const next: ProjectRecord['messages'] = [
    existing[0] ?? { id: 1, order: 1, text: snapshot.input.request, at: now },
    ...snapshot.input.clarifications.map((item, idx) => existing[idx + 1] ?? {
      id: idx + 2,
      order: idx + 2,
      text: item.answer,
      label: item.question,
      at: now
    })
  ];
  return next;
}

export const browserProjectStore = {
  async list(): Promise<LocalProject[]> {
    const entries = await withStore<StoredEntry[]>('readonly', s => s.getAll());
    return entries
      .map(({ record }) => ({ id: record.id, title: record.title, updated: record.updated, revision: record.revision }))
      .sort((a, b) => b.updated.localeCompare(a.updated));
  },

  async record(id: string): Promise<ProjectRecord> {
    const entry = await withStore<StoredEntry | undefined>('readonly', s => s.get(id));
    if (!entry) throw new Error('Saved browser project was not found.');
    return entry.record;
  },

  async save(title: string, snapshot: Snapshot, id?: string, expected?: number): Promise<ProjectRecord> {
    const now = new Date().toISOString();
    if (!id) {
      const newId = crypto.randomUUID();
      const record: ProjectRecord = {
        id: newId,
        title,
        updated: now,
        revision: 1,
        snapshot,
        history: [{ revision: 1, kind: 'Saved', at: now }],
        baselines: [],
        messages: buildMessages(snapshot)
      };
      const archive: ProjectArchive = {
        format: 'BriefReady Project',
        version: 1,
        title,
        revisions: [{ kind: 'Saved', at: now, snapshot }],
        baselines: []
      };
      await withStore('readwrite', s => s.put({ record, archive }));
      return record;
    }
    const existing = await withStore<StoredEntry | undefined>('readonly', s => s.get(id));
    if (!existing) throw new Error('Saved browser project was not found.');
    if (expected && existing.record.revision !== expected) {
      throw new Error('This project was updated elsewhere. Reopen it before saving.');
    }
    if (existing.record.messages[0]?.text !== snapshot.input.request) {
      throw new Error('Original client messages are immutable and cannot be replaced.');
    }
    const revision = existing.record.revision + 1;
    const record: ProjectRecord = {
      ...existing.record,
      title,
      updated: now,
      revision,
      snapshot,
      history: [...existing.record.history, { revision, kind: 'Saved', at: now }],
      messages: buildMessages(snapshot, existing.record.messages)
    };
    const archive: ProjectArchive = {
      ...existing.archive,
      title,
      revisions: [...existing.archive.revisions, { kind: 'Saved', at: now, snapshot }]
    };
    await withStore('readwrite', s => s.put({ record, archive }));
    return record;
  },

  async archive(id: string): Promise<ProjectArchive> {
    const entry = await withStore<StoredEntry | undefined>('readonly', s => s.get(id));
    if (!entry) throw new Error('Saved browser project was not found.');
    return entry.archive;
  },

  async baseline(id: string, name: string, snapshot: Snapshot, expected: number): Promise<ProjectRecord> {
    if (!snapshot.analysis.readinessApproval) {
      throw new Error('Baseline creation requires an explicit workspace approval.');
    }
    const existing = await withStore<StoredEntry | undefined>('readonly', s => s.get(id));
    if (!existing) throw new Error('Saved browser project was not found.');
    if (existing.record.revision !== expected) {
      throw new Error('This project was updated elsewhere. Reopen it before creating a baseline.');
    }
    const now = new Date().toISOString();
    const record: ProjectRecord = {
      ...existing.record,
      baselines: [...existing.record.baselines, { id: existing.record.baselines.length + 1, name, at: now }]
    };
    const archive: ProjectArchive = {
      ...existing.archive,
      baselines: [...existing.archive.baselines, { name, at: now, snapshot }]
    };
    await withStore('readwrite', s => s.put({ record, archive }));
    return record;
  },

  async restore(id: string, revisionNumber: number): Promise<ProjectRecord> {
    const existing = await withStore<StoredEntry | undefined>('readonly', s => s.get(id));
    if (!existing) throw new Error('Saved browser project was not found.');
    const target = existing.archive.revisions[revisionNumber - 1];
    if (!target) throw new Error('Requested revision was not found.');
    const now = new Date().toISOString();
    const revision = existing.record.revision + 1;
    const record: ProjectRecord = {
      ...existing.record,
      updated: now,
      revision,
      snapshot: target.snapshot,
      history: [...existing.record.history, { revision, kind: 'Restored', at: now }]
    };
    const archive: ProjectArchive = {
      ...existing.archive,
      revisions: [...existing.archive.revisions, { kind: 'Restored', at: now, snapshot: target.snapshot }]
    };
    await withStore('readwrite', s => s.put({ record, archive }));
    return record;
  },

  async importArchive(raw: unknown): Promise<ProjectRecord> {
    const parsed = archiveSchema.parse(raw);
    const id = crypto.randomUUID();
    const latest = parsed.revisions[parsed.revisions.length - 1];
    const now = new Date().toISOString();
    const record: ProjectRecord = {
      id,
      title: parsed.title,
      updated: now,
      revision: parsed.revisions.length,
      snapshot: latest.snapshot,
      history: parsed.revisions.map((item, idx) => ({ revision: idx + 1, kind: item.kind, at: item.at })),
      baselines: parsed.baselines.map((item, idx) => ({ id: idx + 1, name: item.name, at: item.at })),
      messages: buildMessages(latest.snapshot)
    };
    await withStore('readwrite', s => s.put({ record, archive: parsed }));
    return record;
  },

  async remove(id: string): Promise<void> {
    await withStore('readwrite', s => s.delete(id));
  }
};
