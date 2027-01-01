// Students can write parts of these documents directly, so the teacher pages must
// never trust their types. Everything read from Firestore is normalized here first.

const MISTAKE_KEY = /^[A-Z_]{1,40}$/;
const ATTENDANCE_STATUSES = ["Present", "Late", "Absent"];
const RISK_LEVELS = ["LOW", "MEDIUM", "HIGH"];

const isPlainObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

function toNum(value, fallback = 0) {
  const n = typeof value === "number" || typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

function toNumOrNull(value) {
  return value === null || value === undefined || value === "" ? null : toNum(value, null);
}

function toStr(value) {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

function toStrList(value) {
  return Array.isArray(value) ? value.filter((v) => typeof v === "string") : [];
}

export function safeHttpsUrl(value) {
  return typeof value === "string" && /^https:\/\//i.test(value) ? value : "";
}

function toUrlList(list, single) {
  const source = Array.isArray(list) ? list : single ? [single] : [];
  return source.map(safeHttpsUrl).filter(Boolean);
}

function toStrMap(value) {
  if (!isPlainObject(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, v]) => typeof v === "string"));
}

function toBandMap(value) {
  if (!isPlainObject(value)) return {};
  return Object.fromEntries(
    Object.entries(value).map(([key, v]) => [key, toNum(v)]).filter(([, band]) => band > 0)
  );
}

function toMistakeCounts(value) {
  if (!isPlainObject(value)) return {};
  const out = {};
  Object.entries(value).forEach(([key, v]) => {
    if (MISTAKE_KEY.test(key)) out[key] = Math.max(0, toNum(isPlainObject(v) ? v.wrong : v));
  });
  return out;
}

export function normalizeMistakeTotals(value) {
  return Object.fromEntries(Object.entries(toMistakeCounts(value)).map(([k, wrong]) => [k, { wrong }]));
}

export function normalizeStudent(data, docId) {
  const anki = isPlainObject(data.ankiStats) ? data.ankiStats : {};
  const student = {
    ...data,
    studentId: docId,
    fullName: toStr(data.fullName) || docId,
    ankiStats: {
      streak: toNum(anki.streak),
      lastReviewedDate: toStr(anki.lastReviewedDate) || null,
      todayCount: toNum(anki.todayCount),
      totalReviewed: toNum(anki.totalReviewed)
    },
    permanentMistakes: normalizeMistakeTotals(data.permanentMistakes),
    targetBand: toNumOrNull(data.targetBand),
    targetSkills: toBandMap(data.targetSkills),
    examDate: toStr(data.examDate),
    deadlineExtensions: toStrMap(data.deadlineExtensions),
    returnedNotes: toStrMap(data.returnedNotes),
    returnedWork: isPlainObject(data.returnedWork) ? data.returnedWork : {}
  };

  if (isPlainObject(data.speakingStats)) {
    const sp = data.speakingStats;
    student.speakingStats = {
      ...sp,
      streak: toNum(sp.streak),
      totalCompleted: toNum(sp.totalCompleted),
      totalRecordingsCount: toNum(sp.totalRecordingsCount),
      todayClipsCount: toNum(sp.todayClipsCount),
      lastCompletedDate: toStr(sp.lastCompletedDate) || null,
      historyDates: toStrList(sp.historyDates),
      todaySections: toStrList(sp.todaySections)
    };
  } else {
    delete student.speakingStats;
  }
  return student;
}

export function normalizeSubmission(data, docId) {
  const sub = {
    ...data,
    docId,
    studentId: toStr(data.studentId),
    assignmentId: toStr(data.assignmentId),
    assignmentTitle: toStr(data.assignmentTitle),
    skill: toStr(data.skill) || "other",
    essayText: toStr(data.essayText),
    notes: toStr(data.notes),
    transcript: toStr(data.transcript),
    aiShared: data.aiShared === true,
    teacherFeedback: toStr(data.teacherFeedback),
    wordCount: toNum(data.wordCount),
    rawScore: toNumOrNull(data.rawScore),
    totalQuestions: toNumOrNull(data.totalQuestions),
    bandScore: toNumOrNull(data.bandScore),
    setScores: Array.isArray(data.setScores) ? data.setScores.map((v) => toNum(v)) : [],
    screenshotUrls: toUrlList(data.screenshotUrls, data.screenshotUrl),
    chartImageUrls: toUrlList(data.chartImageUrls, data.chartImageUrl),
    audioUrls: toUrlList(data.audioUrls, data.audioUrl)
  };
  delete sub.screenshotUrl;
  delete sub.chartImageUrl;
  delete sub.audioUrl;

  if (Array.isArray(data.setBands)) sub.setBands = data.setBands.map((v) => toNum(v));
  else delete sub.setBands;

  // Left out when missing: an empty object would count as "no mistakes" in the statistics.
  if (isPlainObject(data.mistakeCounts)) sub.mistakeCounts = toMistakeCounts(data.mistakeCounts);
  else delete sub.mistakeCounts;

  sub.aiIntegrity = normalizeIntegrity(data.aiIntegrity);
  return sub;
}

// The AI reply can be steered by the text of the essay it read, so it is not trusted either.
export function normalizeIntegrity(value) {
  if (!isPlainObject(value)) return null;
  const risk = toStr(value.risk).toUpperCase();
  if (!RISK_LEVELS.includes(risk)) return null;
  return { risk, confidence: toNum(value.confidence), reason: toStr(value.reason) };
}

export function normalizeAttendance(data) {
  return {
    ...data,
    studentId: toStr(data.studentId),
    date: toStr(data.date),
    status: ATTENDANCE_STATUSES.includes(data.status) ? data.status : "Absent"
  };
}
