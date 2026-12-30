import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';

import { applySecurityHeaders, authenticateJWT } from './server/middleware/authMiddleware';
import { validateEnvironment, logSystemStartupBanner } from './server/config/environmentValidator';
import { enforceProductionSecretsOrThrow } from './server/config/productionSecrets';
import { initServerDatabase } from './server/db/store';
import { closePostgresPool } from './server/db/postgresStore';
import { backgroundWorker } from './server/services/backgroundWorker';

import healthRoutes from './server/routes/health';
import schoolRoutes from './server/routes/school';
import authRoutes from './server/routes/auth';
import usersRoutes from './server/routes/users';
import rolesRoutes from './server/routes/roles';
import auditRoutes from './server/routes/audit';
import syncRoutes from './server/routes/sync';
import backupRoutes from './server/routes/backup';
import settingsRoutes from './server/routes/settings';
import admissionsRoutes from './server/routes/admissions';
import studentsRoutes from './server/routes/students';
import attendanceRoutes from './server/routes/attendance';
import aiIntelligenceRoutes from './server/routes/aiIntelligence';
import billingRoutes from './server/routes/billing';
import { communityRouter } from './server/routes/community';
import { liveLearningRouter } from './server/routes/liveLearning';
import { opportunityRouter } from './server/routes/opportunityEngine';
import { sponsorshipRouter } from './server/routes/sponsorshipBridge';
import { globalFrameworkRouter } from './server/routes/globalFramework';
import { marketRouter } from './server/routes/market';
import { docsRouter } from './server/routes/docs';
import { qrRouter } from './server/routes/qr';
import { feedbackRouter } from './server/routes/feedback';
import { academicsRouter } from './server/routes/academics';
import { financeRouter } from './server/routes/finance';
import { staffRouter } from './server/routes/staff';
import { regulationsRouter } from './server/routes/regulations';
import { reportsRouter } from './server/routes/reports';
import { workspaceRouter, searchRouter } from './server/routes/workspace';
import { sectorRouter, rulesEngineRouter } from './server/routes/sectorRules';
import { higherEdRouter } from './server/routes/higherEd';
import assetsRoutes from './server/routes/assets';
import procurementRoutes from './server/routes/procurement';
import facilitiesRoutes from './server/routes/facilities';
import serviceDeskRoutes from './server/routes/serviceDesk';
import intelligenceRoutes from './server/routes/intelligence';
import knowledgeDocsRoutes from './server/routes/knowledgeDocs';
import governanceRoutes from './server/routes/governance';
import partnershipsRoutes from './server/routes/partnerships';
import integrationsRoutes from './server/routes/integrations';
import curriculumLearningRoutes from './server/routes/curriculumLearning';
import assessmentsV16Routes from './server/routes/assessmentsV16';
import academicIntelligenceRoutes from './server/routes/academicIntelligence';
import credentialsGraduationRoutes from './server/routes/credentialsGraduation';
import alumniRoutes from './server/routes/alumni';
import onboardingV17Routes from './server/routes/onboardingV17';
import networkV18Routes from './server/routes/networkV18';
import groupsV18Routes from './server/routes/groupsV18';
import opportunitiesV18Routes from './server/routes/opportunitiesV18';
import mobilityV18Routes from './server/routes/mobilityV18';
import authorityBenchmarkV18Routes from './server/routes/authorityBenchmarkV18';
import countryPacksV19Routes from './server/routes/countryPacksV19';
import academicsMobilityV19Routes from './server/routes/academicsMobilityV19';
import identityFinanceAuthorityV19Routes from './server/routes/identityFinanceAuthorityV19';
import demoV20Routes from './server/routes/demoV20';
import setupV21Routes from './server/routes/setupV21';
import storageV22Routes from './server/routes/storageV22';
import v25OperationsRoutes from './server/routes/v25Operations';
import v26OperationsRoutes from './server/routes/v26Operations';
import v27OperationsRoutes from './server/routes/v27Operations';
import v28ReadinessRoutes from './server/routes/v28Readiness';
import v29ReadinessRoutes from './server/routes/v29Readiness';
import unifiedCoreV303Routes from './server/routes/unifiedCoreV303';
import v304ProductionRoutes from './server/routes/v304Production';
import v305OperationsRoutes from './server/routes/v305Operations';
import v306CutoverRoutes from './server/routes/v306Cutover';
import v306OperationsHubRoutes from './server/routes/v306OperationsHub';
import v320PilotReadinessRoutes from './server/routes/v320PilotReadiness';
import v330MigrationRoutes from './server/routes/v330Migration';
import realDataImportRoutes from './server/routes/realDataImport';
import v340PilotGateRoutes from './server/routes/v340PilotGate';
import v350OperationsRoutes from './server/routes/v350Operations';
import v360StagingRoutes from './server/routes/v360Staging';
import v370InfrastructureRoutes from './server/routes/v370Infrastructure';
import v400ReadinessRoutes from './server/routes/v400Readiness';
import { requirePgOrAllowDevJson } from './server/db/relational/v306Repositories';
import { setupLiveLearningWebSocket } from './server/services/liveLearningSocket';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  
  // Respect hosting-assigned PORT (Render/staging containers), defaulting to 3000 locally
  const PORT = Number(process.env.PORT || 3000);

  // Validate Production Environment Configuration & Refuse Production Startup on Missing/Weak Secrets
  const configReport = validateEnvironment();
  logSystemStartupBanner(configReport);
  enforceProductionSecretsOrThrow();

  // Initialize Database (PostgreSQL if DATABASE_URL configured, or local file store)
  await initServerDatabase();

  // Start background reconciliation worker
  if (process.env.DISABLE_WORKER !== 'true') {
    backgroundWorker.start(60000);
  }

  // Request correlation ID for structured observability & audit tracing
  app.use((req: Request, res: Response, next: NextFunction) => {
    const incoming = String(req.headers['x-correlation-id'] || req.headers['x-request-id'] || '').trim();
    const correlationId = incoming || `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    (req as any).correlationId = correlationId;
    res.setHeader('X-Correlation-Id', correlationId);
    next();
  });

  // Security headers & body parsers with size limits (preserve rawBody for HMAC webhook verification)
  app.use(applySecurityHeaders);
  app.use(
    express.json({
      limit: '50mb',
      verify: (req: any, _res, buf) => {
        if (buf && buf.length > 0) req.rawBody = buf.toString('utf8');
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));
  app.use(authenticateJWT);

  // Health and Readiness probes (Available at root /health & /ready and /api/health & /api/ready)
  app.use(healthRoutes);

  // Primary API Routes
  app.use('/api', healthRoutes);
  app.use('/api/school', schoolRoutes);
  app.use('/api/onboarding', onboardingV17Routes);
  app.use('/api/auth', authRoutes);
  app.use('/api/users', usersRoutes);
  app.use('/api/roles', rolesRoutes);
  app.use('/api/audit', auditRoutes);
  app.use('/api/sync', syncRoutes);
  app.use('/api/backup', backupRoutes);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/admissions', admissionsRoutes);
  app.use('/api/students', studentsRoutes);
  app.use('/api/attendance', attendanceRoutes);
  app.use('/api/ai', requirePgOrAllowDevJson('ai-intelligence'), aiIntelligenceRoutes);
  app.use('/api/billing', billingRoutes);
  // Alias for Payment Gateway & Pesapal webhooks
  app.use('/api/payments/pesapal', billingRoutes);
  app.use('/api/payments', billingRoutes);
  app.use('/api/community', communityRouter);
  app.use('/api/opportunity', requirePgOrAllowDevJson('opportunity-engine'), opportunityRouter);
  app.use('/api/sponsorship', sponsorshipRouter);
  app.use('/api/framework', globalFrameworkRouter);
  app.use('/api/market', marketRouter);
  app.use('/api/marketplace', marketRouter);
  app.use('/api/docs', docsRouter);
  app.use('/api/qr', qrRouter);
  app.use('/api/feedback', feedbackRouter);
  app.use('/api/academics', requirePgOrAllowDevJson('academics'), academicsRouter);
  app.use('/api/finance', financeRouter);
  app.use('/api/staff', staffRouter);
  app.use('/api/regulations', regulationsRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api/workspace', requirePgOrAllowDevJson('workspace'), workspaceRouter);
  app.use('/api/search', requirePgOrAllowDevJson('search'), searchRouter);
  app.use('/api/sector', sectorRouter);
  app.use('/api/rules-engine', rulesEngineRouter);
  app.use('/api/higher-ed', higherEdRouter);
  app.use('/api/assets', assetsRoutes);
  app.use('/api/procurement', procurementRoutes);
  app.use('/api/facilities', facilitiesRoutes);
  app.use('/api/service-desk', serviceDeskRoutes);
  app.use('/api/intelligence', requirePgOrAllowDevJson('intelligence'), intelligenceRoutes);
  app.use('/api/knowledge-docs', knowledgeDocsRoutes);
  app.use('/api/governance', governanceRoutes);
  app.use('/api/partnerships', partnershipsRoutes);
  app.use('/api/integrations', requirePgOrAllowDevJson('integrations'), integrationsRoutes);
  app.use('/api/curriculum', requirePgOrAllowDevJson('curriculum'), curriculumLearningRoutes);
  app.use('/api/assessments-v16', assessmentsV16Routes);
  app.use('/api/academic-intelligence', requirePgOrAllowDevJson('academic-intelligence'), academicIntelligenceRoutes);
  app.use('/api/credentials', credentialsGraduationRoutes);
  app.use('/api/alumni', alumniRoutes);
  app.use('/api/network', requirePgOrAllowDevJson('network'), networkV18Routes);
  app.use('/api/groups', requirePgOrAllowDevJson('groups'), groupsV18Routes);
  app.use('/api/opportunities-v18', requirePgOrAllowDevJson('opportunities-v18'), opportunitiesV18Routes);
  app.use('/api/mobility', requirePgOrAllowDevJson('mobility'), mobilityV18Routes);
  app.use('/api/v19', requirePgOrAllowDevJson('country-packs-v19'), countryPacksV19Routes);
  app.use('/api/v19', requirePgOrAllowDevJson('academics-mobility-v19'), academicsMobilityV19Routes);
  app.use('/api/v19', requirePgOrAllowDevJson('identity-finance-authority-v19'), identityFinanceAuthorityV19Routes);
  app.use('/api/demo', demoV20Routes);
  app.use('/api/v21', requirePgOrAllowDevJson('setup-v21'), setupV21Routes);
  app.use('/api/v22/storage', storageV22Routes);
  app.use('/api/v25', v25OperationsRoutes);
  app.use('/api/v26', v26OperationsRoutes);
  app.use('/api/v27', v27OperationsRoutes);
  app.use('/api/v28', requirePgOrAllowDevJson('v28-readiness'), v28ReadinessRoutes);
  app.use('/api/v29', requirePgOrAllowDevJson('v29-readiness'), v29ReadinessRoutes);
  app.use('/api/core', requirePgOrAllowDevJson('unified-core-v303'), unifiedCoreV303Routes);
  app.use('/api/v304', requirePgOrAllowDevJson('v304-production'), v304ProductionRoutes);
  app.use('/api/v305', requirePgOrAllowDevJson('v305-operations'), v305OperationsRoutes);
  app.use('/api/v306/ops', v306OperationsHubRoutes);
  app.use('/api/v306', v306CutoverRoutes);
  app.use('/api/v320', v320PilotReadinessRoutes);
  app.use('/api/v330', v330MigrationRoutes);
  app.use('/api/v340', v340PilotGateRoutes);
  app.use('/api/v350', v350OperationsRoutes);
  app.use('/api/v360', v360StagingRoutes);
  app.use('/api/v370', v370InfrastructureRoutes);
  app.use('/api/v400', v400ReadinessRoutes);
  app.use('/api/v43/import', requirePgOrAllowDevJson('real-data-import'), realDataImportRoutes);
  app.use('/api', authorityBenchmarkV18Routes);
  app.use('/api', liveLearningRouter);

  // Serve PWA manifest and static assets
  app.use(express.static(path.join(process.cwd(), 'public')));

  // Development vs Production setup for Vite Single Page Application
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      plugins: [
        {
          name: 'schoolsoul-disable-hmr-ws',
          transform(code, id) {
            if (id.replace(/\\/g, '/').endsWith('vite/dist/client/client.mjs')) {
              return code.replace(
                /const transport = normalizeModuleRunnerTransport\([\s\S]*?\}\)\(\)\s*\);/,
                `const transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, send() {} });`
              );
            }
          },
        },
      ],
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Production Safe Error Handler (Never expose raw stack traces or internal secrets to client)
  app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    const correlationId = (req as any).correlationId || 'unknown';
    console.error(JSON.stringify({ level: 'error', correlationId, method: req.method, path: req.path, code: err.code || 'SERVER_ERROR', message: err.message }));
    if (res.headersSent) {
      return next(err);
    }
    const isProd = process.env.NODE_ENV === 'production';
    res.status(err.status || 500).json({
      error: isProd ? 'An internal server error occurred. Please contact School Administrator.' : err.message,
      code: err.code || 'SERVER_ERROR',
      correlationId,
      timestamp: new Date().toISOString(),
    });
  });

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 SchoolSoul Production Server online & listening at http://0.0.0.0:${PORT}`);
  });

  // Attach Real-Time Live Learning & Virtual Classroom WebSocket Engine
  setupLiveLearningWebSocket(server);

  // Graceful shutdown handling for Render/container deployments (drain HTTP before closing PG pool)
  let shuttingDown = false;
  const handleShutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}. Gracefully terminating SchoolSoul server...`);
    const forceTimer = setTimeout(() => {
      console.error('Forced shutdown after 10s drain timeout.');
      process.exit(1);
    }, 10_000);
    if (typeof (forceTimer as any).unref === 'function') (forceTimer as any).unref();

    backgroundWorker.stop();
    await new Promise<void>((resolve) => {
      server.close(() => {
        console.log('HTTP server closed cleanly.');
        resolve();
      });
    });
    await closePostgresPool();
    clearTimeout(forceTimer);
    process.exit(0);
  };

  process.on('SIGTERM', () => handleShutdown('SIGTERM'));
  process.on('SIGINT', () => handleShutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start SchoolSoul server:', err);
  process.exit(1);
});
