import assert from 'assert';
import http from 'http';
import express from 'express';
import {
  computeFileSha256,
  createIsolatedTestEnv,
  LIVE_DB_FILE,
} from '../server/tests/helpers/isolatedTestEnv';

interface CheckResult {
  id: string;
  name: string;
  pass: boolean;
  detail: string;
}

const EXPECTED_BASELINE_SHA256 = process.env.EXPECTED_BASELINE_SHA256 || '0d44a3e3877461588f3fff920478a2252aba4215db80615c3ec1f22ca5af3c64';

async function startTempServer(app: express.Express): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function isRealPdf(buf: Buffer): boolean {
  return buf.length > 500 && buf.subarray(0, 5).toString('utf8') === '%PDF-';
}

async function run() {
  const results: CheckResult[] = [];
  const record = (id: string, name: string, pass: boolean, detail: string) => {
    results.push({ id, name, pass, detail });
    console.log(`${pass ? 'PASS' : 'FAIL'} [${id}] ${name} — ${detail}`);
  };

  const preHash = computeFileSha256(LIVE_DB_FILE);
  assert.strictEqual(preHash, EXPECTED_BASELINE_SHA256, `Unexpected pre-run live DB hash: ${preHash}`);

  const isolated = createIsolatedTestEnv({ prefix: 'schoolsoul-v43-suite-', copyLiveDb: true });
  let appServer: http.Server | null = null;

  try {
    const storeMod = await import('../server/db/store');
    const authMod = await import('../server/middleware/authMiddleware');
    const realImportMod = await import('../server/routes/realDataImport');
    const academicsMod = await import('../server/routes/academics');
    const higherEdMod = await import('../server/routes/higherEd');
    const financeMod = await import('../server/routes/finance');
    const v306Mod = await import('../server/routes/v306OperationsHub');
    const workspaceMod = await import('../server/routes/workspace');

    const SCHOOL_ID = 'school-v43-real-test';
    const PRIMARY_SCHOOL_ID = 'school-v43-primary-test';
    const HE_SCHOOL_ID = 'school-v43-he-test';

    // Seed isolated test institutions (NEVER touches live DB)
    storeMod.mutateServerDB((db: any) => {
      db.v17Institutions = Array.isArray(db.v17Institutions) ? db.v17Institutions : [];
      db.v17Institutions.push(
        {
          id: SCHOOL_ID,
          schoolId: SCHOOL_ID,
          schoolName: 'V43 Secondary Real-Data School',
          educationSector: 'SECONDARY',
          sectorLocked: true,
          environment: 'STAGING',
          isDemo: false,
        },
        {
          id: PRIMARY_SCHOOL_ID,
          schoolId: PRIMARY_SCHOOL_ID,
          schoolName: 'V43 Nursery & Primary School',
          educationSector: 'PRIMARY',
          sectorLocked: true,
          environment: 'STAGING',
          isDemo: false,
        },
        {
          id: HE_SCHOOL_ID,
          schoolId: HE_SCHOOL_ID,
          schoolName: 'V43 Institute of Technology',
          educationSector: 'HIGHER_EDUCATION',
          sectorLocked: true,
          environment: 'STAGING',
          isDemo: false,
        }
      );

      db.users = Array.isArray(db.users) ? db.users : [];
      db.users.push(
        {
          id: 'u-v43-admin',
          username: 'v43_admin',
          fullName: 'V43 School Administrator',
          role: 'Administrator',
          schoolId: SCHOOL_ID,
          status: 'Active',
        },
        {
          id: 'u-v43-prot-admin',
          username: 'v43_prot_admin',
          fullName: 'Protected Tenant Admin',
          role: 'Administrator',
          schoolId: 'school-acceptance-1796468424301',
          status: 'Active',
        },
        {
          id: 'u-v43-demo-admin',
          username: 'v43_demo_admin',
          fullName: 'Demo Tenant Admin',
          role: 'Administrator',
          schoolId: 'demo-tenant-v20',
          status: 'Active',
        },
        {
          id: 'u-v43-parent',
          username: 'v43_parent',
          fullName: 'Mary Parent',
          role: 'Parent',
          schoolId: SCHOOL_ID,
          status: 'Active',
          linkedChildrenIds: ['stu-v43-linked'],
        },
        {
          id: 'u-v43-pri-admin',
          username: 'v43_pri_admin',
          fullName: 'Primary Head',
          role: 'Administrator',
          schoolId: PRIMARY_SCHOOL_ID,
          status: 'Active',
        },
        {
          id: 'u-v43-he-admin',
          username: 'v43_he_admin',
          fullName: 'HE Registrar',
          role: 'Administrator',
          schoolId: HE_SCHOOL_ID,
          status: 'Active',
        },
        {
          id: 'u-v43-he-parent',
          username: 'v43_he_parent',
          fullName: 'Unlinked HE Parent',
          role: 'Parent',
          schoolId: HE_SCHOOL_ID,
          status: 'Active',
          linkedChildrenIds: [],
        }
      );

      // Seed Secondary students (linked + unlinked), report cards, fee accounts, market payment
      db.students = Array.isArray(db.students) ? db.students : [];
      db.students.push(
        {
          id: 'stu-v43-linked',
          schoolId: SCHOOL_ID,
          studentId: 'LIN-V43-001',
          admissionNumber: 'SEC-V43-001',
          firstName: 'Amina',
          lastName: 'Nakalema',
          fullName: 'Amina Nakalema',
          classGrade: 'Senior 2',
          stream: 'A',
          status: 'Active',
        },
        {
          id: 'stu-v43-other',
          schoolId: SCHOOL_ID,
          studentId: 'LIN-V43-002',
          admissionNumber: 'SEC-V43-002',
          firstName: 'Peter',
          lastName: 'Okello',
          fullName: 'Peter Okello',
          classGrade: 'Senior 2',
          stream: 'B',
          status: 'Active',
        },
        {
          id: 'stu-v43-pri-1',
          schoolId: PRIMARY_SCHOOL_ID,
          studentId: 'LIN-PRI-001',
          admissionNumber: 'PRI-V43-001',
          firstName: 'Grace',
          lastName: 'Namukasa',
          fullName: 'Grace Namukasa',
          classGrade: 'Primary 5',
          stream: 'East',
          status: 'Active',
        },
        {
          id: 'stu-v43-he-1',
          schoolId: HE_SCHOOL_ID,
          studentId: 'HE-2026-001',
          admissionNumber: 'REG-HE-001',
          firstName: 'David',
          lastName: 'Ssemwogerere',
          fullName: 'David Ssemwogerere',
          classGrade: 'Year 2',
          programmeName: 'BSc Computer Science',
          status: 'Active',
        }
      );

      db.reportCards = Array.isArray(db.reportCards) ? db.reportCards : [];
      db.reportCards.push(
        {
          id: 'rc-v43-sec-1',
          schoolId: SCHOOL_ID,
          studentId: 'stu-v43-linked',
          studentName: 'Amina Nakalema',
          admissionNumber: 'SEC-V43-001',
          classGrade: 'Senior 2',
          stream: 'A',
          term: 'Term I',
          academicYear: '2026',
          averageScore: 76,
          overallGrade: 'B',
          status: 'Approved',
          isFeeBlocked: false,
          subjectGrades: [
            { subjectName: 'Mathematics', caScore: 16, examScore: 60, totalScore: 76, grade: 'B' },
            { subjectName: 'Physics', caScore: 15, examScore: 61, totalScore: 76, grade: 'B' },
          ],
        },
        {
          id: 'rc-v43-sec-2',
          schoolId: SCHOOL_ID,
          studentId: 'stu-v43-other',
          studentName: 'Peter Okello',
          admissionNumber: 'SEC-V43-002',
          classGrade: 'Senior 2',
          stream: 'B',
          term: 'Term I',
          academicYear: '2026',
          averageScore: 68,
          overallGrade: 'C',
          status: 'Approved',
          isFeeBlocked: false,
          subjectGrades: [{ subjectName: 'Mathematics', caScore: 14, examScore: 54, totalScore: 68, grade: 'C' }],
        },
        {
          id: 'rc-v43-pri-1',
          schoolId: PRIMARY_SCHOOL_ID,
          studentId: 'stu-v43-pri-1',
          studentName: 'Grace Namukasa',
          admissionNumber: 'PRI-V43-001',
          classGrade: 'Primary 5',
          stream: 'East',
          term: 'Term I',
          academicYear: '2026',
          averageScore: 84,
          overallGrade: 'D1',
          status: 'Approved',
          isFeeBlocked: false,
          subjectGrades: [
            { subjectName: 'Literacy', caScore: 20, examScore: 64, totalScore: 84, grade: 'D1' },
            { subjectName: 'Numeracy', caScore: 19, examScore: 65, totalScore: 84, grade: 'D1' },
          ],
        }
      );

      db.studentFeeAccounts = Array.isArray(db.studentFeeAccounts) ? db.studentFeeAccounts : [];
      db.studentFeeAccounts.push(
        {
          id: 'fa-v43-owing',
          schoolId: SCHOOL_ID,
          studentId: 'stu-v43-linked',
          studentName: 'Amina Nakalema',
          admissionNumber: 'SEC-V43-001',
          classGrade: 'Senior 2',
          academicYear: '2026',
          term: 'Term I',
          totalBilledUGX: 800000,
          netBilledUGX: 800000,
          totalPaidUGX: 500000,
          outstandingBalanceUGX: 300000,
          status: 'Partial',
        },
        {
          id: 'fa-v43-cleared',
          schoolId: SCHOOL_ID,
          studentId: 'stu-v43-other',
          studentName: 'Peter Okello',
          admissionNumber: 'SEC-V43-002',
          classGrade: 'Senior 2',
          academicYear: '2026',
          term: 'Term I',
          totalBilledUGX: 800000,
          netBilledUGX: 800000,
          totalPaidUGX: 800000,
          outstandingBalanceUGX: 0,
          status: 'Paid',
        }
      );

      db.paymentRecords = Array.isArray(db.paymentRecords) ? db.paymentRecords : [];
      db.paymentRecords.push(
        {
          id: 'pay-v43-fee',
          schoolId: SCHOOL_ID,
          studentId: 'stu-v43-linked',
          amountUGX: 500000,
          amountPaidUGX: 500000,
          paymentMethod: 'Mobile Money',
          ledgerScope: 'SCHOOL_FEES',
          status: 'Completed',
          date: '2026-02-10',
        },
        {
          id: 'pay-v43-cleared',
          schoolId: SCHOOL_ID,
          studentId: 'stu-v43-other',
          amountUGX: 800000,
          amountPaidUGX: 800000,
          paymentMethod: 'Bank Transfer',
          ledgerScope: 'SCHOOL_FEES',
          status: 'Completed',
          date: '2026-02-10',
        },
        {
          id: 'pay-v43-market',
          schoolId: SCHOOL_ID,
          studentId: 'stu-v43-linked',
          amountPaidUGX: 99999,
          paymentMethod: 'Wallet',
          ledgerScope: 'SCHOOL_MARKET',
          status: 'Completed',
          date: '2026-02-11',
        },
        {
          id: 'pay-v43-saas',
          schoolId: SCHOOL_ID,
          studentId: 'stu-v43-linked',
          amountPaidUGX: 450000,
          paymentMethod: 'Card',
          ledgerScope: 'SAAS_SUBSCRIPTION',
          status: 'Completed',
          date: '2026-02-12',
        }
      );

      db.timetableSlots = Array.isArray(db.timetableSlots) ? db.timetableSlots : [];
      db.timetableSlots.push({
        id: 'tt-v43-1',
        schoolId: SCHOOL_ID,
        classGrade: 'Senior 2',
        dayOfWeek: 'Monday',
        startTime: '08:00',
        endTime: '09:00',
        subjectName: 'Mathematics',
        roomName: 'Lab 2',
      });

      db.courseRegistrations = Array.isArray(db.courseRegistrations) ? db.courseRegistrations : [];
      db.courseRegistrations.push(
        {
          id: 'cr-v43-1',
          schoolId: HE_SCHOOL_ID,
          studentId: 'stu-v43-he-1',
          courseCode: 'CSC201',
          courseName: 'Data Structures & Algorithms',
          semester: 'Semester 1',
          academicYear: '2026',
          creditUnits: 4,
          status: 'Completed',
          finalScore: 82,
          letterGrade: 'A',
          gradePoint: 5.0,
          passed: true,
        },
        {
          id: 'cr-v43-2',
          schoolId: HE_SCHOOL_ID,
          studentId: 'stu-v43-he-1',
          courseCode: 'CSC202',
          courseName: 'Operating Systems',
          semester: 'Semester 1',
          academicYear: '2026',
          creditUnits: 3,
          status: 'Completed',
          finalScore: 74,
          letterGrade: 'B',
          gradePoint: 4.0,
          passed: true,
        }
      );
    });

    const app = express();
    app.use(express.json({ limit: '10mb' }));
    app.use(authMod.authenticateJWT);
    app.use('/api/v43/import', realImportMod.default);
    app.use('/api/academics', academicsMod.academicsRouter);
    app.use('/api/higher-ed', higherEdMod.higherEdRouter);
    app.use('/api/finance', financeMod.financeRouter);
    app.use('/api/v306/ops', v306Mod.default);
    app.use('/api/workspace', workspaceMod.workspaceRouter);

    const started = await startTempServer(app);
    appServer = started.server;
    const base = started.baseUrl;

    const tokAdmin = authMod.generateJWT({ id: 'u-v43-admin', username: 'v43_admin', fullName: 'V43 School Administrator', role: 'Administrator', schoolId: SCHOOL_ID });
    const tokProtAdmin = authMod.generateJWT({ id: 'u-v43-prot-admin', username: 'v43_prot_admin', fullName: 'Protected Tenant Admin', role: 'Administrator', schoolId: 'school-acceptance-1796468424301' });
    const tokDemoAdmin = authMod.generateJWT({ id: 'u-v43-demo-admin', username: 'v43_demo_admin', fullName: 'Demo Tenant Admin', role: 'Administrator', schoolId: 'demo-tenant-v20' });
    const tokParent = authMod.generateJWT({ id: 'u-v43-parent', username: 'v43_parent', fullName: 'Mary Parent', role: 'Parent', schoolId: SCHOOL_ID });
    const tokPriAdmin = authMod.generateJWT({ id: 'u-v43-pri-admin', username: 'v43_pri_admin', fullName: 'Primary Head', role: 'Administrator', schoolId: PRIMARY_SCHOOL_ID });
    const tokHeAdmin = authMod.generateJWT({ id: 'u-v43-he-admin', username: 'v43_he_admin', fullName: 'HE Registrar', role: 'Administrator', schoolId: HE_SCHOOL_ID });
    const tokHeParent = authMod.generateJWT({ id: 'u-v43-he-parent', username: 'v43_he_parent', fullName: 'Unlinked HE Parent', role: 'Parent', schoolId: HE_SCHOOL_ID });

    const reqJson = async (urlPath: string, token: string, opts: RequestInit = {}) => {
      const res = await fetch(`${base}${urlPath}`, {
        ...opts,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          ...(opts.headers || {}),
        },
      });
      const json = await res.json().catch(() => ({}));
      return { status: res.status, json };
    };

    const reqPdf = async (urlPath: string, token: string, opts: RequestInit = {}) => {
      const res = await fetch(`${base}${urlPath}`, {
        ...opts,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(opts.headers || {}),
        },
      });
      const buf = Buffer.from(await res.arrayBuffer());
      return { status: res.status, contentType: res.headers.get('content-type') || '', buf };
    };

    // 1. Import Templates & CSV Download
    {
      const tRes = await reqJson('/api/v43/import/templates', tokAdmin);
      const csvRes = await fetch(`${base}/api/v43/import/templates/students/csv`, {
        headers: { Authorization: `Bearer ${tokAdmin}` },
      });
      const csvText = await csvRes.text();
      record(
        'V43-IMP-01',
        'All 10 real-data import templates and CSV download work',
        tRes.status === 200 && (tRes.json.categories || []).length === 10 && csvRes.status === 200 && csvText.includes('admissionNumber,firstName'),
        `categories=${(tRes.json.categories || []).length}, csvStatus=${csvRes.status}`
      );
    }

    // 2. Protected Institutions & Synthetic Data Guards
    {
      const sampleCsv = 'admissionNumber,firstName,lastName,classGrade\nIMP-PROT-1,Jane,Doe,Senior 1';
      const p1 = await reqJson('/api/v43/import/commit', tokProtAdmin, {
        method: 'POST',
        body: JSON.stringify({ category: 'students', csvText: sampleCsv, provenance: 'IMPORTED_INSTITUTIONAL_DATA' }),
      });
      const p2 = await reqJson('/api/v43/import/commit', tokDemoAdmin, {
        method: 'POST',
        body: JSON.stringify({ category: 'students', csvText: sampleCsv, provenance: 'IMPORTED_INSTITUTIONAL_DATA' }),
      });
      const syn = await reqJson('/api/v43/import/commit', tokAdmin, {
        method: 'POST',
        body: JSON.stringify({ category: 'students', csvText: sampleCsv, provenance: 'SYNTHETIC_DEMO_DATA' }),
      });
      record(
        'V43-IMP-02',
        'Protected tenants and synthetic data into real schools are hard-blocked (403)',
        p1.status === 403 && p2.status === 403 && syn.status === 403,
        `prot1=${p1.status}, prot2=${p2.status}, syntheticInReal=${syn.status}`
      );
    }

    // 3. Validation (invalid date, missing required, duplicate detection, reject commit when skipInvalidRows=false)
    {
      const badCsv = [
        'admissionNumber,firstName,lastName,dateOfBirth,classGrade',
        'ADM-DUP-1,Valid,Learner,2012-05-01,Senior 1',
        'ADM-DUP-1,Dup,Learner,not-a-date,Senior 1',
        'ADM-BAD-2,,MissingFirst,2012-05-01,Senior 1',
      ].join('\n');
      const vRes = await reqJson('/api/v43/import/validate', tokAdmin, {
        method: 'POST',
        body: JSON.stringify({ category: 'students', csvText: badCsv }),
      });
      const cReject = await reqJson('/api/v43/import/commit', tokAdmin, {
        method: 'POST',
        body: JSON.stringify({ category: 'students', csvText: badCsv, skipInvalidRows: false }),
      });
      record(
        'V43-IMP-03',
        'Validation catches missing fields, invalid dates, duplicates and blocks dirty commit (400)',
        vRes.status === 200 && vRes.json.errorRowsCount >= 1 && vRes.json.duplicateCount >= 1 && cReject.status === 400,
        `errors=${vRes.json.errorRowsCount}, dups=${vRes.json.duplicateCount}, dirtyCommit=${cReject.status}`
      );
    }

    // 4. Full 10-Category Real-Data Commit + Zero-Fabrication + Provenance + Reconciliation
    let studentBatchId = '';
    {
      const payloads: Array<{ category: string; csv: string }> = [
        { category: 'students', csv: 'admissionNumber,firstName,lastName,classGrade\nIMP-STU-1,Sarah,Kato,Senior 1' },
        { category: 'guardians', csv: 'fullName,phoneNumber,studentAdmissionNumber,relationship\nJohn Kato,+256771000111,IMP-STU-1,Father' },
        { category: 'staff', csv: 'staffNumber,fullName,role,department\nSTF-IMP-1,Dr. Paul Mugisha,Teacher,Sciences' },
        { category: 'classes', csv: 'classCode,className,level,streams\nS1-IMP,Senior 1,Secondary,"A, B"' },
        { category: 'subjects', csv: 'subjectCode,subjectName,department,classification,creditUnits\nCHE101,Chemistry,Sciences,Core,3' },
        { category: 'programmes', csv: 'programmeCode,programmeName,awardType,durationYears,requiredCredits\nBSC-IT,BSc Information Technology,Bachelor Degree,3,120' },
        { category: 'fee-structures', csv: 'academicYear,term,classGrade,tuitionFee,developmentFee,currency\n2026,Term I,Senior 1,600000,100000,UGX' },
        { category: 'fee-balances', csv: 'studentAdmissionNumber,academicYear,term,totalBilledUGX,openingPaidUGX,currency\nIMP-STU-1,2026,Term I,700000,200000,UGX' },
        { category: 'academic-results', csv: 'studentAdmissionNumber,subjectCode,classGrade,term,academicYear,assessmentType,rawScore,maxScore\nIMP-STU-1,CHE101,Senior 1,Term I,2026,End of Term Exam,80,100' },
        { category: 'attendance', csv: 'date,studentAdmissionNumber,classGrade,session,status\n2026-02-15,IMP-STU-1,Senior 1,Morning,Present' },
      ];

      const statuses: string[] = [];
      for (const p of payloads) {
        const res = await reqJson('/api/v43/import/commit', tokAdmin, {
          method: 'POST',
          body: JSON.stringify({ category: p.category, csvText: p.csv, provenance: 'IMPORTED_INSTITUTIONAL_DATA', fileName: `${p.category}.csv` }),
        });
        statuses.push(`${p.category}:${res.status}`);
        if (p.category === 'students') studentBatchId = res.json?.batch?.id || '';
      }

      const dbNow = storeMod.readServerDB() as any;
      const impStu = (dbNow.students || []).find((s: any) => s.admissionNumber === 'IMP-STU-1' && s.schoolId === SCHOOL_ID);
      const zeroFab = impStu && impStu.dataProvenance === 'IMPORTED_INSTITUTIONAL_DATA' && !impStu.nationalIdOrBirthCert && !impStu.religion;
      const historyRes = await reqJson('/api/v43/import/batches', tokAdmin);

      record(
        'V43-IMP-04',
        'All 10 import categories commit with provenance, zero fabrication & history tracking',
        statuses.every((s) => s.endsWith(':201')) && Boolean(zeroFab) && historyRes.json.count === 10,
        `${statuses.join(', ')}; zeroFab=${Boolean(zeroFab)}; history=${historyRes.json.count}`
      );
    }

    // 5. Rollback Safety: blocked (409) when Completed payment exists, allowed (200) otherwise
    {
      const rbClean = await reqJson(`/api/v43/import/batches/${studentBatchId}/rollback`, tokAdmin, { method: 'POST' });

      // Import another student, attach a Completed payment, verify rollback is blocked with 409
      const b2 = await reqJson('/api/v43/import/commit', tokAdmin, {
        method: 'POST',
        body: JSON.stringify({
          category: 'students',
          csvText: 'admissionNumber,firstName,lastName,classGrade\nIMP-PAID-1,Moses,Lumu,Senior 1',
          provenance: 'IMPORTED_INSTITUTIONAL_DATA',
        }),
      });
      const b2Id = b2.json?.batch?.id;
      const dbNow = storeMod.readServerDB() as any;
      const paidStu = (dbNow.students || []).find((s: any) => s.admissionNumber === 'IMP-PAID-1' && s.schoolId === SCHOOL_ID);
      storeMod.mutateServerDB((db: any) => {
        db.paymentRecords.push({
          id: 'pay-block-rollback',
          schoolId: SCHOOL_ID,
          studentId: paidStu.id,
          amountPaidUGX: 100000,
          status: 'Completed',
          ledgerScope: 'SCHOOL_FEES',
        });
      });
      const rbBlocked = await reqJson(`/api/v43/import/batches/${b2Id}/rollback`, tokAdmin, { method: 'POST' });
      record(
        'V43-IMP-05',
        'Safe rollback succeeds cleanly and blocks (409) when Completed payments depend on batch',
        rbClean.status === 200 && rbClean.json.removedCount >= 1 && rbBlocked.status === 409,
        `cleanRollback=${rbClean.status} (removed=${rbClean.json.removedCount}), paidStudentRollback=${rbBlocked.status}`
      );
    }

    // 6. Real Binary PDF Generation: Secondary Report Card & Bulk PDF + Parent Isolation
    {
      const secPdf = await reqPdf('/api/academics/report-cards/rc-v43-sec-1/pdf', tokAdmin);
      const bulkPdf = await reqPdf('/api/academics/report-cards/bulk-pdf', tokAdmin, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reportCardIds: ['rc-v43-sec-1', 'rc-v43-sec-2'] }),
      });
      const parentAllowed = await reqPdf('/api/academics/report-cards/rc-v43-sec-1/pdf', tokParent);
      const parentBlocked = await reqPdf('/api/academics/report-cards/rc-v43-sec-2/pdf', tokParent);
      record(
        'V43-PDF-01',
        'Secondary report card PDF, bulk PDF, and linked-child parent scoping work',
        secPdf.status === 200 && isRealPdf(secPdf.buf) &&
        bulkPdf.status === 200 && isRealPdf(bulkPdf.buf) &&
        parentAllowed.status === 200 && isRealPdf(parentAllowed.buf) &&
        parentBlocked.status === 403,
        `single=${secPdf.status}(${secPdf.buf.length}B), bulk=${bulkPdf.status}(${bulkPdf.buf.length}B), parentOwn=${parentAllowed.status}, parentOther=${parentBlocked.status}`
      );
    }

    // 7. Primary Report Card PDF + Higher Ed Official Transcript PDF + Isolation
    {
      const priPdf = await reqPdf('/api/academics/report-cards/rc-v43-pri-1/pdf', tokPriAdmin);
      const hePdf = await reqPdf('/api/higher-ed/transcript/stu-v43-he-1/pdf', tokHeAdmin);
      const heParentBlocked = await reqPdf('/api/higher-ed/transcript/stu-v43-he-1/pdf', tokHeParent);
      record(
        'V43-PDF-02',
        'Primary report card PDF & Higher Ed official transcript PDF generate real binaries with RBAC',
        priPdf.status === 200 && isRealPdf(priPdf.buf) &&
        hePdf.status === 200 && isRealPdf(hePdf.buf) &&
        heParentBlocked.status === 403,
        `primary=${priPdf.status}(${priPdf.buf.length}B), heTranscript=${hePdf.status}(${hePdf.buf.length}B), unlinkedParent=${heParentBlocked.status}`
      );
    }

    // 8. Fee Statement PDF & Balance-Enforced Clearance PDF (409 when owing, 200 when cleared)
    {
      const stmtOwing = await reqPdf('/api/finance/accounts/stu-v43-linked/statement-pdf', tokParent);
      const clrBlocked = await reqPdf('/api/finance/accounts/stu-v43-linked/clearance-pdf', tokParent);
      const clrCleared = await reqPdf('/api/finance/accounts/stu-v43-other/clearance-pdf', tokAdmin);
      const stmtUnlinked = await reqPdf('/api/finance/accounts/stu-v43-other/statement-pdf', tokParent);
      record(
        'V43-PDF-03',
        'Fee statement PDF works, clearance blocks owing balance (409), allows zero balance (200)',
        stmtOwing.status === 200 && isRealPdf(stmtOwing.buf) &&
        clrBlocked.status === 409 &&
        clrCleared.status === 200 && isRealPdf(clrCleared.buf) &&
        stmtUnlinked.status === 403,
        `stmt=${stmtOwing.status}(${stmtOwing.buf.length}B), clrOwing=${clrBlocked.status}, clrZero=${clrCleared.status}(${clrCleared.buf.length}B), unlinked=${stmtUnlinked.status}`
      );
    }

    // 9. Enriched Parent Portal & Workspace Honesty (no fake 100% attendance, 3-ledger separation)
    {
      const ppOwn = await reqJson('/api/v306/ops/portal/parent', tokParent);
      const ppOther = await reqJson('/api/v306/ops/portal/parent?studentId=stu-v43-other', tokParent);
      const wsParent = await reqJson('/api/workspace/dashboard', tokParent);
      const ownChild = (ppOwn.json.children || [])[0];
      const wsChild = (wsParent.json.linkedChildren || [])[0];
      const onlySchoolFeePayments = (wsChild?.recentPayments || []).every(
        (p: any) => p.ledgerScope !== 'SCHOOL_MARKET' && p.ledgerScope !== 'SAAS_SUBSCRIPTION'
      );
      record(
        'V43-POR-01',
        'Enriched Parent Portal & workspace dashboard enforce strict scoping, honest NOT_RECORDED & 3-ledger separation',
        ppOwn.status === 200 &&
        ppOther.status === 403 &&
        ownChild?.attendance?.state === 'NOT_RECORDED' &&
        ownChild?.attendance?.ratePct === null &&
        ownChild?.reportCards?.[0]?.pdfUrl?.includes('/pdf') &&
        ownChild?.fees?.statementPdfUrl?.includes('statement-pdf') &&
        ownChild?.fees?.clearancePdfUrl === null &&
        ownChild?.timetable?.length === 1 &&
        wsChild?.attendanceSummary?.attendanceRate === null &&
        onlySchoolFeePayments,
        `ppOwn=${ppOwn.status}, ppOther=${ppOther.status}, attState=${ownChild?.attendance?.state}, wsAttRate=${wsChild?.attendanceSummary?.attendanceRate}, feeOnly=${onlySchoolFeePayments}`
      );
    }
  } finally {
    if (appServer) {
      await new Promise<void>((r) => appServer!.close(() => r()));
    }
    isolated.cleanup();
  }

  // Post-flight live DB immutability verification
  const postHash = computeFileSha256(LIVE_DB_FILE);
  const hashIntact = postHash === EXPECTED_BASELINE_SHA256;
  record(
    'V43-SAFE-01',
    'Live data/schoolsoul_db.json SHA-256 unchanged after entire V43 suite',
    hashIntact,
    `postHash=${postHash}`
  );

  const passed = results.filter((r) => r.pass).length;
  const failed = results.length - passed;
  console.log(`\n=== V43 REAL-DATA & THREE-SECTOR SUITE: ${passed}/${results.length} PASS (${failed} FAIL) ===`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('V43 suite crashed:', err);
  process.exit(1);
});
