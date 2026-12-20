import React, { useState, useEffect } from 'react';
import {
  Users,
  Search,
  Plus,
  Mail,
  Phone,
  Edit,
  XCircle,
  AlertCircle,
  UserPlus,
  Briefcase,
  ShieldAlert,
  Calendar,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import {
  fetchStaffDirectory,
  createStaffProfile,
  updateStaffProfile,
  fetchStaffResponsibilities,
  assignStaffResponsibility,
  updateStaffResponsibility,
  endStaffResponsibility,
  fetchMyStaffDashboard,
} from '../services/staffApi';
import { v7Api } from '../services/v7Api';
import { exportTableToPDF, exportToExcelXLS, exportToCSV } from '../utils/exportUtils';
import { useAuth } from '../context/AuthContext';
import type { StaffResponsibility } from '../types';

export const StaffHrManagementPage: React.FC = () => {
  const { schoolProfile } = useAuth();
  const [activeTab, setActiveTab] = useState<'directory' | 'my-dashboard'>('directory');
  const [profiles, setProfiles] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [departmentFilter, setDepartmentFilter] = useState<string>('ALL');
  const [selectedStaff, setSelectedStaff] = useState<any | null>(null);
  const [responsibilities, setResponsibilities] = useState<StaffResponsibility[]>([]);
  const [myDashboard, setMyDashboard] = useState<any>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Add/Edit Staff Modal
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string>('');

  const [formData, setFormData] = useState({
    staffNumber: '',
    fullName: '',
    email: '',
    phone: '+256 ',
    department: 'Sciences',
    designation: 'Subject Teacher',
    employmentStatus: 'Active',
    qualifications: 'B.Ed (Hons)',
    joiningDate: new Date().toISOString().split('T')[0],
    supervisorName: '',
  });

  // Assign / Edit Responsibility Modal
  const [showRespModal, setShowRespModal] = useState(false);
  const [editingRespId, setEditingRespId] = useState<string | null>(null);
  const [respForm, setRespForm] = useState({
    responsibilityType: 'Class Teacher' as StaffResponsibility['responsibilityType'],
    title: '',
    classGrade: '',
    stream: '',
    subjectName: '',
    startDate: new Date().toISOString().split('T')[0],
    notes: '',
  });
  const [savingResp, setSavingResp] = useState(false);

  useEffect(() => {
    loadStaff();
    loadMyOperationalDashboard();
  }, []);

  useEffect(() => {
    if (selectedStaff?.id) {
      loadResponsibilities(selectedStaff.id);
    } else {
      setResponsibilities([]);
    }
  }, [selectedStaff?.id]);

  const loadStaff = async () => {
    setLoading(true);
    try {
      const serverStaff = await fetchStaffDirectory().catch(() => null);
      const list = Array.isArray(serverStaff) ? serverStaff : await v7Api.getStaffProfiles().catch(() => []);
      setProfiles(list);
      if (list.length > 0) {
        setSelectedStaff((prev: any) => (prev ? list.find((d: any) => d.id === prev.id) || list[0] : list[0]));
      } else {
        setSelectedStaff(null);
      }
    } catch (err) {
      console.error('Failed to load staff profiles:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadResponsibilities = async (staffId: string) => {
    try {
      const list = await fetchStaffResponsibilities(staffId);
      setResponsibilities(Array.isArray(list) ? list : []);
    } catch {
      setResponsibilities([]);
    }
  };

  const loadMyOperationalDashboard = async () => {
    try {
      const data = await fetchMyStaffDashboard();
      setMyDashboard(data);
    } catch {
      setMyDashboard(null);
    }
  };

  const handleOpenAddModal = () => {
    setEditingStaffId(null);
    setFormError('');
    setFormData({
      staffNumber: '',
      fullName: '',
      email: '',
      phone: '+256 ',
      department: 'Sciences',
      designation: 'Subject Teacher',
      employmentStatus: 'Active',
      qualifications: 'B.Ed (Hons)',
      joiningDate: new Date().toISOString().split('T')[0],
      supervisorName: '',
    });
    setShowAddModal(true);
  };

  const handleOpenEditModal = (staff: any) => {
    setEditingStaffId(staff.id);
    setFormError('');
    setFormData({
      staffNumber: staff.staffNumber || staff.staffCode || '',
      fullName: staff.fullName || '',
      email: staff.email || '',
      phone: staff.phone || staff.phoneNumber || '',
      department: staff.department || 'Sciences',
      designation: staff.designation || '',
      employmentStatus: staff.employmentStatus || staff.status || 'Active',
      qualifications: Array.isArray(staff.qualifications)
        ? staff.qualifications.join(', ')
        : staff.qualifications || staff.qualification || '',
      joiningDate: staff.joiningDate || staff.contractStartDate || new Date().toISOString().split('T')[0],
      supervisorName: staff.supervisorName || '',
    });
    setShowAddModal(true);
  };

  const handleSubmitStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!formData.fullName.trim() || !formData.department.trim() || !formData.designation.trim()) {
      setFormError('Full legal name, department, and designation are required.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        staffNumber: formData.staffNumber.trim() || undefined,
        fullName: formData.fullName.trim(),
        email: formData.email.trim(),
        phone: formData.phone.trim(),
        department: formData.department.trim(),
        designation: formData.designation.trim(),
        employmentStatus: formData.employmentStatus,
        qualifications: formData.qualifications.trim(),
        joiningDate: formData.joiningDate,
        supervisorName: formData.supervisorName.trim(),
      };

      const saved = editingStaffId
        ? await updateStaffProfile(editingStaffId, payload)
        : await createStaffProfile(payload);

      setShowAddModal(false);
      setNotice({
        type: 'success',
        text: `${editingStaffId ? 'Updated' : 'Created'} HR profile for ${saved.fullName} (${saved.staffNumber}). Login access remains decoupled.`,
      });
      await loadStaff();
      setSelectedStaff(saved);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save staff HR profile.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenAssignRespModal = () => {
    setEditingRespId(null);
    setRespForm({
      responsibilityType: 'Class Teacher',
      title: '',
      classGrade: '',
      stream: '',
      subjectName: '',
      startDate: new Date().toISOString().split('T')[0],
      notes: '',
    });
    setShowRespModal(true);
  };

  const handleOpenEditRespModal = (r: StaffResponsibility) => {
    setEditingRespId(r.id);
    setRespForm({
      responsibilityType: r.responsibilityType,
      title: r.title || '',
      classGrade: r.classGrade || '',
      stream: r.stream || '',
      subjectName: r.subjectName || '',
      startDate: r.startDate || new Date().toISOString().split('T')[0],
      notes: r.notes || '',
    });
    setShowRespModal(true);
  };

  const handleAssignResponsibility = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStaff || !respForm.title.trim()) return;
    setSavingResp(true);
    setNotice(null);
    try {
      if (editingRespId) {
        await updateStaffResponsibility(editingRespId, respForm);
        setNotice({ type: 'success', text: `Updated responsibility for ${selectedStaff.fullName}.` });
      } else {
        await assignStaffResponsibility(selectedStaff.id, respForm);
        setNotice({ type: 'success', text: `Assigned responsibility to ${selectedStaff.fullName}.` });
      }
      setShowRespModal(false);
      setEditingRespId(null);
      setRespForm({
        responsibilityType: 'Class Teacher',
        title: '',
        classGrade: '',
        stream: '',
        subjectName: '',
        startDate: new Date().toISOString().split('T')[0],
        notes: '',
      });
      await loadResponsibilities(selectedStaff.id);
      await loadStaff();
      await loadMyOperationalDashboard();
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Failed to save responsibility.' });
    } finally {
      setSavingResp(false);
    }
  };

  const handleEndResponsibility = async (respId: string) => {
    if (!selectedStaff) return;
    setNotice(null);
    try {
      await endStaffResponsibility(respId);
      setNotice({ type: 'success', text: 'Responsibility ended and preserved in staff history.' });
      await loadResponsibilities(selectedStaff.id);
      await loadStaff();
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Unable to end responsibility.' });
    }
  };

  const filtered = profiles.filter((s) => {
    const q = searchQuery.toLowerCase();
    const num = String(s.staffNumber || s.staffCode || '').toLowerCase();
    const matchesSearch =
      String(s.fullName || '').toLowerCase().includes(q) ||
      num.includes(q) ||
      String(s.designation || '').toLowerCase().includes(q) ||
      String(s.email || '').toLowerCase().includes(q);
    const matchesDept = departmentFilter === 'ALL' || s.department === departmentFilter;
    return matchesSearch && matchesDept;
  });

  const handleExport = async (fmt: 'pdf' | 'xls' | 'csv') => {
    const schoolName = schoolProfile?.schoolName || 'SchoolSoul Institution';
    const cols = [
      { key: 'staffNumber', label: 'Staff #' },
      { key: 'fullName', label: 'Full Name' },
      { key: 'department', label: 'Department' },
      { key: 'designation', label: 'Designation' },
      { key: 'employmentStatus', label: 'Status' },
      { key: 'phone', label: 'Phone' },
      { key: 'email', label: 'Email' },
    ];
    const rows = filtered.map((s) => ({
      ...s,
      staffNumber: s.staffNumber || s.staffCode || '-',
      employmentStatus: s.employmentStatus || s.status || 'Active',
      phone: s.phone || s.phoneNumber || '-',
    }));
    const stamp = new Date().toISOString().slice(0, 10);
    if (fmt === 'csv') exportToCSV(`staff-directory-${stamp}`, cols, rows);
    else if (fmt === 'xls') exportToExcelXLS(`staff-directory-${stamp}`, 'Staff HR Directory', schoolName, cols, rows);
    else {
      await exportTableToPDF(`staff-directory-${stamp}`, {
        title: 'Staff & Responsibilities Directory',
        subtitle: `Filter: ${departmentFilter}`,
        schoolName,
        columns: cols,
        rows,
      });
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 rounded-2xl shadow-xs flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 font-bold text-xs uppercase tracking-wider mb-1">
            <Users className="w-4 h-4" />
            <span>Staff HR, Responsibilities &amp; Operational Workspace</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">Staff HR Management</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl mt-1">
            Employee master records, class/subject duty assignments, and staff operational dashboards — decoupled from login credentials and system admin privileges.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setActiveTab('directory')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold ${
              activeTab === 'directory' ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            HR Directory ({profiles.length})
          </button>
          <button
            onClick={() => setActiveTab('my-dashboard')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold ${
              activeTab === 'my-dashboard' ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            My Operational Dashboard
          </button>
          <button
            onClick={handleOpenAddModal}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Register Staff HR Profile
          </button>
        </div>
      </div>

      {/* Decoupling Notice */}
      <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-slate-900 border border-blue-200 dark:border-blue-500/30 text-xs text-blue-900 dark:text-slate-200 flex items-center gap-2.5">
        <ShieldAlert className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
        <span>
          <strong>Privilege Isolation Active:</strong> Staff HR profiles and school duties do not grant login accounts or system admin permissions. Manage login accounts separately in User Management.
        </span>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
            notice.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-700 text-rose-900 dark:text-rose-200'
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} className="font-bold">
            &times;
          </button>
        </div>
      )}

      {activeTab === 'my-dashboard' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Briefcase className="w-5 h-5 text-blue-500" /> My Assigned Duties &amp; Classes
            </h2>
            {myDashboard?.responsibilities?.length ? (
              <div className="space-y-2.5">
                {myDashboard.responsibilities.map((r: StaffResponsibility) => (
                  <div key={r.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">{r.title}</div>
                      <div className="text-slate-500 dark:text-slate-400">
                        {r.responsibilityType} {r.classGrade ? `• ${r.classGrade}` : ''} {r.subjectName ? `• ${r.subjectName}` : ''}
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-emerald-500 font-bold">Since {r.startDate}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-6 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                No active duties linked to your HR record yet.
              </div>
            )}

            <div className="grid grid-cols-2 gap-4 pt-2">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-400 font-bold uppercase">Pending Mark Sheets</div>
                <div className="text-2xl font-black text-blue-500 mt-1 font-mono">
                  {myDashboard?.pendingTasks?.draftOrSubmittedMarkSheets ?? 0}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-400 font-bold uppercase">Pending Attendance Corrections</div>
                <div className="text-2xl font-black text-amber-500 mt-1 font-mono">
                  {myDashboard?.pendingTasks?.pendingAttendanceCorrections ?? 0}
                </div>
              </div>
            </div>
          </div>

          <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Clock className="w-5 h-5 text-emerald-500" /> My Timetable Slots
            </h2>
            {myDashboard?.timetableSlots?.length ? (
              <div className="space-y-2">
                {myDashboard.timetableSlots.slice(0, 8).map((slot: any) => (
                  <div key={slot.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
                    <div className="font-bold text-slate-900 dark:text-white">{slot.subjectName || slot.subject}</div>
                    <div className="text-slate-500">{slot.dayOfWeek} &bull; {slot.startTime}-{slot.endTime} &bull; {slot.classGrade}</div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">No timetable periods assigned yet.</p>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Directory List */}
          <div className="lg:col-span-5 space-y-4">
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 shadow-xs">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search staff number, name, designation..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white pl-9 pr-4 py-2 rounded-xl"
                />
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={departmentFilter}
                  onChange={(e) => setDepartmentFilter(e.target.value)}
                  className="flex-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 p-2 rounded-xl"
                >
                  <option value="ALL">All Departments</option>
                  <option value="Sciences">Sciences</option>
                  <option value="Humanities">Humanities</option>
                  <option value="Mathematics">Mathematics</option>
                  <option value="Languages">Languages</option>
                  <option value="Administration">Administration</option>
                  <option value="Finance">Finance</option>
                  <option value="ICT & Technical">ICT &amp; Technical</option>
                  <option value="Student Affairs">Student Affairs</option>
                </select>
                <button onClick={() => handleExport('pdf')} className="px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                  <Download className="w-3.5 h-3.5" /> PDF
                </button>
                <button onClick={() => handleExport('xls')} className="px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                  <FileSpreadsheet className="w-3.5 h-3.5" /> XLS
                </button>
              </div>
            </div>

            <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
              {loading ? (
                <div className="p-8 text-center text-slate-400 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
                  Loading staff directory...
                </div>
              ) : filtered.length === 0 ? (
                <div className="p-8 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
                  <Users className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="text-xs text-slate-500">No staff HR profiles match criteria.</p>
                </div>
              ) : (
                filtered.map((s) => {
                  const isSelected = selectedStaff?.id === s.id;
                  const statusLabel = s.employmentStatus || s.status || 'Active';
                  return (
                    <div
                      key={s.id}
                      onClick={() => setSelectedStaff(s)}
                      className={`p-4 rounded-xl border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-500 shadow-xs'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex justify-between items-start">
                        <div>
                          <span className="text-[10px] font-mono font-bold text-blue-600 dark:text-blue-400">
                            {s.staffNumber || s.staffCode}
                          </span>
                          <h3 className="font-bold text-sm text-slate-900 dark:text-white">{s.fullName}</h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {s.designation} &bull; {s.department}
                          </p>
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                            statusLabel === 'Active'
                              ? 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/20'
                              : 'bg-amber-500/10 text-amber-600 border border-amber-500/20'
                          }`}
                        >
                          {statusLabel}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Detail & Responsibilities */}
          <div className="lg:col-span-7">
            {selectedStaff ? (
              <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-6 shadow-xs">
                <div className="flex justify-between items-start border-b border-slate-200 dark:border-slate-800 pb-4">
                  <div>
                    <span className="text-xs font-mono font-bold text-blue-600 dark:text-blue-400">
                      {selectedStaff.staffNumber || selectedStaff.staffCode}
                    </span>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">{selectedStaff.fullName}</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {selectedStaff.designation} &bull; {selectedStaff.department}
                    </p>
                  </div>

                  <button
                    onClick={() => handleOpenEditModal(selectedStaff)}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold flex items-center gap-1"
                  >
                    <Edit className="w-3.5 h-3.5" /> Edit HR Profile
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800">
                  <div>
                    <span className="text-slate-400 text-[10px] uppercase font-bold block">Email</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1 mt-0.5 truncate">
                      <Mail className="w-3 h-3 text-blue-500 shrink-0" /> {selectedStaff.email || 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[10px] uppercase font-bold block">Phone</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1 mt-0.5 font-mono">
                      <Phone className="w-3 h-3 text-emerald-500 shrink-0" /> {selectedStaff.phone || selectedStaff.phoneNumber || 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[10px] uppercase font-bold block">Joining Date</span>
                    <span className="font-mono text-slate-800 dark:text-slate-200 flex items-center gap-1 mt-0.5">
                      <Calendar className="w-3 h-3 text-indigo-500 shrink-0" /> {selectedStaff.joiningDate || 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[10px] uppercase font-bold block">Qualifications</span>
                    <span className="font-medium text-purple-600 dark:text-purple-300 mt-0.5 block">
                      {Array.isArray(selectedStaff.qualifications)
                        ? selectedStaff.qualifications.join(', ')
                        : selectedStaff.qualifications || selectedStaff.qualification || 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[10px] uppercase font-bold block">Supervisor</span>
                    <span className="text-slate-800 dark:text-slate-200 mt-0.5 block">
                      {selectedStaff.supervisorName || 'Headteacher'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[10px] uppercase font-bold block">Status</span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold mt-0.5 block">
                      {selectedStaff.employmentStatus || selectedStaff.status || 'Active'}
                    </span>
                  </div>
                </div>

                {/* Staff Responsibilities & Duties */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Briefcase className="w-4 h-4 text-blue-500" /> Assigned Responsibilities &amp; Duties ({responsibilities.length})
                    </h3>
                    <button
                      onClick={handleOpenAssignRespModal}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> Assign Duty
                    </button>
                  </div>

                  {responsibilities.length === 0 ? (
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                      No responsibilities assigned yet. Assign a class teacher duty, subject allocation, or supervision role.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {responsibilities.map((r) => (
                        <div
                          key={r.id}
                          className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900 dark:text-white">{r.title}</span>
                              <span className="px-2 py-0.5 rounded bg-blue-500/10 text-blue-500 text-[10px] font-bold">
                                {r.responsibilityType}
                              </span>
                            </div>
                            <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                              {r.classGrade ? `${r.classGrade}${r.stream ? ` (${r.stream})` : ''} • ` : ''}
                              {r.subjectName ? `${r.subjectName} • ` : ''}
                              Started {r.startDate} {r.endDate ? `• Ended ${r.endDate}` : ''}
                            </div>
                          </div>
                          {r.isActive !== false ? (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                onClick={() => handleOpenEditRespModal(r)}
                                className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-blue-100 text-blue-700 dark:text-blue-400 text-[11px] font-bold flex items-center gap-1"
                              >
                                <Edit className="w-3 h-3" /> Edit
                              </button>
                              <button
                                onClick={() => handleEndResponsibility(r.id)}
                                className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-rose-100 text-rose-600 dark:text-rose-400 text-[11px] font-bold"
                              >
                                End Duty
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400 font-mono flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> Ended
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-12 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl text-slate-400 space-y-3">
                <Users className="w-10 h-10 mx-auto opacity-50" />
                <p className="text-xs">Select a staff HR profile to inspect details and responsibilities.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Staff Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-blue-600" />
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  {editingStaffId ? 'Edit Staff HR Profile' : 'Register Staff HR Profile'}
                </h3>
              </div>
              <button onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-slate-600">
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitStaff} className="p-6 space-y-4 overflow-y-auto text-xs">
              {formError && (
                <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-600 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" /> {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Full Legal Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.fullName}
                    onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Staff Number (Auto if blank)</label>
                  <input
                    type="text"
                    value={formData.staffNumber}
                    onChange={(e) => setFormData({ ...formData, staffNumber: e.target.value })}
                    placeholder="e.g. STF-0012"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Department *</label>
                  <select
                    value={formData.department}
                    onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  >
                    <option value="Sciences">Sciences</option>
                    <option value="Humanities">Humanities</option>
                    <option value="Mathematics">Mathematics</option>
                    <option value="Languages">Languages</option>
                    <option value="Administration">Administration</option>
                    <option value="Finance">Finance</option>
                    <option value="ICT & Technical">ICT &amp; Technical</option>
                    <option value="Student Affairs">Student Affairs</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Designation *</label>
                  <input
                    type="text"
                    required
                    value={formData.designation}
                    onChange={(e) => setFormData({ ...formData, designation: e.target.value })}
                    placeholder="e.g. Senior Biology Teacher"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Phone</label>
                  <input
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Email</label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Employment Status</label>
                  <select
                    value={formData.employmentStatus}
                    onChange={(e) => setFormData({ ...formData, employmentStatus: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  >
                    <option value="Active">Active</option>
                    <option value="On Leave">On Leave</option>
                    <option value="Contract">Contract</option>
                    <option value="Suspended">Suspended</option>
                    <option value="Former">Former</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Joining Date</label>
                  <input
                    type="date"
                    value={formData.joiningDate}
                    onChange={(e) => setFormData({ ...formData, joiningDate: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Qualifications</label>
                  <input
                    type="text"
                    value={formData.qualifications}
                    onChange={(e) => setFormData({ ...formData, qualifications: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setShowAddModal(false)} className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold disabled:opacity-50">
                  {submitting ? 'Saving...' : editingStaffId ? 'Update HR Profile' : 'Create HR Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assign / Edit Responsibility Modal */}
      {showRespModal && selectedStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4">
          <form
            onSubmit={handleAssignResponsibility}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {editingRespId
                ? `Edit Responsibility for ${selectedStaff.fullName}`
                : `Assign Responsibility to ${selectedStaff.fullName}`}
            </h3>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Responsibility Type</label>
              <select
                value={respForm.responsibilityType}
                onChange={(e) => setRespForm({ ...respForm, responsibilityType: e.target.value as any })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              >
                <option value="Class Teacher">Class Teacher</option>
                <option value="Subject Assignment">Subject Assignment</option>
                <option value="Department Head">Department Head</option>
                <option value="Duty Roster">Duty Roster</option>
                <option value="Boarding Patron">Boarding Patron</option>
                <option value="Exam Coordinator">Exam Coordinator</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Duty Title *</label>
              <input
                type="text"
                required
                value={respForm.title}
                onChange={(e) => setRespForm({ ...respForm, title: e.target.value })}
                placeholder="e.g. Senior 5 Science Class Teacher"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Class (Optional)</label>
                <input
                  type="text"
                  value={respForm.classGrade}
                  onChange={(e) => setRespForm({ ...respForm, classGrade: e.target.value })}
                  placeholder="e.g. Senior 5"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Subject (Optional)</label>
                <input
                  type="text"
                  value={respForm.subjectName}
                  onChange={(e) => setRespForm({ ...respForm, subjectName: e.target.value })}
                  placeholder="e.g. Physics"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowRespModal(false);
                  setEditingRespId(null);
                }}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold"
              >
                Cancel
              </button>
              <button type="submit" disabled={savingResp} className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold disabled:opacity-50">
                {savingResp ? 'Saving...' : editingRespId ? 'Save Changes' : 'Assign Responsibility'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
