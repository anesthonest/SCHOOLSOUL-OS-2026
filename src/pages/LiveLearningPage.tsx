import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Video,
  Radio,
  Calendar,
  Clock,
  Users,
  Play,
  Plus,
  Sparkles,
  BookOpen,
  CheckCircle,
  FileText,
  Search,
  Filter,
  Layers,
  Settings,
  Download,
  Award,
  Shield,
  Eye,
} from 'lucide-react';
import type { LiveClass, MediaItem, LiveClassAttendanceRecord } from '../types';
import { liveLearningApi } from '../services/liveLearningApi';
import { useAuth } from '../context/AuthContext';
import { normalizeRole } from '../security/accessControl';
import { getSectorTerminology } from '../services/sectorConfig';
import { DeviceCheckModal } from '../components/live/DeviceCheckModal';
import { VirtualClassroomView } from '../components/live/VirtualClassroomView';
import { CreateLiveClassModal } from '../components/live/CreateLiveClassModal';
import { MediaQualityEngineModal } from '../components/live/MediaQualityEngineModal';
import { LessonReplayModal } from '../components/live/LessonReplayModal';

export const LiveLearningPage: React.FC = () => {
  const { user, activeRole, schoolProfile } = useAuth();
  const terms = getSectorTerminology(schoolProfile);
  const [activeTab, setActiveTab] = useState<'UPCOMING' | 'MY_CLASSES' | 'RECORDINGS' | 'MEDIA_STUDIO' | 'ANALYTICS'>('UPCOMING');
  const [classes, setClasses] = useState<LiveClass[]>([]);
  const [mediaItems, setMediaItems] = useState<MediaItem[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<LiveClassAttendanceRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedSubject, setSelectedSubject] = useState<string>('ALL');
  const [selectedGrade, setSelectedGrade] = useState<string>('ALL');
  const [selectedTeacher, setSelectedTeacher] = useState<string>('ALL');

  // Modals state
  const [selectedClassForJoin, setSelectedClassForJoin] = useState<LiveClass | null>(null);
  const [isLobbyOpen, setIsLobbyOpen] = useState<boolean>(false);
  const [activeLiveSession, setActiveLiveSession] = useState<{
    liveClass: LiveClass;
    roomToken: string;
    settings: { isMuted: boolean; isCameraOff: boolean; quality: string };
  } | null>(null);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [isMediaStudioOpen, setIsMediaStudioOpen] = useState<boolean>(false);
  const [selectedRecordingForReplay, setSelectedRecordingForReplay] = useState<LiveClass | null>(null);
  const [lobbyError, setLobbyError] = useState<string | null>(null);

  const normalizedRole = normalizeRole(activeRole || user?.role || '');
  const schoolId = schoolProfile?.id || (user as any)?.schoolId || 'school-001';
  const isTeacherOrAdmin = [
    'Super Administrator',
    'Administrator',
    'ICT Administrator',
    'School Owner',
    'Headteacher',
    'Deputy Headteacher',
    'Academic Administrator',
    'Department Head',
    'Teacher',
    'Class Teacher',
    'Vice Chancellor',
    'Academic Registrar',
    'Dean',
    'Lecturer',
    'Course Coordinator',
  ].includes(normalizedRole);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [fetchedClasses, fetchedMedia] = await Promise.all([
        liveLearningApi.getLiveClasses(schoolId),
        liveLearningApi.getMediaGallery(schoolId),
      ]);
      setClasses(fetchedClasses);
      setMediaItems(fetchedMedia);
      const liveIds = fetchedClasses.filter((c) => c.status === 'LIVE').map((c) => c.id);
      if (liveIds.length > 0 && typeof (liveLearningApi as any).getClassAttendance === 'function') {
        const attendanceLists = await Promise.all(
          liveIds.slice(0, 5).map((id) => (liveLearningApi as any).getClassAttendance(id, schoolId).catch(() => []))
        );
        setAttendanceRecords(attendanceLists.flat());
      } else {
        setAttendanceRecords([]);
      }
    } catch (err) {
      console.error('Error loading live learning data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [schoolId]);

  const handleStartOrJoinLobby = (cls: LiveClass) => {
    setSelectedClassForJoin(cls);
    setIsLobbyOpen(true);
  };

  const handleConfirmJoinFromLobby = async (settings: { isMuted: boolean; isCameraOff: boolean; quality: string }) => {
    if (!selectedClassForJoin) return;
    try {
      setLobbyError(null);
      // If host and status is SCHEDULED, set to LIVE
      if (isTeacherOrAdmin && selectedClassForJoin.status === 'SCHEDULED') {
        await liveLearningApi.startLiveClass(selectedClassForJoin.id);
      }

      const joinData = await liveLearningApi.joinLiveClass(selectedClassForJoin.id);
      setIsLobbyOpen(false);
      setActiveLiveSession({
        liveClass: joinData.liveClass,
        roomToken: joinData.token,
        settings,
      });
    } catch (err: any) {
      setIsLobbyOpen(false);
      setLobbyError(`Could not enter classroom: ${err?.message || 'Please try again.'}`);
    }
  };

  const handleLeaveClassroom = () => {
    if (activeLiveSession) {
      liveLearningApi.leaveLiveClass(activeLiveSession.liveClass.id);
    }
    setActiveLiveSession(null);
    loadData();
  };

  const availableGrades = Array.from(new Set(classes.map((c) => c.classGrade).filter(Boolean)));
  const availableTeachers = Array.from(new Set(classes.map((c) => c.teacherName).filter(Boolean)));

  // Filter classes
  const filteredClasses = classes.filter((c) => {
    const matchesSearch =
      String(c.title || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      String(c.subject || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      String(c.classGrade || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      String(c.teacherName || '').toLowerCase().includes(searchQuery.toLowerCase());
    const matchesSubject = selectedSubject === 'ALL' || c.subject === selectedSubject;
    const matchesGrade = selectedGrade === 'ALL' || c.classGrade === selectedGrade;
    const matchesTeacher = selectedTeacher === 'ALL' || c.teacherName === selectedTeacher;
    return matchesSearch && matchesSubject && matchesGrade && matchesTeacher;
  });

  const ongoingClasses = filteredClasses.filter((c) => c.status === 'LIVE');
  const upcomingClasses = filteredClasses.filter((c) => c.status === 'SCHEDULED');
  const recordedClasses = filteredClasses.filter((c) => c.status === 'COMPLETED' && c.recordingStatus === 'READY');

  // If in an active live session, render the full virtual classroom
  if (activeLiveSession) {
    return (
      <VirtualClassroomView
        liveClass={activeLiveSession.liveClass}
        roomToken={activeLiveSession.roomToken}
        initialSettings={activeLiveSession.settings}
        onLeaveClass={handleLeaveClassroom}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. Header Banner & Quick Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400">
            <Radio className="w-3.5 h-3.5 text-rose-500" />
            <span>{terms.isHigherEd ? 'Virtual Lecture Hall & Seminar Studio' : 'WebRTC Virtual Classroom'}</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {terms.isHigherEd ? 'Live Lectures & Virtual Seminar Suite' : 'Live Learning & Virtual Classroom'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-2xl leading-relaxed">
            Conduct interactive real-time {terms.isHigherEd ? 'lectures & workshops' : 'video lessons'}, collaborative whiteboards, live polls, Q&amp;A, and media calibration inside {schoolProfile?.schoolName || 'SchoolSoul'}.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsMediaStudioOpen(true)}
            className="min-h-[44px] py-2 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-purple-600 dark:text-purple-400" />
            Media Studio
          </button>

          {isTeacherOrAdmin && (
            <button
              type="button"
              onClick={() => setIsCreateModalOpen(true)}
              className="min-h-[44px] py-2 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {terms.isHigherEd ? 'Schedule Live Lecture' : 'Schedule Live Lesson'}
            </button>
          )}
        </div>
      </div>

      {lobbyError && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center justify-between gap-3">
          <span>{lobbyError}</span>
          <button type="button" onClick={() => setLobbyError(null)} className="text-xs font-bold underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* 2. Key Metrics Bar */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <Radio className="w-5 h-5" />
          </div>
          <div>
            <span className="text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
              {classes.filter((c) => c.status === 'LIVE').length}
            </span>
            <p className="text-xs text-slate-500 dark:text-slate-400">Live Now</p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <span className="text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
              {classes.filter((c) => c.status === 'SCHEDULED').length}
            </span>
            <p className="text-xs text-slate-500 dark:text-slate-400">Upcoming Today</p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
            <Play className="w-5 h-5 fill-current" />
          </div>
          <div>
            <span className="text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
              {classes.filter((c) => c.recordingStatus === 'READY').length}
            </span>
            <p className="text-xs text-slate-500 dark:text-slate-400">Recorded Library</p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <span className="text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
              {attendanceRecords.length}
            </span>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Attending · {mediaItems.length} Media
            </p>
          </div>
        </div>
      </div>

      {/* 3. Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-1 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('UPCOMING')}
          className={`py-3 px-4 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${
            activeTab === 'UPCOMING'
              ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <Calendar className="w-4 h-4" />
          <span>Live & Upcoming Lessons ({ongoingClasses.length + upcomingClasses.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('RECORDINGS')}
          className={`py-3 px-4 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${
            activeTab === 'RECORDINGS'
              ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <Play className="w-4 h-4 fill-current" />
          <span>Recorded Lesson Archives ({recordedClasses.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('MEDIA_STUDIO')}
          className={`py-3 px-4 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${
            activeTab === 'MEDIA_STUDIO'
              ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>Media Quality Studio ({mediaItems.length})</span>
        </button>
      </div>

      {/* 4. Search and Filters */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto flex-1">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${terms.isHigherEd ? 'lectures' : 'lessons'}, ${terms.unitSingular.toLowerCase()}, ${terms.educatorSingular.toLowerCase()}...`}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-xs outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <select
            value={selectedGrade}
            onChange={(e) => setSelectedGrade(e.target.value)}
            className="px-3 py-2.5 rounded-xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-xs font-semibold"
          >
            <option value="ALL">All {terms.cohortPlural}</option>
            {availableGrades.map((grade) => (
              <option key={grade} value={grade}>{grade}</option>
            ))}
          </select>

          <select
            value={selectedTeacher}
            onChange={(e) => setSelectedTeacher(e.target.value)}
            className="px-3 py-2.5 rounded-xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-xs font-semibold"
          >
            <option value="ALL">All {terms.educatorPlural}</option>
            {availableTeachers.map((teacher) => (
              <option key={teacher} value={teacher}>{teacher}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto pb-1">
          {['ALL', 'Physics', 'Mathematics', 'Biology', 'Chemistry', 'English Language'].map((subj) => (
            <button
              key={subj}
              type="button"
              onClick={() => setSelectedSubject(subj)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors border cursor-pointer ${
                selectedSubject === subj
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-transparent'
                  : 'bg-white dark:bg-[#0b1429] text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {subj}
            </button>
          ))}
        </div>
      </div>

      {/* 5. TAB 1: LIVE & UPCOMING LESSONS */}
      {activeTab === 'UPCOMING' && (
        <div className="space-y-6">
          {/* Ongoing Live Lessons Section */}
          {ongoingClasses.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-rose-500" />
                <h2 className="text-sm font-bold text-rose-600 dark:text-rose-400">
                  Broadcasting Live Right Now
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {ongoingClasses.map((cls) => (
                  <div
                    key={cls.id}
                    className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-rose-300 dark:border-rose-500/40 flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-rose-600 dark:text-rose-400">
                          Live Session
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {cls.classGrade} ({cls.stream || 'All'})
                        </span>
                      </div>

                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {cls.title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                        {cls.description}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center font-bold text-[10px]">
                            {cls.teacherName.charAt(0)}
                          </div>
                          <span>{cls.teacherName}</span>
                        </div>
                        <span className="font-semibold text-blue-600 dark:text-blue-400">
                          {cls.subject}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleStartOrJoinLobby(cls)}
                        className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <Video className="w-4 h-4" />
                        Enter Live Classroom
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Scheduled Upcoming Lessons Grid */}
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-slate-700 dark:text-slate-300">
              Scheduled Lessons
            </h2>

            {upcomingClasses.length === 0 ? (
              <div className="p-8 text-center bg-white dark:bg-[#0b1429] rounded-2xl border border-slate-200 dark:border-slate-800 text-slate-400">
                <Calendar className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  No upcoming lessons scheduled
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  Teachers can schedule interactive live lessons anytime.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {upcomingClasses.map((cls) => (
                  <div
                    key={cls.id}
                    className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 transition-colors flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-blue-600 dark:text-blue-400">
                          {cls.classType.replace(/_/g, ' ')}
                        </span>
                        <span className="font-medium text-slate-500 dark:text-slate-400">
                          {cls.classGrade} {cls.stream ? `(${cls.stream})` : ''}
                        </span>
                      </div>

                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {cls.title}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                        {cls.description}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-blue-600" />
                          <span>
                            {cls.startTime} - {cls.endTime}
                          </span>
                        </div>
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          {cls.subject}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleStartOrJoinLobby(cls)}
                        className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all"
                      >
                        <Video className="w-4 h-4" />
                        {isTeacherOrAdmin ? 'Start / Host Lesson' : 'Enter Lobby'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 6. TAB 2: RECORDED LESSON ARCHIVES */}
      {activeTab === 'RECORDINGS' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {recordedClasses.map((cls) => (
              <div
                key={cls.id}
                className="rounded-2xl overflow-hidden bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 flex flex-col justify-between"
              >
                <div className="relative aspect-video bg-slate-100 dark:bg-slate-950 flex items-center justify-center group">
                  {cls.recordingThumbnail && !cls.recordingThumbnail.includes('unsplash.com') ? (
                    <img
                      src={cls.recordingThumbnail}
                      alt={cls.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-slate-100 dark:bg-slate-900 text-slate-500 dark:text-slate-400 gap-1.5">
                      <Video className="w-8 h-8 opacity-60" />
                      <span className="text-[11px] font-semibold">{cls.subject}</span>
                    </div>
                  )}
                  <div className="absolute inset-0 bg-slate-950/35 flex items-center justify-center">
                    <button
                      type="button"
                      onClick={() => setSelectedRecordingForReplay(cls)}
                      className="w-12 h-12 rounded-full bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center shadow-lg transition-colors cursor-pointer"
                    >
                      <Play className="w-5 h-5 fill-white translate-x-0.5" />
                    </button>
                  </div>
                  <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/80 text-[11px] font-mono tabular-nums text-white">
                    {Math.floor((cls.recordingDurationSeconds || 3600) / 60)} min
                  </div>
                </div>

                <div className="p-4 space-y-3">
                  <div>
                    <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
                      {cls.subject} · {cls.classGrade}
                    </span>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                      {cls.title}
                    </h3>
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span>Delivered by {cls.teacherName}</span>
                    <button
                      type="button"
                      onClick={() => setSelectedRecordingForReplay(cls)}
                      className="font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Watch Replay
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 7. TAB 3: MEDIA QUALITY STUDIO & GALLERY */}
      {activeTab === 'MEDIA_STUDIO' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                School Calibrated Media Gallery
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Media processed via SchoolSoul Quality Engine with lighting normalization and aspect ratio calibration
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsMediaStudioOpen(true)}
              className="py-2.5 px-4 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              Calibrate New Photo / Video
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {mediaItems.map((m) => {
              const rawMediaUrl = m.optimizedUrl || m.originalUrl;
              const safeMediaUrl = rawMediaUrl && !rawMediaUrl.includes('unsplash.com') ? rawMediaUrl : '';
              return (
                <div
                  key={m.id}
                  className="rounded-2xl overflow-hidden bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 flex flex-col justify-between"
                >
                  <div className="relative aspect-video bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
                    {safeMediaUrl ? (
                      <img
                        src={safeMediaUrl}
                        alt={m.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 gap-1">
                        <BookOpen className="w-8 h-8 opacity-50" />
                        <span className="text-xs font-medium">{m.processingProfile}</span>
                      </div>
                    )}
                    <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-slate-900/80 text-white text-[10px] font-mono tabular-nums">
                      {m.aspectRatio}
                    </div>
                  </div>

                  <div className="p-4 space-y-2">
                    <div className="text-[11px] font-medium text-purple-600 dark:text-purple-400">
                      Profile: {m.processingProfile}
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {m.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                      {m.description}
                    </p>

                    <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <span>Uploaded by {m.uploadedByUserName}</span>
                      <a
                        href={m.originalUrl}
                        target="_blank"
                        rel="noreferrer"
                        download
                        className="font-semibold text-purple-600 dark:text-purple-400 hover:underline"
                      >
                        Download Master
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 8. MODALS INTEGRATION */}
      {selectedClassForJoin && (
        <DeviceCheckModal
          isOpen={isLobbyOpen}
          onClose={() => setIsLobbyOpen(false)}
          liveClass={selectedClassForJoin}
          onJoinRoom={handleConfirmJoinFromLobby}
        />
      )}

      <CreateLiveClassModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onClassCreated={(newClass) => {
          setClasses((prev) => [newClass, ...prev]);
        }}
      />

      <MediaQualityEngineModal
        isOpen={isMediaStudioOpen}
        onClose={() => setIsMediaStudioOpen(false)}
        onMediaSaved={(newMedia) => {
          setMediaItems((prev) => [newMedia, ...prev]);
        }}
      />

      {selectedRecordingForReplay && (
        <LessonReplayModal
          isOpen={Boolean(selectedRecordingForReplay)}
          onClose={() => setSelectedRecordingForReplay(null)}
          liveClass={selectedRecordingForReplay}
        />
      )}
    </div>
  );
};
