/**
 * SchoolSoul OS — Release Candidate Version & Freeze Manifest
 * Master Single Source of Truth for Application, Schema, and Release Candidate status.
 */

export interface SchoolSoulVersionManifest {
  version: string;
  schemaVersion: string;
  buildIdentifier: string;
  releaseDate: string;
  releaseChannel: 'production-candidate-freeze' | 'production-stable' | 'controlled-pilot-rc';
  freezeStatus: 'LOCKED' | 'UNLOCKED' | 'RC_HARDENING';
  environment: string;
  supportedCurricula: string[];
  dualStorageEngine: string;
  resilienceEngineLevel: number;
  postgresTables?: number;
  postgresForceRlsTables?: number;
  cutoverPermitted?: boolean;
  liveSettlementEnabled?: boolean;
}

export const SCHOOLSOUL_V29_MANIFEST: SchoolSoulVersionManifest = {
  version: '29.0.0-RC1',
  schemaVersion: '2026.29.0',
  buildIdentifier: 'SS-V29-RC1-20261223',
  releaseDate: '2026-12-23',
  releaseChannel: 'controlled-pilot-rc',
  freezeStatus: 'RC_HARDENING',
  environment: process.env.NODE_ENV || 'development',
  supportedCurricula: [
    'Uganda (UNEB / NCDC CBC)',
    'Kenya (CBC / KNEC)',
    'Tanzania (NECTA)',
    'Rwanda (REB / CBC)',
    'Ghana (GES / NaCCA)',
    'Nigeria (NERDC / WAEC)',
    'South Africa (CAPS / IEB)',
    'International (Cambridge / IB)',
  ],
  dualStorageEngine: 'JSON_OPERATIONAL_STORAGE (Active) + PostgreSQL 81-Table Schema (Cutover Gated)',
  resilienceEngineLevel: 4,
  postgresTables: 81,
  postgresForceRlsTables: 76,
  cutoverPermitted: false,
  liveSettlementEnabled: false,
};

// Backward-compatible exports for existing modules
export const SCHOOLSOUL_V28_MANIFEST: SchoolSoulVersionManifest = SCHOOLSOUL_V29_MANIFEST;
export const SCHOOLSOUL_V6_MANIFEST: SchoolSoulVersionManifest = SCHOOLSOUL_V29_MANIFEST;

