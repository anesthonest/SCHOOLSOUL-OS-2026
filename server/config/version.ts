/**
 * SchoolSoul OS — Release Candidate Version & Freeze Manifest
 * Master Single Source of Truth for Application, Schema, and Release Candidate status.
 */

import {
  V306_RELATIONAL_VERSION,
  V306_EXPECTED_TABLES,
  V306_EXPECTED_FORCE_RLS,
  AUTHORITATIVE_MIGRATION_REGISTRY,
} from '../db/relational/v306MigrationRegistry';

export interface SchoolSoulVersionManifest {
  version: string;
  schemaVersion: string;
  relationalSchemaVersion: string;
  buildIdentifier: string;
  releaseDate: string;
  releaseChannel: 'production-candidate-freeze' | 'production-stable' | 'controlled-pilot-rc';
  freezeStatus: 'LOCKED' | 'UNLOCKED' | 'RC_HARDENING';
  environment: string;
  supportedCurricula: string[];
  dualStorageEngine: string;
  resilienceEngineLevel: number;
  migrationCount: number;
  postgresTables: number;
  postgresForceRlsTables: number;
  cutoverPermitted: boolean;
  liveSettlementEnabled: boolean;
  deploymentNote: string;
}

export const SCHOOLSOUL_RELEASE_MANIFEST: SchoolSoulVersionManifest = {
  version: '41.1.0-STABILISATION',
  schemaVersion: '2026.9.0',
  relationalSchemaVersion: V306_RELATIONAL_VERSION,
  buildIdentifier: 'SS-V41.1-STAB-20261227',
  releaseDate: '2026-12-27',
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
  dualStorageEngine: `JSON_OPERATIONAL_STORAGE (Active when DATABASE_URL unset) + PostgreSQL ${V306_EXPECTED_TABLES}-Table / ${V306_EXPECTED_FORCE_RLS}-FORCE-RLS Schema (Cutover Gated)`,
  resilienceEngineLevel: 4,
  migrationCount: AUTHORITATIVE_MIGRATION_REGISTRY.length,
  postgresTables: V306_EXPECTED_TABLES,
  postgresForceRlsTables: V306_EXPECTED_FORCE_RLS,
  cutoverPermitted: false,
  liveSettlementEnabled: false,
  deploymentNote: 'Authoritative source release metadata; does not assert external deployment or PostgreSQL activation.',
};

// Backward-compatible exports for existing modules
export const SCHOOLSOUL_V29_MANIFEST: SchoolSoulVersionManifest = SCHOOLSOUL_RELEASE_MANIFEST;
export const SCHOOLSOUL_V28_MANIFEST: SchoolSoulVersionManifest = SCHOOLSOUL_RELEASE_MANIFEST;
export const SCHOOLSOUL_V6_MANIFEST: SchoolSoulVersionManifest = SCHOOLSOUL_RELEASE_MANIFEST;

