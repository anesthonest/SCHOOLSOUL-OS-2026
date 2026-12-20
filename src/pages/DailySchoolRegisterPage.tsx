import React, { useState, useEffect } from 'react';
import {
  FileSpreadsheet,
  Printer,
  Download,
} from 'lucide-react';
import {
  fetchStudentAttendance,
  fetchDownloadableAttendanceRegister,
  seedSampleAttendanceDataIfEmpty,
} from '../services/attendanceApi';
import { fetchAllStudents, seedSampleStudentDataIfEmpty } from '../services/studentApi';
import { exportTableToPDF, exportToExcelXLS, exportToCSV } from '../utils/exportUtils';
import { useAuth } from '../context/AuthContext';
import type { Student, StudentAttendanceRecord } from '../types';

export const DailySchoolRegisterPage: React.FC = () => {
  const { schoolProfile } = useAuth();
  const [viewMode, setViewMode] = useState<'DAILY' | 'CLASS_REGISTER'>('DAILY');
  const [registerDate, setRegisterDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [selectedClass, setSelectedClass] = useState<string>('Primary 7');
  const [selectedMonth, setSelectedMonth] = useState<string>(new Date().toISOString().slice(0, 7));

  const [loading, setLoading] = useState(true);
  const [students, setStudents] = useState<Student[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<StudentAttendanceRecord[]>([]);
  const [classRegisterData, setClassRegisterData] = useState<{ dates: string[]; rows: any[] }>({ dates: [], rows: [] });

  const classes = [
    'Primary 1',
    'Primary 2',
    'Primary 3',
    'Primary 4',
    'Primary 5',
    'Primary 6',
    'Primary 7',
    'Senior 1',
    'Senior 2',
    'Senior 3',
    'Senior 4',
    'Senior 5',
    'Senior 6',
  ];

  const loadRegister = async () => {
    setLoading(true);
    try {
      await seedSampleStudentDataIfEmpty();
      await seedSampleAttendanceDataIfEmpty();

      const [allStudents, records] = await Promise.all([
        fetchAllStudents(),
        fetchStudentAttendance(registerDate),
      ]);
      setStudents(allStudents.filter((s) => s.status === 'Active'));
      setAttendanceRecords(records);

      try {
        const reg = await fetchDownloadableAttendanceRegister({
          classGrade: selectedClass,
          month: selectedMonth,
        });
        setClassRegisterData({ dates: reg.dates || [], rows: reg.rows || [] });
      } catch {
        setClassRegisterData({ dates: [], rows: [] });
      }
    } catch (err) {
      console.error('Failed to load master register:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRegister();
  }, [registerDate, selectedClass, selectedMonth]);

  const totalEnrolled = students.length;
  const totalPresent = attendanceRecords.filter((r) => r.status === 'Present' || r.status === 'Late').length;
  const totalAuthAbsent = attendanceRecords.filter((r) => r.status === 'Authorised Absence').length;
  const totalAbsent = attendanceRecords.filter((r) => r.status === 'Absent' || (r.status as any) === 'Sick').length;
  const overallPercentage = totalEnrolled > 0 ? Math.round(((totalPresent + totalAuthAbsent) / totalEnrolled) * 100) : 0;

  const handleExportClassRegister = async (fmt: 'pdf' | 'xls' | 'csv') => {
    const schoolName = schoolProfile?.schoolName || 'SchoolSoul Institution';
    const baseCols = [
      { key: 'sn', label: '#' },
      { key: 'admissionNumber', label: 'Adm #' },
      { key: 'fullName', label: 'Student Name' },
      ...classRegisterData.dates.slice(0, 12).map((d) => ({ key: `d_${d}`, label: d.slice(5) })),
      { key: 'present', label: 'P' },
      { key: 'late', label: 'L' },
      { key: 'absent', label: 'A' },
      { key: 'authorisedAbsence', label: 'AA' },
    ];
    const flatRows = classRegisterData.rows.map((r) => {
      const copy: Record<string, any> = { ...r };
      classRegisterData.dates.slice(0, 12).forEach((d) => {
        copy[`d_${d}`] = r.days?.[d] || '-';
      });
      return copy;
    });
    const fname = `attendance-register-${selectedClass.replace(/\s+/g, '-')}-${selectedMonth}`;
    if (fmt === 'csv') {
      exportToCSV(fname, baseCols, flatRows);
    } else if (fmt === 'xls') {
      exportToExcelXLS(fname, `${selectedClass} Attendance Register (${selectedMonth})`, schoolName, baseCols, flatRows);
    } else {
      await exportTableToPDF(fname, {
        title: `${selectedClass} Attendance Register — ${selectedMonth}`,
        subtitle: 'Codes: P=Present, L=Late, A=Absent, AA=Authorised Absence',
        schoolName,
        columns: baseCols,
        rows: flatRows,
        orientation: 'landscape',
      });
    }
  };

  const handleExportDailySummary = async (fmt: 'pdf' | 'xls' | 'csv') => {
    const schoolName = schoolProfile?.schoolName || 'SchoolSoul Institution';
    const cols = [
      { key: 'classGrade', label: 'Class Grade' },
      { key: 'boys', label: 'Boys' },
      { key: 'girls', label: 'Girls' },
      { key: 'total', label: 'Enrolled' },
      { key: 'present', label: 'Present' },
      { key: 'authorisedAbsence', label: 'Authorised Abs.' },
      { key: 'absent', label: 'Absent' },
      { key: 'rate', label: '% Rate' },
    ];
    const rows = classes.map((cls) => {
      const classStudents = students.filter((s) => s.classGrade === cls);
      const boys = classStudents.filter((s) => s.gender === 'Male').length;
      const girls = classStudents.filter((s) => s.gender === 'Female').length;
      const totalCls = classStudents.length;
      const classRecords = attendanceRecords.filter((r) => r.classGrade === cls);
      const presentCls = classRecords.filter((r) => r.status === 'Present' || r.status === 'Late').length;
      const authCls = classRecords.filter((r) => r.status === 'Authorised Absence').length;
      const absentCls = classRecords.filter((r) => r.status === 'Absent' || (r.status as any) === 'Sick').length;
      const rate = totalCls > 0 && classRecords.length > 0 ? Math.round(((presentCls + authCls) / totalCls) * 100) : 0;
      return { classGrade: cls, boys, girls, total: totalCls, present: presentCls, authorisedAbsence: authCls, absent: absentCls, rate: `${rate}%` };
    });
    const fname = `daily-school-register-${registerDate}`;
    if (fmt === 'csv') exportToCSV(fname, cols, rows);
    else if (fmt === 'xls') exportToExcelXLS(fname, `Master Daily School Register (${registerDate})`, schoolName, cols, rows);
    else {
      await exportTableToPDF(fname, {
        title: `Official Master Daily School Register — ${registerDate}`,
        schoolName,
        columns: cols,
        rows,
        summaryLines: [`Enrolled: ${totalEnrolled} | Present: ${totalPresent} | Authorised: ${totalAuthAbsent} | Absent: ${totalAbsent} | Overall: ${overallPercentage}%`],
      });
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Header Controls */}
      <div className="print:hidden bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-indigo-700 dark:text-indigo-400 font-bold uppercase tracking-wider mb-1">
            <FileSpreadsheet className="w-4 h-4" />
            <span>Official Registers &amp; Exports</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Master School &amp; Class Attendance Registers</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Whole-school daily compliance register and downloadable monthly learner attendance matrices.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setViewMode('DAILY')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold ${
              viewMode === 'DAILY' ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            Whole-School Daily
          </button>
          <button
            onClick={() => setViewMode('CLASS_REGISTER')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold ${
              viewMode === 'CLASS_REGISTER' ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            Downloadable Class Matrix
          </button>
          <button
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-xl"
          >
            <Printer className="w-4 h-4" /> Print
          </button>
        </div>
      </div>

      {viewMode === 'DAILY' ? (
        <div className="bg-white p-8 rounded-2xl border border-gray-200 shadow-lg font-sans max-w-5xl mx-auto print:shadow-none print:border-none print:p-0 text-gray-900">
          <div className="print:hidden flex flex-wrap items-center justify-between gap-3 mb-6 pb-4 border-b border-gray-200">
            <input
              type="date"
              value={registerDate}
              onChange={(e) => setRegisterDate(e.target.value)}
              className="px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-900"
            />
            <div className="flex items-center gap-2">
              <button onClick={() => handleExportDailySummary('pdf')} className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold flex items-center gap-1">
                <Download className="w-3.5 h-3.5" /> PDF
              </button>
              <button onClick={() => handleExportDailySummary('xls')} className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold">
                Excel
              </button>
              <button onClick={() => handleExportDailySummary('csv')} className="px-3 py-1.5 rounded-lg bg-gray-200 text-gray-800 text-xs font-bold">
                CSV
              </button>
            </div>
          </div>

          <div className="border-b-2 border-gray-900 pb-6 mb-6 text-center">
            <div className="flex justify-between items-start mb-4">
              <div className="text-left">
                <span className="text-[10px] font-bold tracking-widest text-gray-500 uppercase">
                  OFFICIAL ATTENDANCE COMPLIANCE LEDGER
                </span>
                <h2 className="text-xl font-black text-gray-900 uppercase tracking-tight mt-0.5">
                  {schoolProfile?.schoolName || 'SchoolSoul Institution'}
                </h2>
                <p className="text-xs text-gray-600 font-medium">
                  {schoolProfile?.physicalAddress || 'Uganda'} &bull; {schoolProfile?.district || ''}
                </p>
              </div>
              <div className="text-right">
                <span className="px-3 py-1 bg-gray-900 text-white font-mono text-xs font-bold rounded">
                  REGISTER NO: REG-{registerDate.replace(/-/g, '')}
                </span>
                <p className="text-xs text-gray-500 font-mono mt-1">Date: {registerDate}</p>
              </div>
            </div>
            <div className="bg-gray-100 py-2 px-4 rounded-lg inline-block border border-gray-300">
              <h3 className="text-sm font-extrabold text-gray-900 uppercase tracking-wider">
                OFFICIAL MASTER DAILY SCHOOL ATTENDANCE REGISTER
              </h3>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6 text-center bg-gray-50 p-4 rounded-xl border border-gray-200 font-mono tabular-nums">
            <div>
              <span className="text-[10px] font-bold text-gray-500 uppercase">Enrolled</span>
              <div className="text-2xl font-black text-gray-900">{totalEnrolled}</div>
            </div>
            <div>
              <span className="text-[10px] font-bold text-emerald-700 uppercase">Present</span>
              <div className="text-2xl font-black text-emerald-700">{totalPresent}</div>
            </div>
            <div>
              <span className="text-[10px] font-bold text-sky-700 uppercase">Authorised</span>
              <div className="text-2xl font-black text-sky-700">{totalAuthAbsent}</div>
            </div>
            <div>
              <span className="text-[10px] font-bold text-rose-700 uppercase">Absent</span>
              <div className="text-2xl font-black text-rose-700">{totalAbsent}</div>
            </div>
            <div>
              <span className="text-[10px] font-bold text-blue-700 uppercase">Rate</span>
              <div className="text-2xl font-black text-blue-700">{overallPercentage}%</div>
            </div>
          </div>

          <div className="overflow-x-auto mb-8">
            <table className="w-full text-left border-collapse border border-gray-300 text-xs">
              <thead>
                <tr className="bg-gray-200 text-gray-900 font-bold border-b border-gray-300">
                  <th className="p-2.5 border border-gray-300">Class Grade</th>
                  <th className="p-2.5 border border-gray-300 text-center">Boys</th>
                  <th className="p-2.5 border border-gray-300 text-center">Girls</th>
                  <th className="p-2.5 border border-gray-300 text-center">Enrolled</th>
                  <th className="p-2.5 border border-gray-300 text-center">Present</th>
                  <th className="p-2.5 border border-gray-300 text-center">Authorised</th>
                  <th className="p-2.5 border border-gray-300 text-center">Absent</th>
                  <th className="p-2.5 border border-gray-300 text-center">% Rate</th>
                  <th className="p-2.5 border border-gray-300 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-300">
                {classes.map((cls) => {
                  const classStudents = students.filter((s) => s.classGrade === cls);
                  const boys = classStudents.filter((s) => s.gender === 'Male').length;
                  const girls = classStudents.filter((s) => s.gender === 'Female').length;
                  const totalCls = classStudents.length;
                  const classRecords = attendanceRecords.filter((r) => r.classGrade === cls);
                  const presentCls = classRecords.filter((r) => r.status === 'Present' || r.status === 'Late').length;
                  const authCls = classRecords.filter((r) => r.status === 'Authorised Absence').length;
                  const absentCls = classRecords.filter((r) => r.status === 'Absent' || (r.status as any) === 'Sick').length;
                  const rate = totalCls > 0 && classRecords.length > 0 ? Math.round(((presentCls + authCls) / totalCls) * 100) : 0;

                  return (
                    <tr key={cls} className="hover:bg-gray-50 font-medium">
                      <td className="p-2.5 border border-gray-300 font-bold text-gray-900">{cls}</td>
                      <td className="p-2.5 border border-gray-300 text-center font-mono">{boys}</td>
                      <td className="p-2.5 border border-gray-300 text-center font-mono">{girls}</td>
                      <td className="p-2.5 border border-gray-300 text-center font-bold font-mono">{totalCls}</td>
                      <td className="p-2.5 border border-gray-300 text-center font-mono text-emerald-800 font-bold">{presentCls}</td>
                      <td className="p-2.5 border border-gray-300 text-center font-mono text-sky-800 font-bold">{authCls}</td>
                      <td className="p-2.5 border border-gray-300 text-center font-mono text-rose-800 font-bold">{absentCls}</td>
                      <td className="p-2.5 border border-gray-300 text-center font-mono font-bold">{rate}%</td>
                      <td className="p-2.5 border border-gray-300 text-center">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${classRecords.length > 0 ? 'bg-emerald-100 text-emerald-900' : 'bg-gray-100 text-gray-600'}`}>
                          {classRecords.length > 0 ? 'Marked' : 'Pending'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-2 gap-8 pt-6 border-t-2 border-gray-300 text-xs text-gray-800">
            <div>
              <p className="font-bold uppercase mb-1 text-gray-900">VERIFIED BY DEPUTY HEADTEACHER (ACADEMICS):</p>
              <p className="text-gray-600 mb-6">Signature &amp; Date: _______________________</p>
            </div>
            <div className="text-right">
              <p className="font-bold uppercase mb-1 text-gray-900">APPROVED BY HEADTEACHER:</p>
              <p className="text-gray-600 mb-6">Signature &amp; Official Stamp: _______________________</p>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-900 dark:text-white"
              >
                {classes.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => handleExportClassRegister('pdf')} className="px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5" /> PDF
              </button>
              <button onClick={() => handleExportClassRegister('xls')} className="px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold">
                Excel
              </button>
              <button onClick={() => handleExportClassRegister('csv')} className="px-3 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold">
                CSV
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase text-[10px]">
                  <th className="py-2 pr-3">#</th>
                  <th className="py-2 pr-3">Admission #</th>
                  <th className="py-2 pr-3">Student Name</th>
                  {classRegisterData.dates.slice(0, 12).map((d) => (
                    <th key={d} className="py-2 px-1.5 text-center font-mono">{d.slice(5)}</th>
                  ))}
                  <th className="py-2 px-2 text-center text-emerald-500">P</th>
                  <th className="py-2 px-2 text-center text-amber-500">L</th>
                  <th className="py-2 px-2 text-center text-rose-500">A</th>
                  <th className="py-2 px-2 text-center text-sky-500">AA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                {classRegisterData.rows.length === 0 ? (
                  <tr>
                    <td colSpan={16} className="py-8 text-center text-slate-400">
                      No learners or marked sessions recorded for {selectedClass} in {selectedMonth}.
                    </td>
                  </tr>
                ) : (
                  classRegisterData.rows.map((r) => (
                    <tr key={r.studentId}>
                      <td className="py-2.5 pr-3 font-mono text-slate-400">{r.sn}</td>
                      <td className="py-2.5 pr-3 font-mono">{r.admissionNumber}</td>
                      <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-white">{r.fullName}</td>
                      {classRegisterData.dates.slice(0, 12).map((d) => (
                        <td key={d} className="py-2.5 px-1.5 text-center font-mono font-bold">
                          {r.days?.[d] || '-'}
                        </td>
                      ))}
                      <td className="py-2.5 px-2 text-center font-mono text-emerald-500 font-bold">{r.present}</td>
                      <td className="py-2.5 px-2 text-center font-mono text-amber-500 font-bold">{r.late}</td>
                      <td className="py-2.5 px-2 text-center font-mono text-rose-500 font-bold">{r.absent}</td>
                      <td className="py-2.5 px-2 text-center font-mono text-sky-500 font-bold">{r.authorisedAbsence}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
