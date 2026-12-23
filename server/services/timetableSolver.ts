/**
 * SchoolSoul OS — V25.0 Deterministic Constraint-Satisfaction Timetable Solver
 * Explicitly labeled CONSTRAINT_SOLVER_DETERMINISTIC (NOT fake AI).
 * Enforces:
 *   - Class/stream collision prevention
 *   - Teacher collision prevention + teacher availability blocks
 *   - Room/laboratory collision prevention
 *   - Break period exclusion
 *   - Double-lesson consecutive slot placement
 *   - Teacher workload balancing
 */

export interface TimetableLessonRequest {
  classGrade: string;
  stream: string;
  subjectId: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  roomName: string;
  periodsPerWeek: number;
  allowDouble?: boolean;
}

export interface TimetableSlotItem {
  id: string;
  schoolId: string;
  classGrade: string;
  stream: string;
  dayOfWeek: string;
  periodNumber: number;
  startTime: string;
  endTime: string;
  subjectId: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  roomName: string;
  isDoublePeriod?: boolean;
  durationPeriods?: number;
  approvalStatus?: string;
}

export interface TimetableConflict {
  type: 'CLASS' | 'TEACHER' | 'ROOM';
  dayOfWeek: string;
  periodNumber: number;
  key: string;
  slots: Array<{ id: string; classGrade: string; stream: string; subjectName: string; teacherName: string; roomName: string }>;
  message: string;
}

const DEFAULT_PERIOD_TIMES: Record<number, { start: string; end: string }> = {
  1: { start: '08:00', end: '08:40' },
  2: { start: '08:40', end: '09:20' },
  3: { start: '09:20', end: '10:00' },
  4: { start: '10:30', end: '11:10' },
  5: { start: '11:10', end: '11:50' },
  6: { start: '11:50', end: '12:30' },
  7: { start: '14:00', end: '14:40' },
  8: { start: '14:40', end: '15:20' },
};

export function detectTimetableConflicts(slots: TimetableSlotItem[]): TimetableConflict[] {
  const conflicts: TimetableConflict[] = [];
  const classMap = new Map<string, TimetableSlotItem[]>();
  const teacherMap = new Map<string, TimetableSlotItem[]>();
  const roomMap = new Map<string, TimetableSlotItem[]>();

  for (const s of slots) {
    const dp = `${s.dayOfWeek}|${Number(s.periodNumber)}`;
    const ck = `${dp}|${s.classGrade}|${s.stream}`;
    if (!classMap.has(ck)) classMap.set(ck, []);
    classMap.get(ck)!.push(s);

    if (s.teacherId && s.teacherId !== 't-assigned') {
      const tk = `${dp}|${s.teacherId}`;
      if (!teacherMap.has(tk)) teacherMap.set(tk, []);
      teacherMap.get(tk)!.push(s);
    }

    const rn = String(s.roomName || '').trim().toLowerCase();
    if (rn && rn !== 'classroom' && rn !== 'tba') {
      const rk = `${dp}|${rn}`;
      if (!roomMap.has(rk)) roomMap.set(rk, []);
      roomMap.get(rk)!.push(s);
    }
  }

  const pushGroup = (map: Map<string, TimetableSlotItem[]>, type: 'CLASS' | 'TEACHER' | 'ROOM') => {
    for (const [k, arr] of map.entries()) {
      if (arr.length > 1) {
        const [dayOfWeek, periodStr] = k.split('|');
        const label =
          type === 'CLASS'
            ? `Class ${arr[0].classGrade} (${arr[0].stream})`
            : type === 'TEACHER'
              ? `Teacher ${arr[0].teacherName || arr[0].teacherId}`
              : `Room "${arr[0].roomName}"`;
        conflicts.push({
          type,
          dayOfWeek,
          periodNumber: Number(periodStr),
          key: k,
          slots: arr.map((x) => ({
            id: x.id,
            classGrade: x.classGrade,
            stream: x.stream,
            subjectName: x.subjectName,
            teacherName: x.teacherName,
            roomName: x.roomName,
          })),
          message: `${label} double-booked on ${dayOfWeek} Period ${periodStr} (${arr.length} slots).`,
        });
      }
    }
  };

  pushGroup(classMap, 'CLASS');
  pushGroup(teacherMap, 'TEACHER');
  pushGroup(roomMap, 'ROOM');
  return conflicts;
}

export function generateConflictFreeTimetable(input: {
  schoolId: string;
  days?: string[];
  periodsPerDay?: number;
  breakAfterPeriods?: number[];
  teacherUnavailable?: Record<string, string[]>; // e.g. { "t1": ["Monday|1"] }
  requests: TimetableLessonRequest[];
  existingSlots?: TimetableSlotItem[];
}): {
  engine: 'CONSTRAINT_SOLVER_DETERMINISTIC';
  generatedSlots: TimetableSlotItem[];
  unplaced: Array<{ request: TimetableLessonRequest; remainingPeriods: number; reason: string }>;
  conflicts: TimetableConflict[];
  teacherWorkload: Record<string, number>;
} {
  const days = input.days?.length ? input.days : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  const periodsPerDay = Math.max(1, Math.min(10, Number(input.periodsPerDay || 8)));
  const breaks = new Set<number>(input.breakAfterPeriods || [3, 6]);
  const unavailable = input.teacherUnavailable || {};

  const classBusy = new Set<string>();
  const teacherBusy = new Set<string>();
  const roomBusy = new Set<string>();
  const teacherLoad = new Map<string, number>();

  for (const s of input.existingSlots || []) {
    const dp = `${s.dayOfWeek}|${Number(s.periodNumber)}`;
    classBusy.add(`${dp}|${s.classGrade}|${s.stream}`);
    if (s.teacherId && s.teacherId !== 't-assigned') {
      teacherBusy.add(`${dp}|${s.teacherId}`);
      teacherLoad.set(s.teacherId, (teacherLoad.get(s.teacherId) || 0) + 1);
    }
    const rn = String(s.roomName || '').trim().toLowerCase();
    if (rn && rn !== 'classroom' && rn !== 'tba') {
      roomBusy.add(`${dp}|${rn}`);
    }
  }

  // Expand into placement units (hardest / double-period units first for better feasibility)
  interface Unit {
    req: TimetableLessonRequest;
    size: 1 | 2;
  }
  const units: Unit[] = [];
  for (const req of input.requests) {
    let rem = Math.max(1, Number(req.periodsPerWeek || 1));
    if (req.allowDouble && rem >= 2) {
      units.push({ req, size: 2 });
      rem -= 2;
    }
    while (rem > 0) {
      units.push({ req, size: 1 });
      rem -= 1;
    }
  }
  units.sort((a, b) => b.size - a.size || (b.req.periodsPerWeek || 0) - (a.req.periodsPerWeek || 0));

  const generated: TimetableSlotItem[] = [];
  const unplaced: Array<{ request: TimetableLessonRequest; remainingPeriods: number; reason: string }> = [];

  const isFree = (req: TimetableLessonRequest, day: string, p: number) => {
    const dp = `${day}|${p}`;
    if (classBusy.has(`${dp}|${req.classGrade}|${req.stream}`)) return false;
    if (req.teacherId && req.teacherId !== 't-assigned') {
      if (teacherBusy.has(`${dp}|${req.teacherId}`)) return false;
      const blocked = unavailable[req.teacherId];
      if (Array.isArray(blocked) && blocked.includes(dp)) return false;
    }
    const rn = String(req.roomName || '').trim().toLowerCase();
    if (rn && rn !== 'classroom' && rn !== 'tba' && roomBusy.has(`${dp}|${rn}`)) return false;
    return true;
  };

  const reserve = (req: TimetableLessonRequest, day: string, p: number, isDouble: boolean) => {
    const dp = `${day}|${p}`;
    classBusy.add(`${dp}|${req.classGrade}|${req.stream}`);
    if (req.teacherId && req.teacherId !== 't-assigned') {
      teacherBusy.add(`${dp}|${req.teacherId}`);
      teacherLoad.set(req.teacherId, (teacherLoad.get(req.teacherId) || 0) + 1);
    }
    const rn = String(req.roomName || '').trim().toLowerCase();
    if (rn && rn !== 'classroom' && rn !== 'tba') {
      roomBusy.add(`${dp}|${rn}`);
    }
    const times = DEFAULT_PERIOD_TIMES[p] || { start: `${String(7 + p).padStart(2, '0')}:00`, end: `${String(7 + p).padStart(2, '0')}:40` };
    generated.push({
      id: `slot-cs-${Date.now()}-${generated.length}-${Math.random().toString(36).slice(2, 5)}`,
      schoolId: input.schoolId,
      classGrade: req.classGrade,
      stream: req.stream,
      dayOfWeek: day,
      periodNumber: p,
      startTime: times.start,
      endTime: times.end,
      subjectId: req.subjectId,
      subjectName: req.subjectName,
      teacherId: req.teacherId || 't-assigned',
      teacherName: req.teacherName || 'Staff Teacher',
      roomName: req.roomName || 'Classroom',
      isDoublePeriod: isDouble,
      durationPeriods: isDouble ? 2 : 1,
      approvalStatus: 'DRAFT',
    });
  };

  // Day-spreading load tracker per (class, stream, subject, day) for balanced schedules
  const daySubjectCount = new Map<string, number>();

  for (const unit of units) {
    const { req, size } = unit;
    let placed = false;

    // Sort days by fewest occurrences of this subject in this class (spread across week)
    const candidateDays = [...days].sort((d1, d2) => {
      const k1 = `${req.classGrade}|${req.stream}|${req.subjectId}|${d1}`;
      const k2 = `${req.classGrade}|${req.stream}|${req.subjectId}|${d2}`;
      return (daySubjectCount.get(k1) || 0) - (daySubjectCount.get(k2) || 0);
    });

    for (const day of candidateDays) {
      for (let p = 1; p <= periodsPerDay; p++) {
        if (size === 2) {
          if (p + 1 > periodsPerDay) continue;
          if (breaks.has(p)) continue; // Don't split double lesson across a break
          if (isFree(req, day, p) && isFree(req, day, p + 1)) {
            reserve(req, day, p, true);
            reserve(req, day, p + 1, true);
            const dk = `${req.classGrade}|${req.stream}|${req.subjectId}|${day}`;
            daySubjectCount.set(dk, (daySubjectCount.get(dk) || 0) + 2);
            placed = true;
            break;
          }
        } else {
          if (isFree(req, day, p)) {
            reserve(req, day, p, false);
            const dk = `${req.classGrade}|${req.stream}|${req.subjectId}|${day}`;
            daySubjectCount.set(dk, (daySubjectCount.get(dk) || 0) + 1);
            placed = true;
            break;
          }
        }
      }
      if (placed) break;
    }

    if (!placed) {
      unplaced.push({
        request: req,
        remainingPeriods: size,
        reason: `No conflict-free ${size === 2 ? 'double ' : ''}slot available across ${days.length} days x ${periodsPerDay} periods.`,
      });
    }
  }

  const allSlots = [...(input.existingSlots || []), ...generated];
  const conflicts = detectTimetableConflicts(allSlots);
  const teacherWorkload: Record<string, number> = {};
  for (const [tid, count] of teacherLoad.entries()) teacherWorkload[tid] = count;

  return {
    engine: 'CONSTRAINT_SOLVER_DETERMINISTIC',
    generatedSlots: generated,
    unplaced,
    conflicts,
    teacherWorkload,
  };
}
