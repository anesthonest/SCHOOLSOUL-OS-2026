import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

export const LIVE_DATA_DIR = path.resolve(process.cwd(), 'data');
export const LIVE_DB_FILE = path.join(LIVE_DATA_DIR, 'schoolsoul_db.json');
export const LIVE_OBJECTS_DIR = path.join(LIVE_DATA_DIR, 'uploads', 'objects');

export function computeFileSha256(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

export interface IsolatedTestEnv {
  tempDir: string;
  dataDir: string;
  dbFile: string;
  objectsDir: string;
  liveDbBaselineHash: string | null;
  cleanup: () => void;
  assertLiveDbUnchanged: () => { ok: boolean; baseline: string | null; current: string | null };
}

/**
 * Creates an isolated temporary SchoolSoul data & object storage environment under os.tmpdir().
 * Copies the live schoolsoul_db.json read-only as a seed when copyLiveDb is true (default),
 * sets SCHOOLSOUL_TEST_MODE=true, SCHOOLSOUL_DATA_DIR, and SCHOOLSOUL_OBJECTS_DIR so tests
 * can never contaminate live operational data or media directories.
 */
export function createIsolatedTestEnv(options?: {
  prefix?: string;
  copyLiveDb?: boolean;
  emptyDb?: boolean;
}): IsolatedTestEnv {
  const prefix = options?.prefix || 'schoolsoul-test-';
  const copyLiveDb = options?.emptyDb ? false : (options?.copyLiveDb ?? true);

  const liveDbBaselineHash = fs.existsSync(LIVE_DB_FILE)
    ? computeFileSha256(LIVE_DB_FILE)
    : null;

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const dataDir = path.join(tempDir, 'data');
  const objectsDir = path.join(tempDir, 'objects');
  const dbFile = path.join(dataDir, 'schoolsoul_db.json');

  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(objectsDir, { recursive: true });

  if (copyLiveDb && fs.existsSync(LIVE_DB_FILE)) {
    fs.copyFileSync(LIVE_DB_FILE, dbFile);
  }

  const prevEnv = {
    SCHOOLSOUL_TEST_MODE: process.env.SCHOOLSOUL_TEST_MODE,
    SCHOOLSOUL_DATA_DIR: process.env.SCHOOLSOUL_DATA_DIR,
    SCHOOLSOUL_OBJECTS_DIR: process.env.SCHOOLSOUL_OBJECTS_DIR,
  };

  process.env.SCHOOLSOUL_TEST_MODE = 'true';
  process.env.SCHOOLSOUL_DATA_DIR = dataDir;
  process.env.SCHOOLSOUL_OBJECTS_DIR = objectsDir;

  const cleanup = () => {
    const resolvedTmp = path.resolve(os.tmpdir());
    const resolvedTarget = path.resolve(tempDir);
    if (resolvedTarget.startsWith(resolvedTmp + path.sep) && fs.existsSync(resolvedTarget)) {
      fs.rmSync(resolvedTarget, { recursive: true, force: true });
    }
    if (prevEnv.SCHOOLSOUL_TEST_MODE === undefined) delete process.env.SCHOOLSOUL_TEST_MODE;
    else process.env.SCHOOLSOUL_TEST_MODE = prevEnv.SCHOOLSOUL_TEST_MODE;
    if (prevEnv.SCHOOLSOUL_DATA_DIR === undefined) delete process.env.SCHOOLSOUL_DATA_DIR;
    else process.env.SCHOOLSOUL_DATA_DIR = prevEnv.SCHOOLSOUL_DATA_DIR;
    if (prevEnv.SCHOOLSOUL_OBJECTS_DIR === undefined) delete process.env.SCHOOLSOUL_OBJECTS_DIR;
    else process.env.SCHOOLSOUL_OBJECTS_DIR = prevEnv.SCHOOLSOUL_OBJECTS_DIR;
  };

  const assertLiveDbUnchanged = () => {
    const current = fs.existsSync(LIVE_DB_FILE) ? computeFileSha256(LIVE_DB_FILE) : null;
    const ok = current === liveDbBaselineHash;
    if (!ok) {
      throw new Error(
        `[LIVE_DATA_CONTAMINATION] Live schoolsoul_db.json SHA-256 changed! baseline=${liveDbBaselineHash} current=${current}`
      );
    }
    return { ok, baseline: liveDbBaselineHash, current };
  };

  return {
    tempDir,
    dataDir,
    dbFile,
    objectsDir,
    liveDbBaselineHash,
    cleanup,
    assertLiveDbUnchanged,
  };
}
