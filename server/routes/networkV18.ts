import { Router } from 'express';
import { attachV310PgDomainEndpoints } from '../db/relational/v310RouteMigrationHelper';
import crypto from 'crypto';
import { readServerDB, writeServerDB } from '../db/store';
import {
  AuthenticatedRequest,
  getEffectiveRolesForRequest,
  normalizeServerRoleName,
  requireAuth,
  requirePermission,
  resolveAuthoritativeInstitution,
  resolveAuthoritativeSector,
  resolveTenantSchoolId,
} from '../middleware/authMiddleware';

const router = Router();

function appendNetworkAudit(db: any, action: string, actor: string, schoolId: string, details: string) {
  db.v18NetworkAuditLogs = db.v18NetworkAuditLogs || [];
  db.v18NetworkAuditLogs.unshift({
    id: `netaud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    action,
    actor,
    schoolId,
    details,
    timestamp: new Date().toISOString(),
  });
  if (db.v18NetworkAuditLogs.length > 2000) {
    db.v18NetworkAuditLogs = db.v18NetworkAuditLogs.slice(0, 2000);
  }
}

function sanitizePublicProfile(profile: any) {
  const fv = profile.fieldVisibility || {};
  const canShowContact = fv.contact === 'public';
  const canShowSummary = fv.summary !== 'private';
  const canShowProgrammes = fv.programmes === 'public';
  const canShowCoords =
    fv.coordinates === 'public' &&
    profile.discoverableOnPublicMap &&
    profile.verifiedCoordinates &&
    typeof profile.verifiedCoordinates.lat === 'number' &&
    typeof profile.verifiedCoordinates.lng === 'number';

  return {
    id: profile.id,
    schoolId: profile.schoolId,
    institutionName: profile.institutionName,
    operatingSector: profile.operatingSector,
    institutionSubType: profile.institutionSubType,
    countryCode: profile.countryCode,
    country: profile.country,
    region: profile.region || null,
    district: profile.district || null,
    verificationStatus: profile.verificationStatus,
    verifiedBadgeAuthority: profile.verificationStatus === 'VERIFIED' ? profile.verifiedBadgeAuthority || 'Registry Authority' : null,
    summary: canShowSummary ? profile.summary : 'Summary restricted by institution visibility policy.',
    programmesSummary: canShowProgrammes ? profile.programmesSummary || [] : [],
    publicContactEmail: canShowContact ? profile.publicContactEmail || null : null,
    publicWebsite: canShowContact ? profile.publicWebsite || null : null,
    verifiedCoordinates: canShowCoords ? profile.verifiedCoordinates : null,
    accreditationSummary: profile.accreditationSummary || null,
  };
}

// =========================================================================
// PUBLIC ROUTES (No Auth Required - Strictly Public & Non-PII Only)
// =========================================================================

// GET /api/network/public/directory — Public verified institutions & public opportunities map
router.get('/public/directory', (req, res) => {
  const db = readServerDB();
  const sectorFilter = String(req.query.sector || '').trim().toUpperCase();
  const countryFilter = String(req.query.countryCode || '').trim().toUpperCase();
  const search = String(req.query.q || '').trim().toLowerCase();

  const publicProfiles = (db.v18NetworkProfiles || [])
    .filter((p: any) => p.profileVisibility === 'public')
    .filter((p: any) => !sectorFilter || p.operatingSector === sectorFilter)
    .filter((p: any) => !countryFilter || String(p.countryCode || '').toUpperCase() === countryFilter)
    .filter(
      (p: any) =>
        !search ||
        String(p.institutionName || '').toLowerCase().includes(search) ||
        String(p.district || '').toLowerCase().includes(search) ||
        String(p.summary || '').toLowerCase().includes(search)
    )
    .map(sanitizePublicProfile);

  const mapPins = publicProfiles.filter((p: any) => p.verifiedCoordinates !== null);

  const publicOpportunities = (db.v18OpportunityPrograms || [])
    .filter((o: any) => o.visibilityScope === 'public' && o.status === 'OPEN')
    .filter((o: any) => !sectorFilter || (o.targetSectors || []).includes(sectorFilter))
    .map((o: any) => ({
      id: o.id,
      title: o.title,
      category: o.category,
      providerName: o.providerName,
      providerVerified: Boolean(o.providerVerified),
      targetSectors: o.targetSectors,
      deadlineDate: o.deadlineDate,
      slotsAvailable: o.slotsAvailable,
    }));

  res.json({
    success: true,
    institutions: publicProfiles,
    mapPins,
    publicOpportunities,
    mapDataPolicy: 'Coordinates displayed ONLY for institutions with verified coordinates and public map consent.',
  });
});

// =========================================================================
// AUTHENTICATED NETWORK ROUTES
// =========================================================================
router.use(requireAuth);

// GET /api/network/discovery — Search institutions & partners across network (respects private/network visibility, excludes private learner/finance PII)
router.get('/discovery', requirePermission('Education Network', 'View'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const sectorFilter = String(req.query.sector || '').trim().toUpperCase();
  const countryFilter = String(req.query.countryCode || '').trim().toUpperCase();
  const search = String(req.query.q || '').trim().toLowerCase();

  const ownProfile = (db.v18NetworkProfiles || []).find((p: any) => p.schoolId === schoolId) || null;

  const institutions = (db.v18NetworkProfiles || [])
    .filter((p: any) => p.schoolId === schoolId || p.profileVisibility === 'public' || p.profileVisibility === 'network')
    .filter((p: any) => !sectorFilter || p.operatingSector === sectorFilter)
    .filter((p: any) => !countryFilter || String(p.countryCode || '').toUpperCase() === countryFilter)
    .filter(
      (p: any) =>
        !search ||
        String(p.institutionName || '').toLowerCase().includes(search) ||
        String(p.summary || '').toLowerCase().includes(search) ||
        String(p.country || '').toLowerCase().includes(search)
    )
    .map((p: any) => {
      if (p.schoolId === schoolId) return p;
      const fv = p.fieldVisibility || {};
      return {
        id: p.id,
        schoolId: p.schoolId,
        institutionName: p.institutionName,
        operatingSector: p.operatingSector,
        institutionSubType: p.institutionSubType,
        countryCode: p.countryCode,
        country: p.country,
        region: p.region,
        district: p.district,
        summary: fv.summary === 'private' ? 'Private by institution policy' : p.summary,
        profileVisibility: p.profileVisibility,
        verificationStatus: p.verificationStatus,
        verifiedBadgeAuthority: p.verifiedBadgeAuthority,
        programmesSummary: fv.programmes === 'private' ? [] : p.programmesSummary || [],
        publicContactEmail: fv.contact === 'private' ? null : p.publicContactEmail || null,
        publicWebsite: fv.contact === 'private' ? null : p.publicWebsite || null,
        verifiedCoordinates: fv.coordinates === 'private' ? null : p.verifiedCoordinates || null,
        discoverableOnPublicMap: p.discoverableOnPublicMap,
      };
    });

  const partners = (db.v18PartnerProfiles || []).filter(
    (pt: any) =>
      !search ||
      String(pt.partnerName || '').toLowerCase().includes(search) ||
      String(pt.category || '').toLowerCase().includes(search)
  );

  const invitations = (db.v18PartnershipInvitations || []).filter(
    (inv: any) => inv.senderSchoolId === schoolId || inv.targetSchoolId === schoolId
  );

  const spaces = (db.v18CollaborationSpaces || []).filter(
    (sp: any) => sp.hostSchoolId === schoolId || (sp.participantSchoolIds || []).includes(schoolId)
  );

  const spaceIds = new Set(spaces.map((s: any) => s.id));
  const activities = (db.v18CollaborationActivities || []).filter((a: any) => spaceIds.has(a.spaceId));

  const messages = (db.v18NetworkMessages || []).filter((m: any) => m.senderSchoolId === schoolId).slice(0, 50);

  res.json({
    success: true,
    ownProfile,
    institutions,
    partners,
    invitations,
    collaborationSpaces: spaces,
    collaborationActivities: activities,
    messages,
    auditLogs: (db.v18NetworkAuditLogs || []).filter((l: any) => l.schoolId === schoolId).slice(0, 40),
  });
});

// PUT /api/network/profile — Manage own institution's Network & Field-Level Visibility Profile
router.put('/profile', requirePermission('Education Network', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const inst = resolveAuthoritativeInstitution(db, schoolId);
  const activeSector = resolveAuthoritativeSector(db, schoolId);

  const {
    summary,
    profileVisibility,
    fieldVisibility,
    publicContactEmail,
    publicWebsite,
    programmesSummary,
    accreditationSummary,
    discoverableOnPublicMap,
    verifiedCoordinates,
    verificationStatus, // Explicitly ignored if attempted self-claim!
  } = req.body || {};

  if (verificationStatus === 'VERIFIED') {
    return res.status(403).json({
      error: 'Verification status cannot be self-claimed. Official verification badges require Platform Authority review.',
      code: 'SELF_VERIFICATION_FORBIDDEN',
    });
  }

  db.v18NetworkProfiles = db.v18NetworkProfiles || [];
  let profile = db.v18NetworkProfiles.find((p: any) => p.schoolId === schoolId);
  const now = new Date().toISOString();

  if (!profile) {
    profile = {
      id: `netprof-${schoolId}`,
      schoolId,
      institutionName: inst?.schoolName || db.schoolProfile?.schoolName || 'Institution',
      operatingSector: activeSector,
      institutionSubType: inst?.institutionSubType || 'O_AND_A_LEVEL',
      countryCode: inst?.countryCode || 'UG',
      country: inst?.country || 'Uganda',
      region: inst?.region || '',
      district: inst?.district || '',
      summary: summary || 'Registered SchoolSoul OS Institution',
      profileVisibility: 'network',
      fieldVisibility: {
        contact: 'network',
        summary: 'public',
        programmes: 'public',
        enrollmentStats: 'private',
        coordinates: 'private',
      },
      verificationStatus: 'UNVERIFIED',
      verifiedCoordinates: null,
      discoverableOnPublicMap: false,
      programmesSummary: [],
      createdAt: now,
      updatedAt: now,
    };
    db.v18NetworkProfiles.push(profile);
  }

  if (summary !== undefined) profile.summary = String(summary).trim();
  if (['public', 'network', 'private'].includes(profileVisibility)) {
    profile.profileVisibility = profileVisibility;
  }
  if (fieldVisibility && typeof fieldVisibility === 'object') {
    for (const k of ['contact', 'summary', 'programmes', 'enrollmentStats', 'coordinates']) {
      if (['public', 'network', 'private'].includes(fieldVisibility[k])) {
        profile.fieldVisibility[k] = fieldVisibility[k];
      }
    }
  }
  if (publicContactEmail !== undefined) profile.publicContactEmail = String(publicContactEmail).trim();
  if (publicWebsite !== undefined) profile.publicWebsite = String(publicWebsite).trim();
  if (Array.isArray(programmesSummary)) profile.programmesSummary = programmesSummary.map((x) => String(x).trim()).filter(Boolean);
  if (accreditationSummary !== undefined) profile.accreditationSummary = String(accreditationSummary).trim();
  if (discoverableOnPublicMap !== undefined) profile.discoverableOnPublicMap = Boolean(discoverableOnPublicMap);
  if (verifiedCoordinates === null) {
    profile.verifiedCoordinates = null;
  } else if (
    verifiedCoordinates &&
    typeof verifiedCoordinates.lat === 'number' &&
    typeof verifiedCoordinates.lng === 'number' &&
    verifiedCoordinates.lat >= -90 &&
    verifiedCoordinates.lat <= 90 &&
    verifiedCoordinates.lng >= -180 &&
    verifiedCoordinates.lng <= 180
  ) {
    profile.verifiedCoordinates = {
      lat: verifiedCoordinates.lat,
      lng: verifiedCoordinates.lng,
      verifiedSource: String(verifiedCoordinates.verifiedSource || 'Institution Geo Verification'),
    };
  }
  profile.operatingSector = activeSector;
  profile.updatedAt = now;

  appendNetworkAudit(db, 'UPDATE_NETWORK_PROFILE', req.user?.fullName || req.user?.username || 'Admin', schoolId, `Updated visibility (${profile.profileVisibility}) and profile metadata`);
  writeServerDB(db);
  res.json({ success: true, profile });
});

// =========================================================================
// VERIFIED PARTNER REGISTRY (Authority Verification State Machine)
// =========================================================================

router.post('/partners', requirePermission('Education Network', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { partnerName, category, countryCode, country, region, website, contactEmail, summary, sectorsSupported } = req.body || {};

  if (!partnerName || !String(partnerName).trim()) {
    return res.status(400).json({ error: 'Partner name is required.' });
  }

  const now = new Date().toISOString();
  const partner = {
    id: `v18pt-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    schoolId,
    partnerName: String(partnerName).trim(),
    category: category || 'Employer',
    countryCode: countryCode || 'UG',
    country: country || 'Uganda',
    region: region || '',
    website: website || '',
    contactEmail: contactEmail || '',
    summary: String(summary || '').trim(),
    sectorsSupported: Array.isArray(sectorsSupported) && sectorsSupported.length > 0 ? sectorsSupported : ['SECONDARY', 'HIGHER_EDUCATION'],
    verificationStatus: 'PENDING', // Never auto-verified on creation!
    createdAt: now,
    updatedAt: now,
  };

  db.v18PartnerProfiles = db.v18PartnerProfiles || [];
  db.v18PartnerProfiles.unshift(partner);
  appendNetworkAudit(db, 'REGISTER_PARTNER_PROFILE', req.user?.fullName || req.user?.username || 'Officer', schoolId, `Registered partner ${partner.partnerName} (PENDING verification)`);
  writeServerDB(db);
  res.status(201).json({ success: true, partner });
});

// PATCH /api/network/partners/:partnerId/verify — Authority/Admin verification transition
router.patch('/partners/:partnerId/verify', requirePermission('Education Network', 'Approve'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const roles = getEffectiveRolesForRequest(req, db).map(normalizeServerRoleName);
  const isVerifier = roles.some((r) => ['administrator', 'super administrator', 'school owner', 'headteacher', 'vice chancellor', 'group owner', 'group administrator'].includes(r));
  if (!isVerifier) {
    return res.status(403).json({ error: 'Only authorized institutional executives or platform governance admins may verify or suspend partner badges.' });
  }

  const partner = (db.v18PartnerProfiles || []).find((p: any) => p.id === req.params.partnerId);
  if (!partner) return res.status(404).json({ error: 'Partner profile not found.' });

  const { decision, note } = req.body || {};
  if (!['VERIFIED', 'SUSPENDED', 'REVOKED'].includes(decision)) {
    return res.status(400).json({ error: 'Decision must be VERIFIED, SUSPENDED, or REVOKED.' });
  }

  const now = new Date().toISOString();
  partner.verificationStatus = decision;
  partner.verifiedByUserId = req.user?.id;
  partner.verifiedByName = req.user?.fullName || req.user?.username;
  partner.verifiedAt = now;
  partner.verificationNote = String(note || '').trim();
  partner.updatedAt = now;

  appendNetworkAudit(db, `PARTNER_${decision}`, partner.verifiedByName || 'Admin', schoolId, `Partner ${partner.partnerName} set to ${decision}`);
  writeServerDB(db);
  res.json({ success: true, partner });
});

// =========================================================================
// PARTNERSHIP INVITATIONS & AGREEMENTS LIFECYCLE
// =========================================================================

router.post('/invitations', requirePermission('Education Network', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const inst = resolveAuthoritativeInstitution(db, schoolId);
  const { targetSchoolId, targetPartnerId, targetName, partnershipType, objectives, agreementTerms, attachmentRef } = req.body || {};

  if (!targetName || !objectives) {
    return res.status(400).json({ error: 'Target institution/partner name and objectives are required.' });
  }

  const now = new Date().toISOString();
  const invitation = {
    id: `pinv-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    senderSchoolId: schoolId,
    senderName: inst?.schoolName || db.schoolProfile?.schoolName || 'Sending Institution',
    targetSchoolId: targetSchoolId || undefined,
    targetPartnerId: targetPartnerId || undefined,
    targetName: String(targetName).trim(),
    partnershipType: partnershipType || 'Academic & Resource Collaboration',
    objectives: String(objectives).trim(),
    agreementTerms: agreementTerms || '',
    attachmentRef: attachmentRef || '',
    status: 'PENDING_RESPONSE',
    activities: [],
    createdAt: now,
    updatedAt: now,
  };

  db.v18PartnershipInvitations = db.v18PartnershipInvitations || [];
  db.v18PartnershipInvitations.unshift(invitation);
  appendNetworkAudit(db, 'PARTNERSHIP_INVITATION_SENT', req.user?.fullName || 'Admin', schoolId, `Sent invitation to ${invitation.targetName}`);
  writeServerDB(db);
  res.status(201).json({ success: true, invitation });
});

router.post('/invitations/:id/respond', requirePermission('Education Network', 'Approve'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const invitation = (db.v18PartnershipInvitations || []).find((i: any) => i.id === req.params.id);
  if (!invitation) return res.status(404).json({ error: 'Partnership invitation not found.' });

  const { action, reason } = req.body || {};
  const now = new Date().toISOString();
  const actor = req.user?.fullName || req.user?.username || 'Officer';

  if (action === 'ACCEPT' || action === 'REJECT') {
    if (invitation.targetSchoolId && invitation.targetSchoolId !== schoolId && invitation.senderSchoolId !== schoolId) {
      return res.status(403).json({ error: 'Cross-tenant access denied for this invitation.' });
    }
    if (invitation.status !== 'PENDING_RESPONSE') {
      return res.status(400).json({ error: `Cannot ${action.toLowerCase()} invitation from status '${invitation.status}'.` });
    }
    invitation.status = action === 'ACCEPT' ? 'ACCEPTED' : 'REJECTED';
    invitation.respondedByName = actor;
    invitation.respondedAt = now;
  } else if (action === 'WITHDRAW') {
    if (invitation.senderSchoolId !== schoolId) {
      return res.status(403).json({ error: 'Only the sending institution can withdraw an invitation.' });
    }
    if (invitation.status !== 'PENDING_RESPONSE') {
      return res.status(400).json({ error: 'Only pending invitations can be withdrawn.' });
    }
    invitation.status = 'WITHDRAWN';
    invitation.endedReason = reason || 'Withdrawn by sender';
  } else if (action === 'END') {
    if (invitation.senderSchoolId !== schoolId && invitation.targetSchoolId !== schoolId) {
      return res.status(403).json({ error: 'Unauthorized to end this partnership.' });
    }
    invitation.status = 'ENDED';
    invitation.endedReason = reason || 'Partnership concluded cleanly';
  } else {
    return res.status(400).json({ error: 'Action must be ACCEPT, REJECT, WITHDRAW, or END.' });
  }

  invitation.updatedAt = now;
  appendNetworkAudit(db, `PARTNERSHIP_${invitation.status}`, actor, schoolId, `Partnership ${invitation.id} transitioned to ${invitation.status}`);
  writeServerDB(db);
  res.json({ success: true, invitation });
});

router.post('/invitations/:id/activities', requirePermission('Education Network', 'Edit'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const invitation = (db.v18PartnershipInvitations || []).find((i: any) => i.id === req.params.id);
  if (!invitation) return res.status(404).json({ error: 'Partnership not found.' });
  if (invitation.senderSchoolId !== schoolId && invitation.targetSchoolId !== schoolId) {
    return res.status(403).json({ error: 'Not authorized for this partnership.' });
  }
  const { title, date } = req.body || {};
  if (!title) return res.status(400).json({ error: 'Activity title is required.' });

  invitation.activities = invitation.activities || [];
  invitation.activities.unshift({
    id: `pact-${Date.now()}`,
    title: String(title).trim(),
    date: date || new Date().toISOString().slice(0, 10),
    status: 'Planned',
    loggedBy: req.user?.fullName || req.user?.username || 'Staff',
  });
  invitation.updatedAt = new Date().toISOString();
  writeServerDB(db);
  res.status(201).json({ success: true, invitation });
});

// =========================================================================
// INTER-SCHOOL COLLABORATION SPACES & MODERATION
// =========================================================================

router.post('/collaboration/spaces', requirePermission('Education Network', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const inst = resolveAuthoritativeInstitution(db, schoolId);
  const activeSector = resolveAuthoritativeSector(db, schoolId);
  const { title, collaborationType, allowedSectors, participantSchoolIds } = req.body || {};

  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: 'Collaboration space title is required.' });
  }

  const now = new Date().toISOString();
  const space = {
    id: `cspace-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    hostSchoolId: schoolId,
    hostSchoolName: inst?.schoolName || db.schoolProfile?.schoolName || 'Host Institution',
    title: String(title).trim(),
    collaborationType: collaborationType || 'Joint Project',
    allowedSectors: Array.isArray(allowedSectors) && allowedSectors.length > 0 ? allowedSectors : [activeSector],
    participantSchoolIds: Array.from(new Set([schoolId, ...(Array.isArray(participantSchoolIds) ? participantSchoolIds : [])])),
    moderationPolicy: 'SAFECORE_MODERATED',
    status: 'Active',
    createdByName: req.user?.fullName || req.user?.username || 'Staff',
    createdAt: now,
  };

  db.v18CollaborationSpaces = db.v18CollaborationSpaces || [];
  db.v18CollaborationSpaces.unshift(space);
  appendNetworkAudit(db, 'CREATE_COLLABORATION_SPACE', space.createdByName, schoolId, `Created moderated space '${space.title}'`);
  writeServerDB(db);
  res.status(201).json({ success: true, space });
});

router.post('/collaboration/spaces/:spaceId/activities', requirePermission('Education Network', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const inst = resolveAuthoritativeInstitution(db, schoolId);
  const space = (db.v18CollaborationSpaces || []).find((s: any) => s.id === req.params.spaceId);
  if (!space) return res.status(404).json({ error: 'Collaboration space not found.' });
  if (space.hostSchoolId !== schoolId && !(space.participantSchoolIds || []).includes(schoolId)) {
    return res.status(403).json({ error: 'Your institution is not a participant in this collaboration space.' });
  }

  const { title, content } = req.body || {};
  if (!title || !content) return res.status(400).json({ error: 'Activity title and content are required.' });

  const roleNorm = normalizeServerRoleName(req.user?.role || '');
  const autoApproved = ['administrator', 'school owner', 'headteacher', 'vice chancellor', 'academic administrator', 'teacher', 'lecturer'].includes(roleNorm);

  const activity = {
    id: `cact-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    spaceId: space.id,
    authorSchoolId: schoolId,
    authorSchoolName: inst?.schoolName || 'Institution',
    authorUserId: req.user?.id || 'user',
    authorName: req.user?.fullName || req.user?.username || 'Participant',
    title: String(title).trim(),
    content: String(content).trim(),
    moderationStatus: autoApproved ? 'APPROVED' : 'PENDING_MODERATION',
    moderatedByName: autoApproved ? 'Staff Auto-Verified' : undefined,
    createdAt: new Date().toISOString(),
  };

  db.v18CollaborationActivities = db.v18CollaborationActivities || [];
  db.v18CollaborationActivities.unshift(activity);
  writeServerDB(db);
  res.status(201).json({ success: true, activity });
});

router.patch('/collaboration/activities/:activityId/moderate', requirePermission('Education Network', 'Approve'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const activity = (db.v18CollaborationActivities || []).find((a: any) => a.id === req.params.activityId);
  if (!activity) return res.status(404).json({ error: 'Activity not found.' });

  const { decision, reason } = req.body || {};
  if (!['APPROVED', 'FLAGGED'].includes(decision)) {
    return res.status(400).json({ error: 'Moderation decision must be APPROVED or FLAGGED.' });
  }
  activity.moderationStatus = decision;
  activity.moderatedByName = req.user?.fullName || req.user?.username;
  activity.moderationReason = reason || '';
  appendNetworkAudit(db, `COLLAB_MODERATION_${decision}`, activity.moderatedByName || 'Moderator', schoolId, `Activity ${activity.id} marked ${decision}`);
  writeServerDB(db);
  res.json({ success: true, activity });
});

// =========================================================================
// NETWORK COMMUNICATIONS & HONEST CHANNEL STATUS
// =========================================================================

router.post('/messages/dispatch', requirePermission('Education Network', 'Create'), (req: AuthenticatedRequest, res) => {
  const db = readServerDB();
  const schoolId = resolveTenantSchoolId(req, db);
  const { recipientTarget, channel, subject, body } = req.body || {};
  if (!recipientTarget || !subject || !body) {
    return res.status(400).json({ error: 'Recipient target, subject, and body are required.' });
  }

  const chosenChannel = ['IN_APP_NETWORK', 'EMAIL', 'SMS', 'WHATSAPP'].includes(channel) ? channel : 'IN_APP_NETWORK';
  const smtpConfigured = Boolean(process.env.SMTP_HOST);
  const smsConfigured = Boolean(process.env.AFRICASTALKING_API_KEY || process.env.TWILIO_ACCOUNT_SID);

  let deliveryStatus: 'DELIVERED_IN_APP' | 'UNCONFIGURED_PROVIDER' = 'DELIVERED_IN_APP';
  let providerNote = 'Delivered synchronously via SchoolSoul Network Inbox.';

  if (chosenChannel === 'EMAIL' && !smtpConfigured) {
    deliveryStatus = 'UNCONFIGURED_PROVIDER';
    providerNote = 'External SMTP email provider is not configured in this environment. Message stored in audit queue without fabricated delivery.';
  } else if ((chosenChannel === 'SMS' || chosenChannel === 'WHATSAPP') && !smsConfigured) {
    deliveryStatus = 'UNCONFIGURED_PROVIDER';
    providerNote = `External ${chosenChannel} gateway credentials are not configured. Stored locally without fabricating external delivery.`;
  }

  const msg = {
    id: `nmsg-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    senderSchoolId: schoolId,
    recipientTarget: String(recipientTarget).trim(),
    channel: chosenChannel,
    subject: String(subject).trim(),
    body: String(body).trim(),
    deliveryStatus,
    providerNote,
    retryCount: 0,
    createdByName: req.user?.fullName || req.user?.username || 'Officer',
    createdAt: new Date().toISOString(),
  };

  db.v18NetworkMessages = db.v18NetworkMessages || [];
  db.v18NetworkMessages.unshift(msg);
  appendNetworkAudit(db, 'NETWORK_MESSAGE_DISPATCH', msg.createdByName, schoolId, `Channel ${chosenChannel} -> ${deliveryStatus}`);
  writeServerDB(db);
  res.status(201).json({ success: true, messageRecord: msg });
});

attachV310PgDomainEndpoints(router, {
  domain: 'network-v18',
  table: 'ss_v306_network_records',
  defaultRecordType: 'NETWORK_PARTNER',
});

export default router;
