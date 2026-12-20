import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export interface ExportColumn {
  key: string;
  label: string;
}

function escapeCsvCell(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  // Formula-injection neutralizer for spreadsheet safety
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function escapeXml(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportToCSV(filename: string, columns: ExportColumn[], rows: Array<Record<string, any>>) {
  const headerLine = columns.map((c) => escapeCsvCell(c.label)).join(',');
  const dataLines = rows.map((row) => columns.map((c) => escapeCsvCell(row[c.key])).join(','));
  const csv = [headerLine, ...dataLines].join('\r\n');
  downloadBlob(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }), filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

export function exportToExcelXLS(
  filename: string,
  title: string,
  schoolName: string,
  columns: ExportColumn[],
  rows: Array<Record<string, any>>,
  summaryLines: string[] = []
) {
  const headerCells = columns
    .map((c) => `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(c.label)}</Data></Cell>`)
    .join('');

  const bodyRows = rows
    .map((row) => {
      const cells = columns
        .map((c) => {
          const val = row[c.key];
          const isNum = typeof val === 'number' && Number.isFinite(val);
          const safeVal = typeof val === 'string' && /^[=+\-@]/.test(val) ? `'${val}` : val;
          return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${escapeXml(safeVal ?? '')}</Data></Cell>`;
        })
        .join('');
      return `<Row>${cells}</Row>`;
    })
    .join('\n');

  const summaryXml = summaryLines
    .map((line) => `<Row><Cell ss:MergeAcross="${Math.max(0, columns.length - 1)}"><Data ss:Type="String">${escapeXml(line)}</Data></Cell></Row>`)
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Title"><Font ss:Bold="1" ss:Size="13"/></Style>
  <Style ss:ID="Header"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#1E3A8A" ss:Pattern="Solid"/></Style>
 </Styles>
 <Worksheet ss:Name="SchoolSoul Report">
  <Table>
   <Row><Cell ss:StyleID="Title"><Data ss:Type="String">${escapeXml(schoolName)}</Data></Cell></Row>
   <Row><Cell ss:StyleID="Title"><Data ss:Type="String">${escapeXml(title)}</Data></Cell></Row>
   <Row><Cell><Data ss:Type="String">Generated: ${escapeXml(new Date().toLocaleString())}</Data></Cell></Row>
   <Row>${headerCells}</Row>
   ${bodyRows}
   ${summaryXml}
  </Table>
 </Worksheet>
</Workbook>`;

  downloadBlob(
    new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' }),
    filename.endsWith('.xls') ? filename : `${filename}.xls`
  );
}

export async function exportTableToPDF(
  filename: string,
  options: {
    title: string;
    subtitle?: string;
    schoolName?: string;
    headerText?: string;
    footerText?: string;
    columns: ExportColumn[];
    rows: Array<Record<string, any>>;
    summaryLines?: string[];
    orientation?: 'portrait' | 'landscape';
  }
) {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const isLandscape = options.orientation === 'landscape' || options.columns.length > 6;
  const pageWidth = isLandscape ? 841.89 : 595.28;
  const pageHeight = isLandscape ? 595.28 : 841.89;
  const margin = 36;
  const usableWidth = pageWidth - margin * 2;
  const colWidth = usableWidth / Math.max(1, options.columns.length);

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const drawHeader = (p: any) => {
    let curY = pageHeight - margin;
    p.drawText(options.schoolName || 'SchoolSoul OS Institution', {
      x: margin,
      y: curY,
      size: 13,
      font: boldFont,
      color: rgb(0.08, 0.22, 0.48),
    });
    curY -= 16;
    p.drawText(options.title, { x: margin, y: curY, size: 11, font: boldFont, color: rgb(0.1, 0.1, 0.1) });
    curY -= 13;
    if (options.subtitle || options.headerText) {
      p.drawText(options.subtitle || options.headerText || '', {
        x: margin,
        y: curY,
        size: 8.5,
        font,
        color: rgb(0.35, 0.38, 0.45),
      });
      curY -= 14;
    }
    p.drawRectangle({ x: margin, y: curY - 14, width: usableWidth, height: 18, color: rgb(0.12, 0.24, 0.54) });
    options.columns.forEach((col, i) => {
      const label = col.label.slice(0, Math.max(8, Math.floor(colWidth / 5.2)));
      p.drawText(label, {
        x: margin + i * colWidth + 4,
        y: curY - 9,
        size: 8,
        font: boldFont,
        color: rgb(1, 1, 1),
      });
    });
    return curY - 22;
  };

  y = drawHeader(page);

  options.rows.forEach((row, rowIdx) => {
    if (y < margin + 40) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = drawHeader(page);
    }
    if (rowIdx % 2 === 1) {
      page.drawRectangle({ x: margin, y: y - 4, width: usableWidth, height: 15, color: rgb(0.96, 0.97, 0.99) });
    }
    options.columns.forEach((col, cIdx) => {
      const raw = row[col.key] === null || row[col.key] === undefined ? '' : String(row[col.key]);
      const clipped = raw.slice(0, Math.max(8, Math.floor(colWidth / 4.8)));
      page.drawText(clipped, {
        x: margin + cIdx * colWidth + 4,
        y: y,
        size: 7.5,
        font,
        color: rgb(0.15, 0.18, 0.22),
      });
    });
    y -= 15;
  });

  if (options.summaryLines && options.summaryLines.length > 0) {
    y -= 10;
    for (const line of options.summaryLines) {
      if (y < margin + 30) {
        page = pdfDoc.addPage([pageWidth, pageHeight]);
        y = pageHeight - margin;
      }
      page.drawText(line, { x: margin, y, size: 8.5, font: boldFont, color: rgb(0.08, 0.22, 0.48) });
      y -= 13;
    }
  }

  const pages = pdfDoc.getPages();
  pages.forEach((p, idx) => {
    p.drawText(
      `${options.footerText || 'SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.'}  |  Page ${idx + 1} of ${pages.length}`,
      { x: margin, y: 18, size: 7.5, font, color: rgb(0.45, 0.48, 0.55) }
    );
  });

  const bytes = await pdfDoc.save();
  downloadBlob(new Blob([bytes], { type: 'application/pdf' }), filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export async function exportReceiptToPDF(receipt: any) {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const page = pdfDoc.addPage([595.28, 620]);
  const margin = 42;
  let y = 570;

  page.drawRectangle({ x: margin, y: y - 54, width: 511, height: 70, color: rgb(0.08, 0.22, 0.48) });
  page.drawText(receipt.schoolName || 'SchoolSoul OS Institution', { x: margin + 16, y: y - 4, size: 15, font: bold, color: rgb(1, 1, 1) });
  const contactLine = [receipt.schoolAddress, receipt.schoolPhone ? `Tel: ${receipt.schoolPhone}` : ''].filter(Boolean).join('  •  ');
  page.drawText(contactLine || receipt.schoolHeader || receipt.headerText || 'OFFICIAL SCHOOL FEE RECEIPT', { x: margin + 16, y: y - 22, size: 9, font, color: rgb(0.88, 0.93, 1) });
  page.drawText(receipt.schoolHeader || receipt.headerText || 'OFFICIAL SCHOOL FEE RECEIPT', { x: margin + 16, y: y - 38, size: 8.5, font: bold, color: rgb(0.92, 0.96, 1) });
  page.drawText(`Receipt #: ${receipt.receiptNumber}`, { x: margin + 335, y: y - 4, size: 11, font: bold, color: rgb(1, 1, 1) });
  page.drawText(`Status: ${receipt.status || 'ISSUED'}`, { x: margin + 335, y: y - 22, size: 9, font, color: rgb(0.8, 1, 0.85) });

  y -= 82;
  const rows: Array<[string, string]> = [
    ['Student Name', `${receipt.studentName || ''} (${receipt.admissionNumber || ''})`],
    ['Class / Academic Period', `${receipt.classGrade || ''}  •  ${receipt.academicYear || ''} ${receipt.term || ''}`],
    ['Payment Date', String(receipt.paymentDate || '').split('T')[0]],
    ['Payment Method & Reference', `${receipt.paymentMethod || ''}  •  Ref: ${receipt.transactionReference || 'N/A'}`],
    ['Amount Paid', `UGX ${Number(receipt.amountPaidUGX || 0).toLocaleString()}`],
    ['Amount in Words', String(receipt.amountInWords || '')],
    ['Previous Fee Balance', `UGX ${Number(receipt.previousBalanceUGX || 0).toLocaleString()}`],
    ['Remaining Fee Balance', `UGX ${Number(receipt.remainingBalanceUGX || 0).toLocaleString()}`],
    ['Issued By', String(receipt.issuedByName || receipt.issuedBy || 'School Bursar')],
    ['Verification Code', String(receipt.verificationCode || '')],
  ];

  rows.forEach(([label, val]) => {
    page.drawText(label + ':', { x: margin, y, size: 9.5, font: bold, color: rgb(0.25, 0.28, 0.35) });
    page.drawText(val.slice(0, 74), { x: margin + 165, y, size: 9.5, font, color: rgb(0.08, 0.1, 0.14) });
    page.drawLine({ start: { x: margin, y: y - 6 }, end: { x: margin + 511, y: y - 6 }, thickness: 0.4, color: rgb(0.85, 0.88, 0.92) });
    y -= 28;
  });

  y -= 10;
  page.drawText(receipt.schoolFooter || receipt.footerText || 'Thank you for partnering with our school.', { x: margin, y, size: 8.5, font, color: rgb(0.35, 0.38, 0.45) });
  page.drawText('SchoolSoul OS — Developed by VINEXSAH TECHNOLOGIES. All rights reserved.', { x: margin, y: 24, size: 7.5, font, color: rgb(0.45, 0.48, 0.55) });

  const bytes = await pdfDoc.save();
  downloadBlob(new Blob([bytes], { type: 'application/pdf' }), `${receipt.receiptNumber || 'receipt'}.pdf`);
}

export function parseCSVText(text: string): Array<Record<string, string>> {
  const lines: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (cur.trim().length > 0) lines.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim().length > 0) lines.push(cur);
  if (lines.length < 2) return [];

  const splitRow = (line: string): string[] => {
    const out: string[] = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = !quoted;
        }
      } else if (ch === ',' && !quoted) {
        out.push(cell.trim());
        cell = '';
      } else {
        cell += ch;
      }
    }
    out.push(cell.trim());
    return out;
  };

  const headers = splitRow(lines[0]).map((h) => h.replace(/^\uFEFF/, '').trim());
  return lines.slice(1).map((line) => {
    const vals = splitRow(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] ?? '';
    });
    return obj;
  });
}

export function triggerPrint() {
  if (typeof window !== 'undefined' && typeof window.print === 'function') {
    window.print();
  }
}

export const exportRecordsToCSV = exportToCSV;

export function exportRecordsToExcelXls(
  filename: string,
  title: string,
  columns: ExportColumn[],
  rows: Array<Record<string, any>>,
  schoolName = 'SchoolSoul OS Institution'
) {
  return exportToExcelXLS(filename, title, schoolName, columns, rows);
}

export function exportTableToPrintablePDF(options: {
  title: string;
  subtitle?: string;
  schoolName?: string;
  columns: ExportColumn[];
  rows: Array<Record<string, any>>;
  filename?: string;
}) {
  const safeName = (options.filename || options.title || 'report')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_');
  return exportTableToPDF(safeName, options);
}
