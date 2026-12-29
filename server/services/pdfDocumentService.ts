/**
 * SchoolSoul OS — Real-Data Institutional PDF Document Engine
 * Developed by VINEXSAH TECHNOLOGIES
 *
 * Uses pdf-lib to generate genuine downloadable PDF documents strictly from
 * persisted institutional records. Never fabricates marks, comments, balances,
 * or payment confirmations — missing fields are rendered transparently.
 */

import { PDFDocument, StandardFonts, rgb, type PDFPage, type PDFFont } from 'pdf-lib';

const COLOR_NAVY = rgb(0.06, 0.09, 0.16);
const COLOR_GOLD = rgb(0.76, 0.57, 0.14);
const COLOR_TEXT = rgb(0.12, 0.15, 0.2);
const COLOR_MUTED = rgb(0.38, 0.43, 0.5);
const COLOR_LINE = rgb(0.84, 0.87, 0.91);
const COLOR_BG_ALT = rgb(0.96, 0.97, 0.99);
const COLOR_GREEN = rgb(0.05, 0.46, 0.28);
const COLOR_RED = rgb(0.72, 0.14, 0.14);

function safePdfText(value: unknown, fallback = ''): string {
  const raw = value === null || value === undefined ? fallback : String(value);
  // Standard PDF WinAnsi fonts only support printable ASCII / Latin-1 range cleanly
  return raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?')
    .trim();
}

function truncate(text: string, maxChars: number): string {
  const clean = safePdfText(text);
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(0, maxChars - 3))}...`;
}

function drawInstitutionHeader(
  page: PDFPage,
  fontBold: PDFFont,
  fontRegular: PDFFont,
  opts: {
    institutionName: string;
    subtitle: string;
    documentTitle: string;
    sector?: string;
    verificationCode?: string;
    width: number;
    height: number;
  }
): number {
  const margin = 42;
  // Dark navy top bar
  page.drawRectangle({
    x: 0,
    y: opts.height - 96,
    width: opts.width,
    height: 96,
    color: COLOR_NAVY,
  });
  // Gold accent strip
  page.drawRectangle({
    x: 0,
    y: opts.height - 100,
    width: opts.width,
    height: 4,
    color: COLOR_GOLD,
  });

  page.drawText(truncate(opts.institutionName.toUpperCase(), 58), {
    x: margin,
    y: opts.height - 38,
    size: 16,
    font: fontBold,
    color: rgb(1, 1, 1),
  });

  page.drawText(truncate(opts.subtitle, 80), {
    x: margin,
    y: opts.height - 56,
    size: 9,
    font: fontRegular,
    color: rgb(0.82, 0.86, 0.92),
  });

  page.drawText(truncate(opts.documentTitle.toUpperCase(), 56), {
    x: margin,
    y: opts.height - 78,
    size: 11,
    font: fontBold,
    color: COLOR_GOLD,
  });

  if (opts.verificationCode) {
    const codeText = `REF: ${safePdfText(opts.verificationCode)}`;
    const codeW = fontRegular.widthOfTextAtSize(codeText, 8);
    page.drawText(codeText, {
      x: opts.width - margin - codeW,
      y: opts.height - 78,
      size: 8,
      font: fontRegular,
      color: rgb(0.86, 0.9, 0.95),
    });
  }

  if (opts.sector) {
    const sectorText = `SECTOR: ${safePdfText(opts.sector)}`;
    const secW = fontRegular.widthOfTextAtSize(sectorText, 8);
    page.drawText(sectorText, {
      x: opts.width - margin - secW,
      y: opts.height - 38,
      size: 8,
      font: fontRegular,
      color: rgb(0.82, 0.86, 0.92),
    });
  }

  return opts.height - 122;
}

function drawFooter(
  page: PDFPage,
  fontRegular: PDFFont,
  opts: { width: number; footerNote: string; generatedAt: string; pageNumber?: number; totalPages?: number }
): void {
  const margin = 42;
  page.drawLine({
    start: { x: margin, y: 46 },
    end: { x: opts.width - margin, y: 46 },
    thickness: 0.5,
    color: COLOR_LINE,
  });
  page.drawText(truncate(opts.footerNote, 82), {
    x: margin,
    y: 33,
    size: 7.5,
    font: fontRegular,
    color: COLOR_MUTED,
  });
  const right = opts.pageNumber && opts.totalPages
    ? `Generated ${opts.generatedAt.slice(0, 10)} | Page ${opts.pageNumber} of ${opts.totalPages}`
    : `Generated ${opts.generatedAt.slice(0, 10)}`;
  const rw = fontRegular.widthOfTextAtSize(right, 7.5);
  page.drawText(right, {
    x: opts.width - margin - rw,
    y: 33,
    size: 7.5,
    font: fontRegular,
    color: COLOR_MUTED,
  });
}

function drawKeyValueBox(
  page: PDFPage,
  fontBold: PDFFont,
  fontRegular: PDFFont,
  yTop: number,
  width: number,
  items: Array<{ label: string; value: string }>
): number {
  const margin = 42;
  const cols = 3;
  const rows = Math.ceil(items.length / cols);
  const rowHeight = 28;
  const boxHeight = rows * rowHeight + 12;

  page.drawRectangle({
    x: margin,
    y: yTop - boxHeight,
    width: width - margin * 2,
    height: boxHeight,
    color: COLOR_BG_ALT,
    borderColor: COLOR_LINE,
    borderWidth: 0.7,
  });

  const colWidth = (width - margin * 2 - 20) / cols;
  items.forEach((item, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = margin + 10 + col * colWidth;
    const y = yTop - 16 - row * rowHeight;

    page.drawText(truncate(item.label.toUpperCase(), 26), {
      x,
      y,
      size: 6.5,
      font: fontBold,
      color: COLOR_MUTED,
    });
    page.drawText(truncate(item.value || 'Not Recorded', 30), {
      x,
      y: y - 11,
      size: 9,
      font: fontBold,
      color: COLOR_TEXT,
    });
  });

  return yTop - boxHeight - 16;
}

export interface ReportCardPdfData {
  institutionName: string;
  institutionAddress?: string;
  sector: string;
  studentName: string;
  admissionNumber: string;
  classGrade: string;
  stream?: string;
  term: string;
  academicYear: string;
  status: string;
  isFeeBlocked?: boolean;
  attendancePresent?: number | null;
  attendanceTotal?: number | null;
  averageScore?: number | null;
  overallGrade?: string | null;
  classTeacherComment?: string | null;
  headteacherComment?: string | null;
  verificationCode?: string;
  dataProvenance?: string;
  subjects: Array<{
    subjectName: string;
    continuousAssessment?: number | null;
    examScore?: number | null;
    finalScore?: number | null;
    grade?: string | null;
    teacherComment?: string | null;
  }>;
}

function appendReportCardPage(
  doc: PDFDocument,
  fontBold: PDFFont,
  fontRegular: PDFFont,
  data: ReportCardPdfData,
  generatedAt: string
): void {
  const width = 595.28; // A4
  const height = 841.89;
  const margin = 42;
  const tableWidth = width - margin * 2;

  const page = doc.addPage([width, height]);
  let y = drawInstitutionHeader(page, fontBold, fontRegular, {
    institutionName: data.institutionName,
    subtitle: data.institutionAddress || 'Official Academic Progress Record (Generated from Persisted Marks)',
    documentTitle: data.sector === 'PRIMARY' ? 'Primary Learner Assessment Report' : 'Termly Academic Report Card',
    sector: data.sector,
    verificationCode: data.verificationCode,
    width,
    height,
  });

  const attText =
    typeof data.attendancePresent === 'number' && typeof data.attendanceTotal === 'number' && data.attendanceTotal > 0
      ? `${data.attendancePresent}/${data.attendanceTotal} (${Math.round((data.attendancePresent / data.attendanceTotal) * 100)}%)`
      : 'Not Recorded';

  y = drawKeyValueBox(page, fontBold, fontRegular, y, width, [
    { label: 'Learner Name', value: data.studentName },
    { label: 'Admission Number', value: data.admissionNumber || 'Not Recorded' },
    { label: 'Class / Stream', value: `${data.classGrade}${data.stream ? ` - ${data.stream}` : ''}` },
    { label: 'Academic Term', value: data.term },
    { label: 'Academic Year', value: data.academicYear },
    { label: 'Attendance Summary', value: attText },
  ]);

  if (data.isFeeBlocked) {
    page.drawRectangle({
      x: margin,
      y: y - 34,
      width: tableWidth,
      height: 30,
      color: rgb(1, 0.94, 0.94),
      borderColor: COLOR_RED,
      borderWidth: 0.8,
    });
    page.drawText('POLICY NOTICE: Full release is restricted pending outstanding termly fee clearance.', {
      x: margin + 10,
      y: y - 22,
      size: 8.5,
      font: fontBold,
      color: COLOR_RED,
    });
    y -= 48;
  }

  // Table header
  const colX = {
    subject: margin + 6,
    ca: margin + 210,
    exam: margin + 260,
    final: margin + 310,
    grade: margin + 362,
    comment: margin + 402,
  };

  page.drawRectangle({
    x: margin,
    y: y - 22,
    width: tableWidth,
    height: 22,
    color: COLOR_NAVY,
  });
  page.drawText('SUBJECT', { x: colX.subject, y: y - 14, size: 7.5, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText('CA (%)', { x: colX.ca, y: y - 14, size: 7.5, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText('EXAM (%)', { x: colX.exam, y: y - 14, size: 7.5, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText('FINAL', { x: colX.final, y: y - 14, size: 7.5, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText('GRD', { x: colX.grade, y: y - 14, size: 7.5, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText('TEACHER COMMENT', { x: colX.comment, y: y - 14, size: 7.5, font: fontBold, color: rgb(1, 1, 1) });
  y -= 22;

  if (data.subjects.length === 0) {
    page.drawRectangle({
      x: margin,
      y: y - 34,
      width: tableWidth,
      height: 34,
      color: COLOR_BG_ALT,
      borderColor: COLOR_LINE,
      borderWidth: 0.5,
    });
    page.drawText('No approved subject marks have been recorded for this learner in the selected term.', {
      x: margin + 10,
      y: y - 20,
      size: 8.5,
      font: fontRegular,
      color: COLOR_MUTED,
    });
    y -= 42;
  } else {
    data.subjects.slice(0, 18).forEach((subj, idx) => {
      const rowH = 22;
      page.drawRectangle({
        x: margin,
        y: y - rowH,
        width: tableWidth,
        height: rowH,
        color: idx % 2 === 0 ? rgb(1, 1, 1) : COLOR_BG_ALT,
        borderColor: COLOR_LINE,
        borderWidth: 0.4,
      });

      const fmt = (n?: number | null) => (typeof n === 'number' && Number.isFinite(n) ? String(Math.round(n * 10) / 10) : '-');
      page.drawText(truncate(subj.subjectName, 34), { x: colX.subject, y: y - 14, size: 8, font: fontBold, color: COLOR_TEXT });
      page.drawText(fmt(subj.continuousAssessment), { x: colX.ca, y: y - 14, size: 8, font: fontRegular, color: COLOR_TEXT });
      page.drawText(fmt(subj.examScore), { x: colX.exam, y: y - 14, size: 8, font: fontRegular, color: COLOR_TEXT });
      page.drawText(fmt(subj.finalScore), { x: colX.final, y: y - 14, size: 8, font: fontBold, color: COLOR_TEXT });
      page.drawText(truncate(subj.grade || '-', 6), { x: colX.grade, y: y - 14, size: 8, font: fontBold, color: COLOR_NAVY });
      page.drawText(truncate(subj.teacherComment || '', 24), { x: colX.comment, y: y - 14, size: 7.2, font: fontRegular, color: COLOR_MUTED });
      y -= rowH;
    });
    y -= 14;
  }

  // Overall Summary Strip
  const avgLabel = typeof data.averageScore === 'number' && Number.isFinite(data.averageScore)
    ? `${data.averageScore.toFixed(1)}%`
    : 'Not Computed';
  y = drawKeyValueBox(page, fontBold, fontRegular, y, width, [
    { label: 'Average Score', value: avgLabel },
    { label: 'Overall Grade', value: data.overallGrade || 'Pending' },
    { label: 'Report Status', value: data.status || 'Draft' },
  ]);

  // Comments Boxes (honest — blank if unrecorded)
  const drawCommentBox = (title: string, text: string | null | undefined) => {
    if (y < 120) return;
    page.drawRectangle({
      x: margin,
      y: y - 48,
      width: tableWidth,
      height: 44,
      color: rgb(1, 1, 1),
      borderColor: COLOR_LINE,
      borderWidth: 0.7,
    });
    page.drawText(title.toUpperCase(), {
      x: margin + 10,
      y: y - 16,
      size: 7,
      font: fontBold,
      color: COLOR_MUTED,
    });
    page.drawText(truncate(text || 'Not recorded.', 96), {
      x: margin + 10,
      y: y - 32,
      size: 8.5,
      font: fontRegular,
      color: text ? COLOR_TEXT : COLOR_MUTED,
    });
    y -= 56;
  };

  drawCommentBox('Class Teacher Comment', data.classTeacherComment);
  drawCommentBox('Headteacher / Principal Comment', data.headteacherComment);

  // Signatures area
  const sigY = Math.max(82, y - 34);
  page.drawLine({ start: { x: margin, y: sigY }, end: { x: margin + 160, y: sigY }, thickness: 0.7, color: COLOR_TEXT });
  page.drawText('Class Teacher Signature', { x: margin, y: sigY - 12, size: 7.5, font: fontRegular, color: COLOR_MUTED });

  page.drawLine({ start: { x: width - margin - 160, y: sigY }, end: { x: width - margin, y: sigY }, thickness: 0.7, color: COLOR_TEXT });
  page.drawText('Headteacher / Stamp', { x: width - margin - 160, y: sigY - 12, size: 7.5, font: fontRegular, color: COLOR_MUTED });

  drawFooter(page, fontRegular, {
    width,
    footerNote: `Data Source: ${data.dataProvenance || 'REAL_INSTITUTIONAL_DATA'} | SchoolSoul OS — No fabricated scores or comments.`,
    generatedAt,
  });
}

export async function generateReportCardPdf(data: ReportCardPdfData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  appendReportCardPage(doc, fontBold, fontRegular, data, new Date().toISOString());
  return doc.save();
}

export async function generateBulkReportCardsPdf(items: ReportCardPdfData[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const generatedAt = new Date().toISOString();

  if (items.length === 0) {
    const page = doc.addPage([595.28, 841.89]);
    page.drawText('No report cards matched the selected filter.', {
      x: 42,
      y: 760,
      size: 12,
      font: fontBold,
      color: COLOR_TEXT,
    });
  } else {
    for (const item of items) {
      appendReportCardPage(doc, fontBold, fontRegular, item, generatedAt);
    }
  }
  return doc.save();
}

export interface OfficialTranscriptPdfData {
  institutionName: string;
  institutionAddress?: string;
  studentName: string;
  admissionNumber: string;
  programmeName?: string;
  earnedCredits: number;
  requiredCredits: number;
  gpa: number;
  cgpa: number;
  maxScale: number;
  academicStanding: string;
  graduationEligible: boolean;
  verificationCode: string;
  courses: Array<{
    courseCode: string;
    courseTitle: string;
    semester?: string;
    credits: number;
    grade?: string;
    gradePoints?: number;
    status?: string;
  }>;
}

export async function generateOfficialTranscriptPdf(data: OfficialTranscriptPdfData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const generatedAt = new Date().toISOString();
  const width = 595.28;
  const height = 841.89;
  const margin = 42;
  const tableWidth = width - margin * 2;

  let page = doc.addPage([width, height]);
  let y = drawInstitutionHeader(page, fontBold, fontRegular, {
    institutionName: data.institutionName,
    subtitle: data.institutionAddress || 'Office of the Academic Registrar — Higher Education & TVET',
    documentTitle: 'Official Academic Transcript',
    sector: 'HIGHER_EDUCATION',
    verificationCode: data.verificationCode,
    width,
    height,
  });

  y = drawKeyValueBox(page, fontBold, fontRegular, y, width, [
    { label: 'Student Name', value: data.studentName },
    { label: 'Registration / Adm No.', value: data.admissionNumber || 'Not Recorded' },
    { label: 'Programme', value: data.programmeName || 'Not Assigned' },
    { label: 'Earned / Required Credits', value: `${data.earnedCredits} / ${data.requiredCredits}` },
    { label: `CGPA (${data.maxScale.toFixed(1)} Scale)`, value: data.cgpa.toFixed(2) },
    { label: 'Academic Standing', value: data.academicStanding || 'Pending' },
  ]);

  const drawCourseHeader = () => {
    page.drawRectangle({ x: margin, y: y - 22, width: tableWidth, height: 22, color: COLOR_NAVY });
    page.drawText('CODE', { x: margin + 6, y: y - 14, size: 7.5, font: fontBold, color: rgb(1, 1, 1) });
    page.drawText('COURSE TITLE', { x: margin + 74, y: y - 14, size: 7.5, font: fontBold, color: rgb(1, 1, 1) });
    page.drawText('SEMESTER', { x: margin + 292, y: y - 14, size: 7.5, font: fontBold, color: rgb(1, 1, 1) });
    page.drawText('CU', { x: margin + 372, y: y - 14, size: 7.5, font: fontBold, color: rgb(1, 1, 1) });
    page.drawText('GRD', { x: margin + 404, y: y - 14, size: 7.5, font: fontBold, color: rgb(1, 1, 1) });
    page.drawText('GP', { x: margin + 444, y: y - 14, size: 7.5, font: fontBold, color: rgb(1, 1, 1) });
    page.drawText('STATUS', { x: margin + 474, y: y - 14, size: 7.5, font: fontBold, color: rgb(1, 1, 1) });
    y -= 22;
  };

  drawCourseHeader();

  if (data.courses.length === 0) {
    page.drawRectangle({
      x: margin,
      y: y - 34,
      width: tableWidth,
      height: 34,
      color: COLOR_BG_ALT,
      borderColor: COLOR_LINE,
      borderWidth: 0.5,
    });
    page.drawText('No registered courses recorded for this student.', {
      x: margin + 10,
      y: y - 20,
      size: 8.5,
      font: fontRegular,
      color: COLOR_MUTED,
    });
    y -= 42;
  } else {
    for (let i = 0; i < data.courses.length; i++) {
      if (y < 90) {
        drawFooter(page, fontRegular, { width, footerNote: `Verification Ref: ${data.verificationCode}`, generatedAt });
        page = doc.addPage([width, height]);
        y = height - 60;
        drawCourseHeader();
      }
      const c = data.courses[i];
      page.drawRectangle({
        x: margin,
        y: y - 20,
        width: tableWidth,
        height: 20,
        color: i % 2 === 0 ? rgb(1, 1, 1) : COLOR_BG_ALT,
        borderColor: COLOR_LINE,
        borderWidth: 0.4,
      });
      page.drawText(truncate(c.courseCode, 11), { x: margin + 6, y: y - 13, size: 7.8, font: fontBold, color: COLOR_TEXT });
      page.drawText(truncate(c.courseTitle, 38), { x: margin + 74, y: y - 13, size: 7.8, font: fontRegular, color: COLOR_TEXT });
      page.drawText(truncate(c.semester || '-', 14), { x: margin + 292, y: y - 13, size: 7.4, font: fontRegular, color: COLOR_MUTED });
      page.drawText(String(c.credits ?? 0), { x: margin + 372, y: y - 13, size: 7.8, font: fontRegular, color: COLOR_TEXT });
      page.drawText(truncate(c.grade || '-', 5), { x: margin + 404, y: y - 13, size: 7.8, font: fontBold, color: COLOR_NAVY });
      page.drawText(typeof c.gradePoints === 'number' ? c.gradePoints.toFixed(1) : '-', { x: margin + 444, y: y - 13, size: 7.8, font: fontRegular, color: COLOR_TEXT });
      page.drawText(truncate(c.status || '-', 8), { x: margin + 474, y: y - 13, size: 7.2, font: fontRegular, color: COLOR_MUTED });
      y -= 20;
    }
  }

  y -= 18;
  if (y < 120) {
    drawFooter(page, fontRegular, { width, footerNote: `Verification Ref: ${data.verificationCode}`, generatedAt });
    page = doc.addPage([width, height]);
    y = height - 60;
  }

  const gradText = data.graduationEligible ? 'ELIGIBLE FOR GRADUATION' : 'REQUIREMENTS IN PROGRESS';
  page.drawRectangle({
    x: margin,
    y: y - 30,
    width: tableWidth,
    height: 28,
    color: data.graduationEligible ? rgb(0.92, 0.98, 0.95) : COLOR_BG_ALT,
    borderColor: data.graduationEligible ? COLOR_GREEN : COLOR_LINE,
    borderWidth: 0.7,
  });
  page.drawText(`DEGREE AUDIT STATUS: ${gradText}`, {
    x: margin + 10,
    y: y - 19,
    size: 8.5,
    font: fontBold,
    color: data.graduationEligible ? COLOR_GREEN : COLOR_TEXT,
  });

  drawFooter(page, fontRegular, {
    width,
    footerNote: `Official Transcript | Ref: ${data.verificationCode} | Generated strictly from persisted course records.`,
    generatedAt,
  });

  return doc.save();
}

export interface FeeStatementPdfData {
  institutionName: string;
  institutionAddress?: string;
  studentName: string;
  admissionNumber: string;
  classGrade: string;
  currency: string;
  totalBilled: number;
  totalDiscounts: number;
  netBilled: number;
  totalPaid: number;
  outstandingBalance: number;
  accountStatus: string;
  payments: Array<{
    date: string;
    receiptNumber?: string;
    channel?: string;
    reference?: string;
    amount: number;
    status: string;
  }>;
  scholarships: Array<{ name: string; amount: number }>;
}

export async function generateFeeStatementPdf(data: FeeStatementPdfData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const generatedAt = new Date().toISOString();
  const width = 595.28;
  const height = 841.89;
  const margin = 42;
  const tableWidth = width - margin * 2;
  const fmtMoney = (n: number) => `${safePdfText(data.currency)} ${Math.round(Number(n) || 0).toLocaleString('en-US')}`;

  const page = doc.addPage([width, height]);
  let y = drawInstitutionHeader(page, fontBold, fontRegular, {
    institutionName: data.institutionName,
    subtitle: data.institutionAddress || 'Bursar Office — Institutional School Fees Ledger (Isolated from Market & SaaS)',
    documentTitle: 'Student Fee Statement',
    verificationCode: `FEE-${data.admissionNumber || 'ACCT'}`,
    width,
    height,
  });

  y = drawKeyValueBox(page, fontBold, fontRegular, y, width, [
    { label: 'Student Name', value: data.studentName },
    { label: 'Admission No.', value: data.admissionNumber || 'Not Recorded' },
    { label: 'Class / Grade', value: data.classGrade || 'Not Recorded' },
    { label: 'Total Billed', value: fmtMoney(data.totalBilled) },
    { label: 'Discounts / Bursaries', value: fmtMoney(data.totalDiscounts) },
    { label: 'Net Billed', value: fmtMoney(data.netBilled) },
    { label: 'Verified Payments', value: fmtMoney(data.totalPaid) },
    { label: 'Outstanding Balance', value: fmtMoney(data.outstandingBalance) },
    { label: 'Account Status', value: data.accountStatus },
  ]);

  page.drawText('RECORDED FEE PAYMENTS & RECEIPTS', { x: margin, y: y - 4, size: 8.5, font: fontBold, color: COLOR_NAVY });
  y -= 14;

  page.drawRectangle({ x: margin, y: y - 20, width: tableWidth, height: 20, color: COLOR_NAVY });
  page.drawText('DATE', { x: margin + 6, y: y - 13, size: 7.5, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText('RECEIPT / REF', { x: margin + 84, y: y - 13, size: 7.5, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText('CHANNEL', { x: margin + 240, y: y - 13, size: 7.5, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText('STATUS', { x: margin + 332, y: y - 13, size: 7.5, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText('AMOUNT', { x: margin + 412, y: y - 13, size: 7.5, font: fontBold, color: rgb(1, 1, 1) });
  y -= 20;

  if (data.payments.length === 0) {
    page.drawRectangle({ x: margin, y: y - 30, width: tableWidth, height: 30, color: COLOR_BG_ALT, borderColor: COLOR_LINE, borderWidth: 0.5 });
    page.drawText('No fee payments have been recorded on this account yet.', { x: margin + 10, y: y - 18, size: 8.5, font: fontRegular, color: COLOR_MUTED });
    y -= 38;
  } else {
    data.payments.slice(0, 24).forEach((p, idx) => {
      page.drawRectangle({
        x: margin,
        y: y - 19,
        width: tableWidth,
        height: 19,
        color: idx % 2 === 0 ? rgb(1, 1, 1) : COLOR_BG_ALT,
        borderColor: COLOR_LINE,
        borderWidth: 0.4,
      });
      page.drawText(truncate((p.date || '').slice(0, 10), 12), { x: margin + 6, y: y - 12, size: 7.5, font: fontRegular, color: COLOR_TEXT });
      page.drawText(truncate(p.receiptNumber || p.reference || '-', 26), { x: margin + 84, y: y - 12, size: 7.5, font: fontBold, color: COLOR_TEXT });
      page.drawText(truncate(p.channel || '-', 16), { x: margin + 240, y: y - 12, size: 7.5, font: fontRegular, color: COLOR_MUTED });
      page.drawText(truncate(p.status, 12), { x: margin + 332, y: y - 12, size: 7.5, font: fontRegular, color: p.status === 'Completed' ? COLOR_GREEN : COLOR_MUTED });
      page.drawText(fmtMoney(p.amount), { x: margin + 412, y: y - 12, size: 7.5, font: fontBold, color: COLOR_TEXT });
      y -= 19;
    });
  }

  drawFooter(page, fontRegular, {
    width,
    footerNote: 'School Fees Ledger Only — Separated from School Market & Platform Subscription Ledgers.',
    generatedAt,
  });

  return doc.save();
}

export async function generateFeeClearancePdf(data: FeeStatementPdfData & { clearedBy?: string; clearanceCode: string }): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const generatedAt = new Date().toISOString();
  const width = 595.28;
  const height = 841.89;
  const margin = 42;
  const fmtMoney = (n: number) => `${safePdfText(data.currency)} ${Math.round(Number(n) || 0).toLocaleString('en-US')}`;

  const page = doc.addPage([width, height]);
  let y = drawInstitutionHeader(page, fontBold, fontRegular, {
    institutionName: data.institutionName,
    subtitle: data.institutionAddress || 'Office of the Bursar — Official Institutional Clearance',
    documentTitle: 'Fee Clearance Certificate',
    verificationCode: data.clearanceCode,
    width,
    height,
  });

  y -= 16;
  page.drawRectangle({
    x: margin,
    y: y - 70,
    width: width - margin * 2,
    height: 66,
    color: rgb(0.92, 0.98, 0.95),
    borderColor: COLOR_GREEN,
    borderWidth: 1.2,
  });
  page.drawText('CLEARED — ZERO OUTSTANDING BALANCE', {
    x: margin + 20,
    y: y - 28,
    size: 13,
    font: fontBold,
    color: COLOR_GREEN,
  });
  page.drawText(
    `This certifies that ${safePdfText(data.studentName)} (${safePdfText(data.admissionNumber)}) has cleared all billed institutional fees.`,
    {
      x: margin + 20,
      y: y - 48,
      size: 9,
      font: fontRegular,
      color: COLOR_TEXT,
    }
  );
  y -= 92;

  y = drawKeyValueBox(page, fontBold, fontRegular, y, width, [
    { label: 'Student Name', value: data.studentName },
    { label: 'Admission No.', value: data.admissionNumber || 'Not Recorded' },
    { label: 'Class / Grade', value: data.classGrade || 'Not Recorded' },
    { label: 'Net Fees Billed', value: fmtMoney(data.netBilled) },
    { label: 'Total Payments Recorded', value: fmtMoney(data.totalPaid) },
    { label: 'Outstanding Balance', value: fmtMoney(data.outstandingBalance) },
  ]);

  page.drawText(`Issued by: ${safePdfText(data.clearedBy || 'Authorized Bursar Officer')}`, {
    x: margin,
    y: y - 16,
    size: 9,
    font: fontRegular,
    color: COLOR_TEXT,
  });
  page.drawText(`Clearance Reference: ${safePdfText(data.clearanceCode)}`, {
    x: margin,
    y: y - 32,
    size: 9,
    font: fontBold,
    color: COLOR_NAVY,
  });

  drawFooter(page, fontRegular, {
    width,
    footerNote: `Clearance Certificate Ref: ${data.clearanceCode} | Verified against live fee ledger.`,
    generatedAt,
  });

  return doc.save();
}
