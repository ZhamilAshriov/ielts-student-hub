import {
  doc,
  setDoc,
  getDoc,
  collection,
  getDocs,
  query,
  where,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db } from "./firebase.js";
import { store } from "./store.js";
import {
  escapeHtml,
  notify,
  withLoading,
  getTodayStr,
  formatDueDate,
  parseLocalDeadline,
  isPastDeadline
} from "./utils.js";
import {
  uploadImagesToCloudinary,
  uploadAudioClipsToCloudinary,
  submitTaskSubmission
} from "./submissions.js";
import {
  initAnkiEngine,
  resetAnkiSession,
  getAllDueCountAcrossAllDecks
} from "./anki.js";
import {
  getSpeakingStatsSummary,
  syncDailySpeakingNavBadge
} from "./daily-speaking.js";
import {
  getRecordedClips,
  isRecordingInProgress,
  resetRecordedClips,
  stopActiveRecordingCleanup,
  startBrowserRecording,
  stopBrowserRecording
} from "./recorder.js";
import {
  MISTAKE_LABELS,
  normalizeMistakeKey,
  rawToIeltsBand,
  buildScoreChart,
  buildGroupCompareChart,
  computeDynamicMistakes,
  renderMistakeBars
} from "./charts.js";
import {
  sortAnnouncementsList,
  renderStudentAnnouncements,
  checkAndShowNewAnnouncementModal,
  toggleAnnouncementReaction
} from "./announcements.js";
import { ASSIGNMENTS } from "./assignments-data.js";
import { loadResources } from "./resources.js";
import { taskQuestionHtml, submittedWorkHtml, openModal } from "./work-view.js";

let studentChartInstance = null;
let groupCompareChartInstance = null;
let hwViewFilter = "todo";
let activeResourceCategory = "all";
let studentListenersBound = false;
let statsDataLoaded = false;

const RING_CIRCUMFERENCE = 2 * Math.PI * 24;

function plural(n, word) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function getResourceIdNum(id = "") {
  const m = String(id).match(/\d+/);
  return m ? Number(m[0]) : 0;
}

function parseResourceDate(dateStr) {
  if (!dateStr) return new Date(2026, 0, 1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  const parsed = new Date(dateStr);
  return Number.isNaN(parsed.getTime()) ? new Date(2026, 0, 1) : parsed;
}

function isRecentlyAdded(dateStr, days = 10) {
  if (!dateStr) return false;
  const diffMs = Date.now() - parseResourceDate(dateStr).getTime();
  return diffMs >= -86400000 && diffMs <= days * 86400000;
}

function formatPublishedDate(dateStr) {
  if (!dateStr) return "";
  return parseResourceDate(dateStr).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric"
  });
}

function buildRingCardHtml({ target, pct, strokeColor, valueLabel, title, main, sub }) {
  const safePct = Math.max(0, Math.min(100, Math.round(pct)));
  const offset = (RING_CIRCUMFERENCE * (1 - safePct / 100)).toFixed(2);
  return `
    <div class="ring-card" data-goto="${escapeHtml(target)}" style="cursor:pointer;" title="Open ${escapeHtml(title)}">
      <div class="ring-widget">
        <svg class="ring-svg" viewBox="0 0 60 60" aria-hidden="true">
          <circle class="ring-bg" cx="30" cy="30" r="24"></circle>
          <circle class="ring-fg" cx="30" cy="30" r="24"
            style="stroke:${strokeColor};stroke-dasharray:${RING_CIRCUMFERENCE.toFixed(2)};stroke-dashoffset:${offset};"></circle>
        </svg>
        <div class="ring-value">${escapeHtml(valueLabel)}</div>
      </div>
      <div class="ring-meta">
        <span class="ring-title">${escapeHtml(title)}</span>
        <span class="ring-main">${escapeHtml(main)}</span>
        <span class="ring-sub">${escapeHtml(sub)}</span>
      </div>
    </div>`;
}

export async function initStudentModule() {
  if (!studentListenersBound) {
    bindStudentStaticListeners();
    bindStudentDelegatedClicks();
    studentListenersBound = true;
  }
  await handleUrlCheckInToken();
  await initStudentData();
}

function bindStudentStaticListeners() {
  initAnkiEngine({ onDashboardSync: updateDashboardUI });
  window.addEventListener("speaking-stats-updated", updateDashboardUI);


  document.getElementById("dash-start-anki-btn")?.addEventListener("click", () => {
    document.querySelector('[data-target="student-anki"]')?.click();
  });
  document.getElementById("dash-go-hw-btn")?.addEventListener("click", () => {
    document.querySelector('[data-target="student-homework"]')?.click();
  });
  document.getElementById("dash-go-stats-btn")?.addEventListener("click", () => {
    document.querySelector('[data-target="student-stats"]')?.click();
  });

  document.getElementById("student-ring-row")?.addEventListener("click", (e) => {
    const card = e.target.closest("[data-goto]");
    if (!card) return;
    document.querySelector(`[data-target="${card.dataset.goto}"]`)?.click();
  });

  document.getElementById("back-to-hw-btn")?.addEventListener("click", showHomeworkListView);
  document.getElementById("back-from-analysis-btn")?.addEventListener("click", showHomeworkListView);
  document.getElementById("back-to-hw-custom-btn")?.addEventListener("click", () => {
    stopActiveRecordingCleanup();
    document.getElementById("hw-custom-runner-view")?.classList.add("hidden");
    showHomeworkListView();
  });

  document.getElementById("back-to-punishments-btn")?.addEventListener("click", () => {
    stopActiveRecordingCleanup();
    document.getElementById("punishment-runner-view")?.classList.add("hidden");
    document.getElementById("student-punishments-container")?.classList.remove("hidden");
    renderStudentPunishmentsList();
    updateDashboardUI();
  });

  document.querySelectorAll(".res-filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".res-filter-btn").forEach((b) => {
        b.classList.remove("btn-primary");
        b.classList.add("btn-outline");
      });
      btn.classList.remove("btn-outline");
      btn.classList.add("btn-primary");
      activeResourceCategory = btn.dataset.cat || "all";
      renderResourcesList(activeResourceCategory);
    });
  });
}

function bindStudentDelegatedClicks() {
  document.getElementById("app-shell")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn || store.role !== "student") return;
    const action = btn.dataset.action;

    if (action === "toggle-reaction") {
      await toggleAnnouncementReaction(btn.dataset.docId, btn.dataset.emoji, () =>
        renderStudentAnnouncements(store.cachedAnnouncements)
      );
    } else if (action === "filter-hw") {
      hwViewFilter = btn.dataset.filter;
      renderAssignmentsList();
    } else if (action === "start-hw") {
      startAssignment(btn.dataset.id);
    } else if (action === "open-analysis") {
      openAnalysisPage(btn.dataset.id);
    } else if (action === "view-work") {
      openSubmittedWork(btn.dataset.id);
    } else if (action === "start-punishment") {
      await startPunishmentRunner(btn.dataset.id);
    } else if (action === "rec-start") {
      await startBrowserRecording(btn.dataset.replace === "true");
    } else if (action === "rec-stop") {
      stopBrowserRecording();
    }
  });
}

async function handleUrlCheckInToken() {
  const urlParams = new URLSearchParams(window.location.search);
  const checkinDate = urlParams.get("checkin");
  if (!checkinDate || !store.currentStudentId) return;

  const todayStr = getTodayStr();
  if (checkinDate !== todayStr) {
    notify("This QR code is expired or invalid for today's date!", "error");
    window.history.replaceState({}, document.title, window.location.pathname);
    return;
  }

  const now = new Date();
  const dayOfWeek = now.getDay();
  const isClassDay = dayOfWeek === 2 || dayOfWeek === 4 || dayOfWeek === 6;
  if (!isClassDay) {
    notify("Today is not a scheduled class day (Tue, Thu, Sat)!", "error");
    window.history.replaceState({}, document.title, window.location.pathname);
    return;
  }

  try {
    const totalMinutes = now.getHours() * 60 + now.getMinutes();
    const scheduledStartMinutes = dayOfWeek === 6 ? 10 * 60 + 30 : 16 * 60;
    const status = totalMinutes <= scheduledStartMinutes + 15 ? "Present" : "Late";

    const docId = `${todayStr}_${store.currentStudentId}`;
    const attendanceRef = doc(db, "attendance", docId);
    const existing = await getDoc(attendanceRef);
    if (existing.exists()) {
      notify(`You already checked in today: ${existing.data().status}`, "info");
      window.history.replaceState({}, document.title, window.location.pathname);
      return;
    }
    await setDoc(attendanceRef, {
      studentId: store.currentStudentId,
      date: todayStr,
      status,
      checkedInAt: serverTimestamp()
    });

    const statusBox = document.getElementById("checkin-status-box");
    if (statusBox) {
      statusBox.innerHTML = `
        <span style="color: var(--success-text); font-size: 18px;">✅ Attendance Logged as "${status}"!</span>
        <div class="muted" style="font-size: 13px; margin-top: 4px;">Date: ${todayStr}</div>`;
    }
    notify(`Attendance logged: ${status}`, "success");
    window.history.replaceState({}, document.title, window.location.pathname);
  } catch (err) {
    console.error("Check-in error:", err);
    notify("Attendance was not recorded. Check your connection, then scan the code again.", "error");
  }
}

async function ensureStudentStatsDataLoaded(force = false) {
  if (statsDataLoaded && !force) return;
  const [groupSnap, mocksSnap] = await Promise.all([
    // Group figures come from a summary the teacher's app publishes, never from classmates' records.
    getDoc(doc(db, "groupStats", "summary")).catch(() => null),
    getDocs(query(collection(db, "mockScores"), where("studentId", "==", store.currentStudentId)))
  ]);

  store.groupStats = groupSnap?.exists() ? groupSnap.data() : null;

  const myMocks = [];
  mocksSnap.forEach((d) => myMocks.push(d.data()));
  myMocks.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  store.studentMocksList = myMocks;
  statsDataLoaded = true;
}

async function initStudentData() {
  statsDataLoaded = false;
  const [meSnap, progSnap, subsSnap, myMocksSnap, annSnap, hwSnap, groupHwSnap, punSnap] = await Promise.all([
    getDoc(doc(db, "users", store.currentStudentId)),
    getDocs(query(collection(db, "ankiProgress"), where("studentId", "==", store.currentStudentId))),
    getDocs(query(collection(db, "submissions"), where("studentId", "==", store.currentStudentId))),
    getDocs(query(collection(db, "mockScores"), where("studentId", "==", store.currentStudentId))),
    getDocs(collection(db, "announcements")),
    getDocs(query(collection(db, "customAssignments"), where("studentId", "==", store.currentStudentId))),
    getDocs(query(collection(db, "customAssignments"), where("studentId", "==", "ALL"))),
    getDocs(query(collection(db, "punishments"), where("studentId", "==", store.currentStudentId))),
    loadResources()
  ]);

  store.currentStudentProfile = meSnap.exists()
    ? meSnap.data()
    : { studentId: store.currentStudentId, fullName: store.currentStudentId, ankiStats: {}, permanentMistakes: {} };

  const myMocks = [];
  myMocksSnap.forEach((d) => myMocks.push(d.data()));
  myMocks.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  store.studentMocksList = myMocks;

  const nameEl = document.getElementById("user-display-name");
  const welcomeEl = document.getElementById("welcome-student-name");
  if (nameEl) nameEl.textContent = store.currentStudentProfile.fullName;
  if (welcomeEl) welcomeEl.textContent = store.currentStudentProfile.fullName;

  const progMap = {};
  progSnap.forEach((d) => {
    progMap[d.data().cardId] = d.data();
  });
  store.ankiProgressMap = progMap;

  const subsMap = {};
  subsSnap.forEach((d) => {
    subsMap[d.data().assignmentId] = d.data();
  });
  store.studentSubmissionsMap = subsMap;

  const teacherHw = [];
  hwSnap.forEach((d) => teacherHw.push(d.data()));
  groupHwSnap.forEach((d) => teacherHw.push(d.data()));
  store.cachedTeacherHw = teacherHw;

  const studentPuns = [];
  punSnap.forEach((d) => studentPuns.push(d.data()));
  store.cachedStudentPunishments = studentPuns;

  const rawAnns = [];
  annSnap.forEach((d) => rawAnns.push({ docId: d.id, ...d.data() }));
  store.cachedAnnouncements = sortAnnouncementsList(rawAnns);

  resetAnkiSession();
  updateDashboardUI();
  renderStudentAnnouncements(store.cachedAnnouncements);
  checkAndShowNewAnnouncementModal(store.cachedAnnouncements);
  renderAssignmentsList();
  renderStudentPunishmentsList();
  renderResourcesList(activeResourceCategory);
}

function getUnifiedAssignmentsList() {
  const now = new Date();
  let fallbackWeek = "Current Assignments";
  if (ASSIGNMENTS.length > 0) {
    const upcoming = ASSIGNMENTS.find((a) => parseLocalDeadline(a.dueDate) >= now);
    fallbackWeek = upcoming ? upcoming.week : ASSIGNMENTS[ASSIGNMENTS.length - 1].week;
  }

  const mappedDynamicHw = store.cachedTeacherHw.map((t) => {
    const isTask1 = t.details?.taskType === "task1";
    let instructions = "";
    if (t.skill === "speaking") instructions = `${t.details?.questions || ""}\n\n${t.details?.notes || ""}`;
    else if (t.skill === "grammar" || t.skill === "other") instructions = t.details?.instructions || "";
    else if (t.skill === "listening" || t.skill === "reading") {
      instructions = `Complete ${t.details?.testCount || 1} test set(s). Take a screenshot of your result.`;
    }

    let displayWeek = t.week;
    if (!displayWeek || displayWeek === "Custom Assignments" || displayWeek === "Custom Teacher Tasks") {
      displayWeek = fallbackWeek;
    }

    return {
      id: t.id,
      title: t.title || t.reason,
      skill: t.skill,
      dueDate: t.dueDate,
      week: displayWeek,
      isDynamic: true,
      totalQuestions: (t.details?.testCount || 1) * 40,
      instructions: instructions.trim(),
      promptText: t.details?.promptText || t.title,
      isTask1,
      details: t.details,
      imageUrls: t.imageUrls || [],
      status: t.status
    };
  });

  const extensions = store.currentStudentProfile?.deadlineExtensions || {};
  const returnedNotes = store.currentStudentProfile?.returnedNotes || {};

  return [...ASSIGNMENTS, ...mappedDynamicHw].map((hw) => {
    const extDue = extensions[hw.id];
    const retNote = returnedNotes[hw.id];
    if (!extDue && !retNote) return hw;
    const isReturnedAndUnsubmitted = !store.studentSubmissionsMap[hw.id];
    return {
      ...hw,
      dueDate: extDue || hw.dueDate,
      hasExtension: Boolean(extDue),
      returnedNote: retNote || "",
      status: isReturnedAndUnsubmitted && hw.status === "submitted" ? "pending" : hw.status
    };
  });
}

function renderDashboardRings({ totalDue, todayCount, hwDone, hwTotal, pendingHw, missedHw }) {
  const row = document.getElementById("student-ring-row");
  if (!row) return;

  const ankiGoalTotal = todayCount + totalDue;
  const ankiPct = ankiGoalTotal === 0 ? 100 : Math.round((todayCount / ankiGoalTotal) * 100);
  const ankiColor = ankiPct >= 100 ? "var(--success)" : "var(--primary)";

  const spk = getSpeakingStatsSummary();
  const spkPct = spk.doneToday ? 100 : 0;
  const spkColor = spk.doneToday ? "var(--success)" : "#94a3b8";

  const hwPct = hwTotal === 0 ? 100 : Math.round((hwDone / hwTotal) * 100);
  const hwColor = hwPct >= 100 ? "var(--success)" : missedHw > 0 ? "var(--warning)" : "var(--primary)";

  const hwSub =
    hwTotal === 0
      ? "No tasks assigned"
      : missedHw > 0
        ? `${pendingHw} open • ${missedHw} missed`
        : `${pendingHw} open now`;

  row.innerHTML =
    buildRingCardHtml({
      target: "student-anki",
      pct: ankiPct,
      strokeColor: ankiColor,
      valueLabel: `${ankiPct}%`,
      title: "Daily Anki",
      main: totalDue === 0 ? "Goal Complete" : `${plural(totalDue, "card")} left`,
      sub: `${todayCount} reviewed today`
    }) +
    buildRingCardHtml({
      target: "student-daily-speaking",
      pct: spkPct,
      strokeColor: spkColor,
      valueLabel: spk.doneToday ? "✓" : "0%",
      title: "Daily Speaking",
      main: spk.doneToday ? "Completed Today" : "12 + 1 + 8 ready",
      sub: `Streak: ${plural(spk.streak, "day")}`
    }) +
    buildRingCardHtml({
      target: "student-homework",
      pct: hwPct,
      strokeColor: hwColor,
      valueLabel: `${hwPct}%`,
      title: "Assignments",
      main: `${hwDone} / ${hwTotal} submitted`,
      sub: hwSub
    });

  row.classList.remove("hidden");
}

// Target band and exam date set by the teacher, compared with the latest mock exam.
function renderGoalCard() {
  const card = document.getElementById("student-goal-card");
  if (!card) return;
  const target = Number(store.currentStudentProfile?.targetBand) || 0;
  const examDate = String(store.currentStudentProfile?.examDate || "");
  const hasDate = /^\d{4}-\d{2}-\d{2}$/.test(examDate);
  card.classList.toggle("hidden", !target && !hasDate);
  if (!target && !hasDate) return;

  let countdown = "";
  if (hasDate) {
    const days = Math.round((Date.parse(examDate) - Date.parse(getTodayStr())) / 86400000);
    const left = days > 13 ? `${plural(Math.floor(days / 7), "week")} left` : days > 0 ? `${plural(days, "day")} left` : days === 0 ? "Today" : "Date passed";
    countdown = `<p class="muted" style="margin-bottom:0;">Exam: ${escapeHtml(formatPublishedDate(examDate))} • <strong>${left}</strong></p>`;
  }

  const mock = store.studentMocksList[store.studentMocksList.length - 1];
  let gaps = "";
  if (target && mock) {
    gaps = `<div class="goal-skills">${["listening", "reading", "writing", "speaking"]
      .map((skill) => {
        const band = Number(mock[skill]) || 0;
        const gap = target - band;
        return `<div><span class="stat-label">${skill}</span><strong>${band.toFixed(1)}</strong>
          <span class="badge ${gap > 0 ? "badge-yellow" : "badge-green"}">${gap > 0 ? `${gap.toFixed(1)} to go` : "On target"}</span></div>`;
      })
      .join("")}</div><p class="muted" style="margin:10px 0 0;">Based on your latest mock exam.</p>`;
  } else if (target) {
    gaps = `<p class="muted" style="margin:8px 0 0;">Your gap in each skill appears after your first mock exam.</p>`;
  }
  card.innerHTML = `<h2>${target ? `Your Target: Band ${target.toFixed(1)}` : "Your Exam"}</h2>${countdown}${gaps}`;
}

export function updateDashboardUI() {
  renderGoalCard();
  const totalDue = getAllDueCountAcrossAllDecks();
  const stats = store.currentStudentProfile?.ankiStats || {};
  const today = getTodayStr();
  const yesterday = getTodayStr(-1);

  let activeStreak = stats.streak || 0;
  if (stats.lastReviewedDate && stats.lastReviewedDate < yesterday) activeStreak = 0;
  const todayCount = stats.lastReviewedDate === today ? stats.todayCount || 0 : 0;

  const allAssignments = getUnifiedAssignmentsList();
  let hwDone = 0;
  let pendingHw = 0;
  let missedHw = 0;

  allAssignments.forEach((a) => {
    const isSub = store.studentSubmissionsMap[a.id] || a.status === "submitted" || a.status === "verified";
    if (isSub) hwDone += 1;
    else if (isPastDeadline(a.dueDate, 24)) missedHw += 1;
    else pendingHw += 1;
  });

  const pendingPuns = store.cachedStudentPunishments.filter(
    (t) => t.status !== "verified" && t.status !== "submitted"
  ).length;

  const dueBadge = document.getElementById("nav-due-badge");
  const hwBadge = document.getElementById("nav-hw-badge");
  const punBadge = document.getElementById("nav-pun-badge");
  if (dueBadge) dueBadge.textContent = totalDue;
  if (hwBadge) hwBadge.textContent = pendingHw;
  if (punBadge) punBadge.textContent = pendingPuns;

  syncDailySpeakingNavBadge();

  const dashDue = document.getElementById("dash-due-count");
  const dashStreak = document.getElementById("dash-streak-count");
  const dashToday = document.getElementById("dash-today-done");
  const dashHw = document.getElementById("dash-hw-pending");
  const dashBand = document.getElementById("dash-latest-band");

  if (dashDue) dashDue.textContent = totalDue;
  if (dashStreak) dashStreak.textContent = `🔥 ${plural(activeStreak, "day")}`;
  if (dashToday) dashToday.textContent = `${todayCount} reviewed today`;
  if (dashHw) dashHw.textContent = pendingHw;
  if (dashBand) {
    dashBand.textContent =
      store.studentMocksList.length > 0
        ? `Band ${store.studentMocksList[store.studentMocksList.length - 1].overall}`
        : "—";
  }

  renderDashboardRings({
    totalDue,
    todayCount,
    hwDone,
    hwTotal: allAssignments.length,
    pendingHw,
    missedHw
  });
}

export function showHomeworkListView() {
  stopActiveRecordingCleanup();
  document.getElementById("hw-list-view")?.classList.remove("hidden");
  document.getElementById("hw-runner-view")?.classList.add("hidden");
  document.getElementById("hw-analysis-view")?.classList.add("hidden");
  document.getElementById("hw-custom-runner-view")?.classList.add("hidden");
  renderAssignmentsList();
}

function renderAssignmentsList() {
  const container = document.getElementById("assignments-list-container");
  if (!container) return;

  const todoList = [];
  const missedList = [];
  const doneList = [];
  const allAssignments = getUnifiedAssignmentsList();

  allAssignments.forEach((hw) => {
    const isSub = store.studentSubmissionsMap[hw.id] || hw.status === "submitted" || hw.status === "verified";
    if (isSub) doneList.push(hw);
    else if (isPastDeadline(hw.dueDate, 0)) missedList.push(hw);
    else todoList.push(hw);
  });

  const missedCountStyle =
    hwViewFilter !== "missed" && missedList.length > 0
      ? "background:var(--danger-soft);color:var(--danger-text);border:1px solid var(--danger-border);"
      : "";

  const filterControls = `
    <div class="underline-tabs" role="tablist">
      <button type="button" class="underline-tab ${hwViewFilter === "todo" ? "active" : ""}" data-action="filter-hw" data-filter="todo">
        To Do <span class="tab-count">${todoList.length}</span>
      </button>
      <button type="button" class="underline-tab ${hwViewFilter === "missed" ? "active" : ""}" data-action="filter-hw" data-filter="missed">
        Missed <span class="tab-count" style="${missedCountStyle}">${missedList.length}</span>
      </button>
      <button type="button" class="underline-tab ${hwViewFilter === "completed" ? "active" : ""}" data-action="filter-hw" data-filter="completed">
        Completed <span class="tab-count">${doneList.length}</span>
      </button>
    </div>`;

  const activeList = hwViewFilter === "todo" ? todoList : hwViewFilter === "missed" ? missedList : doneList;
  if (activeList.length === 0) {
    const emptyMsg =
      hwViewFilter === "todo"
        ? "🎉 All caught up on current tasks!"
        : hwViewFilter === "missed"
          ? "✅ Excellent! You have no missed assignments."
          : "No completed assignments yet.";
    container.innerHTML = filterControls + `<p class="muted center" style="padding:24px 0;">${emptyMsg}</p>`;
    return;
  }

  const grouped = {};
  activeList.forEach((hw) => {
    const wk = hw.week || "Current Assignments";
    if (!grouped[wk]) grouped[wk] = [];
    grouped[wk].push(hw);
  });

  const groupsHtml = Object.entries(grouped)
    .map(([weekTitle, items]) => {
      const cardsHtml = items
        .map((hw) => {
          const sub = store.studentSubmissionsMap[hw.id];
          const isPastDue = isPastDeadline(hw.dueDate, 0);
          const isSub = sub || hw.status === "submitted" || hw.status === "verified";

          let statusBadge = "";
          let actionBtn = "";
          let feedbackHtml = "";

          if (isSub) {
            if (sub && sub.status === "graded") {
              statusBadge = sub.bandScore
                ? `<span class="badge badge-green">Verified: Band ${sub.bandScore}</span>`
                : `<span class="badge badge-green">Checked by Teacher</span>`;
            } else if (sub && sub.isLate) {
              statusBadge = `<span class="badge badge-red">Submitted Late${sub.bandScore ? ` • Band ${sub.bandScore}` : ""}</span>`;
            } else {
              statusBadge = `<span class="badge badge-blue">Submitted${sub && sub.bandScore ? ` • Band ${sub.bandScore}` : ""}</span>`;
            }
            if (sub && sub.teacherFeedback) {
              feedbackHtml = `<div class="feedback-callout"><strong>Teacher Feedback:</strong> ${escapeHtml(sub.teacherFeedback)}</div>`;
            }
            actionBtn =
              sub && (hw.skill === "reading" || hw.skill === "listening")
                ? `<button type="button" class="btn btn-outline btn-sm" data-action="open-analysis" data-id="${escapeHtml(hw.id)}">View Receipt</button>`
                : sub
                  ? viewWorkButton(hw.id)
                  : `<span class="muted" style="font-size:13px;margin:0;">Submitted</span>`;
          } else if (isPastDeadline(hw.dueDate, 24)) {
            statusBadge = `<span class="badge badge-red">Closed (Deadline Passed)</span>`;
            actionBtn = `<span style="font-size:13px;font-weight:600;color:var(--danger-text);">Closed</span>`;
          } else if (hw.returnedNote || hw.hasExtension) {
            statusBadge = isPastDue
              ? `<span class="badge badge-red">Returned • Late Window Open</span>`
              : `<span class="badge badge-yellow">Returned • Extended Due ${formatDueDate(hw.dueDate)}</span>`;
            actionBtn = `<button type="button" class="btn btn-primary btn-sm" data-action="start-hw" data-id="${escapeHtml(hw.id)}">${isPastDue ? "Resubmit Late" : "Resubmit"}</button>`;
            if (hw.returnedNote) {
              feedbackHtml = `<div class="feedback-callout" style="border-left-color:var(--warning);background:var(--warning-soft);"><strong>Returned by Teacher:</strong> ${escapeHtml(hw.returnedNote)}</div>`;
            }
          } else if (isPastDue) {
            statusBadge = `<span class="badge badge-gray">Missing (Late Window Open)</span>`;
            actionBtn = `<button type="button" class="btn btn-primary btn-sm" data-action="start-hw" data-id="${escapeHtml(hw.id)}">Submit Late</button>`;
          } else {
            statusBadge = `<span class="badge badge-yellow">Due ${formatDueDate(hw.dueDate)}</span>`;
            actionBtn = `<button type="button" class="btn btn-primary btn-sm" data-action="start-hw" data-id="${escapeHtml(hw.id)}">Submit</button>`;
          }

          return `
          <div class="hw-item">
            <div style="flex:1;min-width:240px;">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <span class="role-pill">${escapeHtml(hw.skill.toUpperCase())}</span>
                <strong>${escapeHtml(hw.title)}</strong>
              </div>
              <div class="hw-meta"><span>Deadline: ${formatDueDate(hw.dueDate)}</span>${statusBadge}</div>
              ${feedbackHtml}
            </div>
            <div>${actionBtn}</div>
          </div>`;
        })
        .join("");
      return `<div style="margin-bottom:18px;"><h3 style="font-size:12px;color:var(--primary);text-transform:uppercase;letter-spacing:0.06em;margin-bottom:10px;">${escapeHtml(weekTitle)}</h3><div style="display:flex;flex-direction:column;gap:12px;">${cardsHtml}</div></div>`;
    })
    .join("");

  container.innerHTML = filterControls + groupsHtml;
}

function addMistakes(totals, type, skill, count) {
  const key = normalizeMistakeKey(type, skill);
  totals[key] = { wrong: (totals[key]?.wrong || 0) + count };
}

// Keeps typed answers in this browser until they are submitted, so that leaving the page loses nothing.
function bindDraft(textareaId, taskId, returnedText = "") {
  const el = document.getElementById(textareaId);
  const key = `ielts_hub_draft_${store.currentStudentId}_${taskId}`;
  if (!el) return () => {};
  el.value = returnedText;
  try {
    el.value = localStorage.getItem(key) || returnedText;
  } catch {
    // Storage is blocked: the form still works, without drafts
  }
  const save = () => {
    try {
      if (el.value) localStorage.setItem(key, el.value);
      else localStorage.removeItem(key);
    } catch {
      // Storage is blocked or full
    }
  };
  el.addEventListener("input", save);
  return () => {
    el.removeEventListener("input", save);
    try {
      localStorage.removeItem(key);
    } catch {
      // Storage is blocked
    }
  };
}

function renderTaskRunnerWorkspace({ task, leftPane, rightPane, collectionName = null, onComplete }) {
  // Work the teacher returned: typed text is put back in the form, files are shown for reference.
  const returnedWork = store.currentStudentProfile?.returnedWork?.[task.id];
  const returnedNote = store.currentStudentProfile?.returnedNotes?.[task.id];
  const returnedHtml = returnedWork
    ? `<div style="margin-top:16px;"><h3>Your Earlier Version</h3>
         ${returnedNote ? `<div class="feedback-callout" style="margin-bottom:10px;"><strong>Returned by Teacher:</strong> ${escapeHtml(returnedNote)}</div>` : ""}
         ${submittedWorkHtml(returnedWork)}
       </div>`
    : "";
  const taskImagesHtml =
    task.imageUrls && task.imageUrls.length > 0
      ? `<div style="margin-top:14px;display:flex;flex-direction:column;gap:10px;">
           ${task.imageUrls.map((url) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener"><img src="${escapeHtml(url)}" alt="Reference" style="width:100%;max-height:360px;object-fit:contain;border:1px solid var(--border);border-radius:8px;background:#fff;" /></a>`).join("")}
         </div>`
      : "";
  const refImagesHtml = taskImagesHtml + returnedHtml;

  if (task.skill === "reading" || task.skill === "listening") {
    const isDrill = Boolean(task.isDrill);
    if (isDrill) {
      const drillTypes = task.drillTypes || [
        { key: "TFNG", label: "True / False / Not Given" },
        { key: "YNNG", label: "Yes / No / Not Given" }
      ];
      leftPane.innerHTML = `<h3>Drill Instructions</h3><p class="passage-box" style="margin-bottom:16px;">${escapeHtml(task.instructions)}</p>
        <div style="background:#f8fafc;border:1px solid var(--border);padding:14px;border-radius:8px;font-size:13px;"><strong>How this works:</strong><br/>Enter how many questions you got right and total questions for each type.</div>${refImagesHtml}`;

      const drillRowsHtml = drillTypes
        .map(
          (item) => `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid var(--border);flex-wrap:wrap;">
          <span style="font-size:14px;font-weight:600;">${escapeHtml(item.label)}</span>
          <div style="display:flex;align-items:center;gap:8px;">
            <input type="number" class="drill-correct-input" data-type="${escapeHtml(item.key)}" min="0" placeholder="Correct" style="width:84px;padding:6px 8px;text-align:center;" required />
            <span style="font-weight:700;color:var(--muted);">/</span>
            <input type="number" class="drill-total-input" data-type="${escapeHtml(item.key)}" min="0" placeholder="Total" style="width:84px;padding:6px 8px;text-align:center;" required />
          </div>
        </div>`
        )
        .join("");

      rightPane.innerHTML = `<h3>Submit Drill Score</h3>
        <div class="form-group"><label>Upload Result Screenshot</label><input type="file" id="runner-lr-file" accept="image/*" multiple required /></div>
        <div class="form-group"><label>Score Breakdown</label><div style="border:1px solid var(--border);border-radius:8px;padding:2px 14px;">${drillRowsHtml}</div></div>
        <button type="button" class="btn btn-primary btn-full" id="runner-submit-btn">Upload Screenshot & Submit Drill</button>`;
    } else {
      const testCount = Math.max(1, Number(task.details?.testCount) || Math.round((task.totalQuestions || 40) / 40));
      const totalQ = testCount * 40;
      const mistakeTypes =
        task.skill === "reading"
          ? [
              { key: "MCQ", label: "Multiple Choice" },
              { key: "TFNG", label: "True / False / Not Given" },
              { key: "YNNG", label: "Yes / No / Not Given" },
              { key: "MATCHING_HEADINGS", label: "Matching Headings" },
              { key: "MATCHING_INFO", label: "Matching Information" },
              { key: "MATCHING_FEATURES", label: "Matching Features" },
              { key: "MATCHING_SENTENCE_ENDINGS", label: "Matching Sentence Endings" },
              { key: "SENTENCE_COMPLETION", label: "Sentence Completion" },
              { key: "SUMMARY_COMPLETION", label: "Summary Completion" },
              { key: "NOTE_COMPLETION", label: "Note Completion" },
              { key: "TABLE_COMPLETION", label: "Table Completion" },
              { key: "FLOW_CHART_COMPLETION", label: "Flow-chart Completion" },
              { key: "DIAGRAM_LABELLING", label: "Diagram Labelling" },
              { key: "SHORT_ANSWER", label: "Short-Answer Questions" }
            ]
          : [
              { key: "MCQ", label: "Multiple Choice" },
              { key: "MATCHING", label: "Matching" },
              { key: "MAP_DIAGRAM", label: "Plan, Map, or Diagram Labelling" },
              { key: "FORM_NOTE_TABLE_SUMMARY", label: "Form, Note, Table, Flow-Chart, or Summary" },
              { key: "SENTENCE_COMPLETION", label: "Sentence Completion" },
              { key: "SHORT_ANSWER", label: "Short-Answer Questions" }
            ];

      leftPane.innerHTML = `<h3>Instructions</h3><p class="passage-box" style="margin-bottom:16px;">${escapeHtml(task.instructions)}</p>
        <div style="background:#f8fafc;border:1px solid var(--border);padding:14px;border-radius:8px;font-size:13px;"><strong>How to log your mistakes:</strong><br/>Count how many questions you missed in each category.</div>${refImagesHtml}`;

      const setScoreInputsHtml = Array.from({ length: testCount }, (_, idx) => {
        const label = testCount > 1 ? `Test Set ${idx + 1} — Correct Answers (out of 40)` : `Your Correct Answers (out of 40)`;
        return `<div class="form-group"><label>${label}</label><input type="number" class="runner-set-score" min="0" max="40" required /></div>`;
      }).join("");

      const mistakeInputsHtml = mistakeTypes
        .map(
          (item) => `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--border);">
          <span style="font-size:13px;font-weight:600;line-height:1.35;">${escapeHtml(item.label)}</span>
          <input type="number" class="runner-mistake-input" data-type="${escapeHtml(item.key)}" min="0" max="${totalQ}" value="0" style="width:72px;flex-shrink:0;padding:6px 8px;text-align:center;" />
        </div>`
        )
        .join("");

      rightPane.innerHTML = `<h3>Submit Score</h3>
        ${setScoreInputsHtml}
        <div class="form-group"><label>Upload Result Screenshot</label><input type="file" id="runner-lr-file" accept="image/*" multiple required /></div>
        <div class="form-group"><label>Mistakes by Question Type</label><div style="border:1px solid var(--border);border-radius:8px;padding:2px 12px;max-height:300px;overflow-y:auto;">${mistakeInputsHtml}</div></div>
        <button type="button" class="btn btn-primary btn-full" id="runner-submit-btn">Upload Screenshot & Submit Score</button>`;
    }

    document.getElementById("runner-submit-btn")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      await withLoading(btn, "Uploading & Submitting...", async () => {
        const urls = await uploadImagesToCloudinary("runner-lr-file", true);
        let rawVal = 0;
        let totalQ = task.totalQuestions || 40;
        const mistakeCounts = {};
        const drillBreakdown = {};
        const setScores = [];
        const updatedMistakes = { ...(store.currentStudentProfile.permanentMistakes || {}) };

        if (isDrill) {
          let sumCorrect = 0;
          let sumTotal = 0;
          for (const cInp of document.querySelectorAll(".drill-correct-input")) {
            const type = cInp.dataset.type;
            const tInp = document.querySelector(`.drill-total-input[data-type="${type}"]`);
            if (cInp.value === "" || tInp.value === "") {
              throw new Error(`Enter both Correct and Total for ${MISTAKE_LABELS[type] || type}.`);
            }
            const correctNum = Number(cInp.value);
            const totalNum = Number(tInp.value);
            if (isNaN(correctNum) || isNaN(totalNum) || correctNum < 0 || totalNum < 0 || correctNum > totalNum) {
              throw new Error(`Invalid numbers for ${type}.`);
            }
            const wrongNum = totalNum - correctNum;
            sumCorrect += correctNum;
            sumTotal += totalNum;
            drillBreakdown[type] = { correct: correctNum, total: totalNum };
            mistakeCounts[type] = wrongNum;
            if (wrongNum > 0) addMistakes(updatedMistakes, type, task.skill, wrongNum);
          }
          if (sumTotal === 0) throw new Error("Total questions must be greater than 0.");
          rawVal = sumCorrect;
          totalQ = sumTotal;
        } else {
          const scoreInputs = Array.from(document.querySelectorAll(".runner-set-score"));
          for (let i = 0; i < scoreInputs.length; i++) {
            const valStr = scoreInputs[i].value;
            const val = Number(valStr);
            if (valStr === "" || isNaN(val) || val < 0 || val > 40) {
              throw new Error(`Enter a valid score (0–40) for Test Set ${i + 1}.`);
            }
            setScores.push(val);
          }
          rawVal = setScores.reduce((sum, n) => sum + n, 0);
          totalQ = setScores.length * 40;

          document.querySelectorAll(".runner-mistake-input").forEach((inp) => {
            const type = inp.dataset.type;
            const wrongNum = Math.max(0, Number(inp.value) || 0);
            mistakeCounts[type] = wrongNum;
            if (wrongNum > 0) addMistakes(updatedMistakes, type, task.skill, wrongNum);
          });
        }

        const isRealTest = !isDrill && totalQ % 40 === 0;
        const bandScore = isRealTest ? rawToIeltsBand(rawVal, totalQ) : null;

        await submitTaskSubmission({
          task,
          collectionName,
          updatedMistakes,
          payload: {
            isDrill: !isRealTest,
            rawScore: rawVal,
            totalQuestions: totalQ,
            setScores,
            bandScore,
            screenshotUrls: urls,
            mistakeCounts,
            drillBreakdown
          }
        });

        notify("Score submitted successfully!", "success");
        updateDashboardUI();
        if (onComplete) onComplete(true);
      });
    });
  } else if (task.skill === "writing") {
    const hasTeacherChart = task.imageUrls && task.imageUrls.length > 0;
    const requiresChart = (task.isTask1 || task.id === "HW-05") && !hasTeacherChart;
    const chartHtml = requiresChart
      ? `<div class="form-group"><label>Upload Line Graph / Chart Image (Required)</label><input type="file" id="runner-w-img" accept="image/*" multiple required /></div>`
      : "";

    leftPane.innerHTML = `<h3>Instructions</h3><p class="passage-box" style="margin-bottom:16px;white-space:pre-line;">${escapeHtml(task.promptText || task.title)}</p>${refImagesHtml}`;
    rightPane.innerHTML = `<h3>Your Essay / Report Response</h3>
      ${chartHtml}
      <div class="form-group"><label>Type your response here</label><textarea id="runner-w-text" rows="12" style="width:100%;padding:12px;border:1px solid var(--border);border-radius:8px;font-family:inherit;font-size:14px;"></textarea></div>
      <button type="button" class="btn btn-primary btn-full" id="runner-submit-btn">Submit Writing</button>`;
    const clearDraft = bindDraft("runner-w-text", task.id, returnedWork?.essayText);

    document.getElementById("runner-submit-btn")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      await withLoading(btn, "Submitting Writing...", async () => {
        const text = document.getElementById("runner-w-text").value.trim();
        if (!text) throw new Error("Please write your essay or report before submitting.");
        const urls = await uploadImagesToCloudinary("runner-w-img", requiresChart);

        await submitTaskSubmission({
          task,
          collectionName,
          payload: {
            essayText: text,
            wordCount: text.split(/\s+/).filter(Boolean).length,
            chartImageUrls: urls
          }
        });

        clearDraft();
        notify("Writing submitted successfully!", "success");
        updateDashboardUI();
        if (onComplete) onComplete(false);
      });
    });
  } else if (task.skill === "speaking") {
    leftPane.innerHTML = `<h3>Instructions</h3><p class="passage-box" style="margin-bottom:16px;white-space:pre-line;">${escapeHtml(task.instructions)}</p>${refImagesHtml}`;
    rightPane.innerHTML = `
      <h3>Record Speaking Answer</h3>
      <div style="text-align:center;padding:24px 0;">
        <div id="rec-status-label" style="font-weight:600;margin-bottom:12px;">Ready to record</div>
        <div id="rec-timer-display" class="rec-timer">00:00</div>
        <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;margin-bottom:20px;">
          <button type="button" class="btn btn-primary" id="btn-start-rec" data-action="rec-start" data-replace="false">🔴 Start Recording</button>
          <button type="button" class="btn btn-outline hidden" id="btn-rerecord-rec" data-action="rec-start" data-replace="true">↻ Re-record Last</button>
          <button type="button" class="btn btn-outline hidden" id="btn-addmore-rec" data-action="rec-start" data-replace="false" style="color:var(--primary);border-color:var(--primary-border);">➕ Record One More</button>
          <button type="button" class="btn btn-outline hidden" id="btn-stop-rec" data-action="rec-stop" style="color:var(--danger-text);border-color:var(--danger-border);">⏹ Stop Recording</button>
        </div>
        <div id="rec-preview-area" class="hidden" style="margin-top:16px;text-align:left;"></div>
      </div>
      <div class="form-group" style="border-top:1px dashed var(--border);padding-top:14px;margin-top:4px;">
        <label style="font-size:13px;">Or Upload Audio File(s) from Phone / Dictaphone (MP3, M4A, WAV, OGG)</label>
        <input type="file" id="runner-spk-files" accept="audio/*,.m4a,.mp3,.wav,.ogg,.webm" multiple />
      </div>
      <button type="button" class="btn btn-primary btn-full" id="runner-submit-btn">Upload & Submit Speaking</button>`;

    document.getElementById("runner-submit-btn")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      const recorded = getRecordedClips();
      const uploadedFiles = Array.from(document.getElementById("runner-spk-files")?.files || []);
      const combinedItems = [...recorded, ...uploadedFiles];

      if (isRecordingInProgress()) {
        return notify("Stop the recording before submitting.", "warning");
      }

      if (combinedItems.length === 0) {
        return notify("Please record your answer or attach an audio file first.", "warning");
      }
      if (combinedItems.length > 5) {
        return notify("Maximum 5 audio files allowed per submission.", "warning");
      }

      await withLoading(btn, `Uploading ${combinedItems.length} audio file(s)...`, async () => {
        const audioUrls = await uploadAudioClipsToCloudinary(combinedItems, task.id);
        await submitTaskSubmission({
          task,
          collectionName,
          payload: { audioUrl: audioUrls[0], audioUrls }
        });

        resetRecordedClips();
        notify("Speaking recording(s) uploaded!", "success");
        updateDashboardUI();
        if (onComplete) onComplete(false);
      });
    });
  } else if (task.skill === "grammar") {
    leftPane.innerHTML = `<h3>Instructions</h3><p class="passage-box" style="margin-bottom:16px;white-space:pre-line;">${escapeHtml(task.instructions)}</p>${refImagesHtml}`;
    rightPane.innerHTML = `
      <h3>Upload Completed Pages</h3>
      <div class="form-group"><label>Workbook Photo / Screenshot</label><input type="file" id="runner-gram-file" accept="image/*" multiple required /></div>
      <div class="form-group"><label>Student Notes / Questions (Optional)</label><input type="text" id="runner-gram-notes" /></div>
      <button type="button" class="btn btn-primary btn-full" id="runner-submit-btn">Upload & Submit Homework</button>`;

    document.getElementById("runner-submit-btn")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      await withLoading(btn, "Uploading images...", async () => {
        const urls = await uploadImagesToCloudinary("runner-gram-file", true);
        const notes = document.getElementById("runner-gram-notes").value.trim();

        await submitTaskSubmission({
          task,
          collectionName,
          payload: { screenshotUrls: urls, notes }
        });

        notify("Grammar homework uploaded!", "success");
        updateDashboardUI();
        if (onComplete) onComplete(false);
      });
    });
  } else {
    leftPane.innerHTML = `<h3>Instructions</h3><p class="passage-box" style="margin-bottom:16px;white-space:pre-line;">${escapeHtml(task.instructions)}</p>${refImagesHtml}`;
    rightPane.innerHTML = `
      <h3>Submit Task Response</h3>
      <div class="form-group"><label>Attach Photo / Screenshot (Optional)</label><input type="file" id="runner-other-file" accept="image/*" multiple /></div>
      <div class="form-group"><label>Type your answer or notes here</label><textarea id="runner-other-notes" rows="8" style="width:100%;padding:12px;border:1px solid var(--border);border-radius:8px;font-family:inherit;font-size:14px;"></textarea></div>
      <button type="button" class="btn btn-primary btn-full" id="runner-submit-btn">Submit Task</button>`;
    const clearDraft = bindDraft("runner-other-notes", task.id, returnedWork?.notes);

    document.getElementById("runner-submit-btn")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      await withLoading(btn, "Submitting Task...", async () => {
        const notes = document.getElementById("runner-other-notes").value.trim();
        const fileInput = document.getElementById("runner-other-file");
        if (!notes && !fileInput?.files?.length) {
          throw new Error("Please enter notes or attach a file before submitting.");
        }
        const urls = await uploadImagesToCloudinary("runner-other-file", false);

        await submitTaskSubmission({
          task,
          collectionName,
          payload: { notes, screenshotUrls: urls }
        });

        clearDraft();
        notify("Task submitted successfully!", "success");
        updateDashboardUI();
        if (onComplete) onComplete(false);
      });
    });
  }
}

function startAssignment(assignmentId) {
  resetRecordedClips();
  const hw = getUnifiedAssignmentsList().find((a) => a.id === assignmentId);
  if (!hw) return;

  if (store.studentSubmissionsMap[assignmentId] || hw.status === "submitted" || hw.status === "verified") {
    notify("You have already submitted this assignment.", "info");
    renderAssignmentsList();
    return;
  }

  if (isPastDeadline(hw.dueDate, 24)) {
    notify("The 24-hour late submission window for this assignment has closed.", "error");
    renderAssignmentsList();
    return;
  }

  document.getElementById("hw-list-view")?.classList.add("hidden");
  document.getElementById("hw-analysis-view")?.classList.add("hidden");
  document.getElementById("hw-runner-view")?.classList.remove("hidden");

  document.getElementById("runner-title").textContent = hw.title;
  document.getElementById("runner-due-badge").textContent = `Due: ${formatDueDate(hw.dueDate)}`;

  renderTaskRunnerWorkspace({
    task: hw,
    leftPane: document.getElementById("runner-prompt-pane"),
    rightPane: document.getElementById("runner-work-pane"),
    collectionName: hw.isDynamic ? "customAssignments" : null,
    onComplete: (openReceipt) => {
      if (openReceipt) openAnalysisPage(hw.id);
      else showHomeworkListView();
    }
  });
}

async function startPunishmentRunner(taskId) {
  resetRecordedClips();
  const snap = await getDoc(doc(db, "punishments", taskId));
  if (!snap.exists()) return;
  const raw = snap.data();

  let instructions = "";
  if (raw.skill === "speaking") instructions = `${raw.details?.questions || ""}\n\n${raw.details?.notes || ""}`;
  else if (raw.skill === "grammar" || raw.skill === "other") instructions = raw.details?.instructions || "";
  else if (raw.skill === "listening" || raw.skill === "reading") {
    instructions = `Complete ${raw.details?.testCount || 1} test set(s). Take a screenshot of your result.`;
  }

  const effectiveDue = store.currentStudentProfile?.deadlineExtensions?.[raw.id] || raw.dueDate;
  const task = {
    id: raw.id,
    title: raw.reason,
    skill: raw.skill,
    dueDate: effectiveDue,
    isDynamic: true,
    totalQuestions: (raw.details?.testCount || 1) * 40,
    instructions: instructions.trim(),
    promptText: raw.details?.promptText || raw.reason,
    isTask1: raw.details?.taskType === "task1",
    details: raw.details
  };

  document.getElementById("student-punishments-container")?.classList.add("hidden");
  document.getElementById("punishment-runner-view")?.classList.remove("hidden");
  document.getElementById("punishment-runner-title").textContent = raw.reason;
  document.getElementById("punishment-runner-due").textContent = `Due: ${formatDueDate(effectiveDue)}`;

  renderTaskRunnerWorkspace({
    task,
    leftPane: document.getElementById("pun-runner-left"),
    rightPane: document.getElementById("pun-runner-right"),
    collectionName: "punishments",
    onComplete: () => {
      document.getElementById("back-to-punishments-btn")?.click();
    }
  });
}

function viewWorkButton(assignmentId) {
  const sub = store.studentSubmissionsMap[assignmentId];
  const label = sub?.status === "graded" ? "View Work & Feedback" : "View Work";
  return `<button type="button" class="btn btn-outline btn-sm" data-action="view-work" data-id="${escapeHtml(assignmentId)}">${label}</button>`;
}

function openSubmittedWork(assignmentId) {
  const sub = store.studentSubmissionsMap[assignmentId];
  if (!sub) return;
  const task =
    getUnifiedAssignmentsList().find((a) => a.id === assignmentId) ||
    store.cachedStudentPunishments.find((p) => p.id === assignmentId) ||
    { title: sub.assignmentTitle, skill: sub.skill };
  const isGraded = sub.status === "graded";
  // The teacher decides, per piece of work, whether the AI feedback is shown.
  const showAi = isGraded && sub.aiShared === true;

  const feedback = isGraded
    ? `<p>${sub.bandScore ? `<span class="badge badge-green">Band ${escapeHtml(sub.bandScore)}</span>` : `<span class="badge badge-green">Checked</span>`}</p>
       ${sub.teacherFeedback ? `<div class="feedback-callout">${escapeHtml(sub.teacherFeedback)}</div>` : ""}`
    : `<p class="muted">Your teacher hasn't checked this yet.</p>`;

  openModal({
    title: sub.assignmentTitle || task.title || task.reason || "Your work",
    bodyHtml: `
      ${taskQuestionHtml(task)}
      <h4>Your Work</h4>
      ${submittedWorkHtml(sub)}
      <h4>Teacher Feedback</h4>
      ${feedback}
      ${showAi && sub.aiEvaluation ? `<h4>Detailed Corrections (AI, Approved by Your Teacher)</h4><div style="white-space:pre-line;font-size:14px;">${escapeHtml(sub.aiEvaluation)}</div>` : ""}
      ${showAi && sub.transcript ? `<h4>Transcript</h4><div style="white-space:pre-line;font-size:14px;">${escapeHtml(sub.transcript)}</div>` : ""}`
  });
}

function openAnalysisPage(assignmentId) {
  const hw = getUnifiedAssignmentsList().find((a) => a.id === assignmentId);
  const sub = store.studentSubmissionsMap[assignmentId];
  if (!hw || !sub) return;

  document.getElementById("hw-list-view")?.classList.add("hidden");
  document.getElementById("hw-runner-view")?.classList.add("hidden");
  document.getElementById("hw-analysis-view")?.classList.remove("hidden");

  document.getElementById("analysis-title").textContent = `${hw.title} — Submission`;
  const pill = document.getElementById("analysis-status-pill");
  pill.textContent = sub.isLate ? "Submitted Late" : "Submitted On Time";
  pill.className = sub.isLate ? "badge badge-red" : "badge badge-green";

  const pct = Math.round((sub.rawScore / sub.totalQuestions) * 100);
  document.getElementById("ana-raw-score").textContent = `${sub.rawScore} / ${sub.totalQuestions}`;
  document.getElementById("ana-band-score").textContent = sub.bandScore ? `Band ${sub.bandScore}` : "Practice Drill";
  document.getElementById("ana-accuracy").textContent = `${pct}%`;

  const allImgs = Array.isArray(sub.screenshotUrls) ? sub.screenshotUrls : sub.screenshotUrl ? [sub.screenshotUrl] : [];
  document.getElementById("ana-screenshot-box").innerHTML =
    allImgs.length > 0
      ? allImgs
          .map(
            (url) =>
              `<a href="${escapeHtml(url)}" target="_blank" rel="noopener"><img src="${escapeHtml(url)}" alt="Result Screenshot" style="width:100%;border-radius:8px;border:1px solid var(--border);margin-bottom:8px;" /></a>`
          )
          .join("")
      : `<p class="muted">No screenshot attached.</p>`;

  const logged = Object.entries(sub.mistakeCounts || {}).filter(([, v]) => v > 0);
  document.getElementById("ana-type-breakdown").innerHTML =
    logged.length > 0
      ? logged
          .map(
            ([type, count]) => `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid var(--border);">
          <strong>${escapeHtml(MISTAKE_LABELS[type] || type)}</strong>
          <span class="badge badge-red">${plural(count, "mistake")}</span>
        </div>`
          )
          .join("")
      : `<p class="muted">No specific question-type mistakes logged for this test.</p>`;
}

export function renderStudentPunishmentsList() {
  const container = document.getElementById("student-punishments-container");
  if (!container) return;

  const pendingCount = store.cachedStudentPunishments.filter(
    (t) => t.status !== "verified" && t.status !== "submitted"
  ).length;
  const punBadge = document.getElementById("nav-pun-badge");
  if (punBadge) punBadge.textContent = pendingCount;

  if (store.cachedStudentPunishments.length === 0) {
    container.innerHTML = `<p class="muted center" style="padding:32px 0;">🎉 You have no active punishments or extra tasks!</p>`;
    return;
  }

  const extensions = store.currentStudentProfile?.deadlineExtensions || {};
  const returnedNotes = store.currentStudentProfile?.returnedNotes || {};

  container.innerHTML = store.cachedStudentPunishments
    .map((t) => {
      let detailStr = "";
      if (t.skill === "listening" || t.skill === "reading") detailStr = `${t.details.testCount || 1} test set(s)`;
      else if (t.skill === "speaking") detailStr = t.details.notes || "Speaking practice";
      else detailStr = t.details.instructions || t.details.promptText || "";

      const effectiveDue = extensions[t.id] || t.dueDate;
      const retNote = returnedNotes[t.id] || "";
      const isReturned = t.status !== "verified" && t.status !== "submitted" && Boolean(retNote || extensions[t.id]);

      const statusBadge =
        t.status === "verified"
          ? `<span class="badge badge-green">Completed & Verified</span>`
          : t.status === "submitted"
            ? `<span class="badge badge-blue">Submitted (Pending Review)</span>`
            : isReturned
              ? `<span class="badge badge-yellow">Returned • Extended Due ${formatDueDate(effectiveDue)}</span>`
              : `<span class="badge badge-red">Pending Due ${formatDueDate(effectiveDue)}</span>`;

      const feedbackHtml =
        isReturned && retNote
          ? `<div class="feedback-callout" style="border-left-color:var(--warning);background:var(--warning-soft);margin-top:6px;"><strong>Returned by Teacher:</strong> ${escapeHtml(retNote)}</div>`
          : "";

      const actionBtn =
        t.status === "verified" || t.status === "submitted"
          ? store.studentSubmissionsMap[t.id]
            ? viewWorkButton(t.id)
            : `<span class="muted" style="font-size:13px;">${t.status === "verified" ? "Completed" : "Submitted"}</span>`
          : `<button type="button" class="btn btn-primary btn-sm" data-action="start-punishment" data-id="${escapeHtml(t.id)}">${isReturned ? "Resubmit" : "Complete"}</button>`;

      return `
      <div class="hw-item">
        <div style="flex:1;">
          <span class="role-pill">${escapeHtml(t.skill.toUpperCase())}</span>
          <strong>${escapeHtml(t.reason)}</strong>
          <div style="font-size:13px;color:var(--text-secondary);margin-top:4px;">Instructions: ${escapeHtml(detailStr)}</div>
          <div class="hw-meta" style="margin-top:6px;"><span>Deadline: ${formatDueDate(effectiveDue)}</span>${statusBadge}</div>
          ${feedbackHtml}
        </div>
        <div>${actionBtn}</div>
      </div>`;
    })
    .join("");
}

function renderResourcesList(cat = "all") {
  const container = document.getElementById("resources-grid-container");
  if (!container) return;

  const sorted = [...store.resources]
    .filter((r) => cat === "all" || r.category === cat)
    .sort((a, b) => {
      const tA = parseResourceDate(a.addedAt).getTime();
      const tB = parseResourceDate(b.addedAt).getTime();
      if (tB !== tA) return tB - tA;
      return getResourceIdNum(b.id) - getResourceIdNum(a.id);
    });

  if (sorted.length === 0) {
    container.innerHTML = `<p class="muted center" style="padding:24px 0;">No resources added in this category yet.</p>`;
    return;
  }

  container.innerHTML = sorted
    .map((res) => {
      const isNew = isRecentlyAdded(res.addedAt, 10);
      const newBadge = isNew ? `<span class="badge-new">NEW</span>` : "";
      const dateLabel = res.addedAt
        ? `<div class="resource-date">Published: ${escapeHtml(formatPublishedDate(res.addedAt))}</div>`
        : "";

      const embedHtml = res.youtubeId
        ? `<div style="margin-top:12px;border-radius:10px;overflow:hidden;max-width:560px;border:1px solid var(--border);">
             <iframe width="100%" height="260" src="https://www.youtube.com/embed/${escapeHtml(res.youtubeId)}" title="${escapeHtml(res.title)}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe>
           </div>`
        : "";

      return `
      <div class="hw-item" style="flex-direction:column;align-items:stretch;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
          <div style="flex:1;min-width:220px;">
            <div class="resource-meta-row">
              <span class="badge badge-blue">${escapeHtml(res.category.toUpperCase())}</span>
              ${res.duration ? `<span class="role-pill">⏱ ${escapeHtml(res.duration)}</span>` : ""}
              ${newBadge}
            </div>
            <h3 style="margin-top:2px;margin-bottom:2px;">${escapeHtml(res.title)}</h3>
            ${dateLabel}
          </div>
          ${res.url ? `<a href="${escapeHtml(res.url)}" target="_blank" rel="noopener" class="btn btn-outline btn-sm">Open Link ↗</a>` : ""}
        </div>
        ${embedHtml}
        ${res.instructions ? `<div class="feedback-callout" style="white-space:pre-line;margin-top:12px;"><strong>How to Practice:</strong>\n${escapeHtml(res.instructions)}</div>` : ""}
      </div>`;
    })
    .join("");
}

export async function renderStatisticsPage() {
  await ensureStudentStatsDataLoaded();
  const subsArr = Object.values(store.studentSubmissionsMap);

  studentChartInstance = await buildScoreChart("student-score-chart", subsArr, store.studentMocksList, studentChartInstance);
  groupCompareChartInstance = await buildGroupCompareChart(
    "group-compare-chart",
    store.studentMocksList,
    store.groupStats?.mockBands,
    groupCompareChartInstance
  );

  const dynamicMyMistakes = computeDynamicMistakes(subsArr, 6);
  const myMistakeData =
    Object.keys(dynamicMyMistakes).length > 0
      ? dynamicMyMistakes
      : store.currentStudentProfile.permanentMistakes || {};

  renderMistakeBars(
    "dash-permanent-mistakes",
    myMistakeData,
    "No question-type mistakes logged yet.",
    "var(--danger)"
  );

  renderMistakeBars("group-common-mistakes", store.groupStats?.mistakeTotals || {}, "No group mistake data logged yet.", "var(--warning)");

  const yesterday = getTodayStr(-1);
  const myStats = store.currentStudentProfile.ankiStats || {};
  const classmates = (store.groupStats?.leaderboard || []).filter((u) => u.studentId !== store.currentStudentId);
  const rankedStudents = [
    ...classmates,
    {
      studentId: store.currentStudentId,
      fullName: store.currentStudentProfile.fullName,
      streak: myStats.streak,
      lastReviewedDate: myStats.lastReviewedDate,
      totalReviewed: myStats.totalReviewed
    }
  ]
    .map((u) => ({
      studentId: u.studentId,
      fullName: u.fullName,
      streak: u.lastReviewedDate && u.lastReviewedDate >= yesterday ? Number(u.streak) || 0 : 0,
      totalReviewed: Number(u.totalReviewed) || 0
    }))
    .sort((a, b) => b.streak - a.streak || b.totalReviewed - a.totalReviewed);

  const updatedEl = document.getElementById("group-stats-updated");
  if (updatedEl) {
    updatedEl.textContent = store.groupStats?.updatedAtMs
      ? `Classmates' figures as of ${formatDueDate(new Date(store.groupStats.updatedAtMs).toISOString())}.`
      : "Classmates' figures have not been published yet.";
  }

  document.getElementById("effort-leaderboard-tbody").innerHTML = rankedStudents
    .map((s, idx) => {
      const isMe = s.studentId === store.currentStudentId;
      const medal = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`;
      return `
      <tr style="${isMe ? "background:var(--primary-soft);" : ""}">
        <td><strong>${medal}</strong></td>
        <td>${escapeHtml(s.fullName)} ${isMe ? `<span class="badge badge-blue" style="margin-left:4px;">You</span>` : ""}</td>
        <td>🔥 ${plural(s.streak, "day")}</td>
        <td>${plural(s.totalReviewed, "card")}</td>
      </tr>`;
    })
    .join("");

  const feedbackItems = subsArr.filter((sub) => sub.teacherFeedback || sub.status === "graded");
  const fbContainer = document.getElementById("teacher-feedback-feed");

  if (feedbackItems.length === 0) {
    fbContainer.innerHTML = `<p class="muted">No teacher feedback yet. Once your teacher reviews your submissions, comments will appear here.</p>`;
  } else {
    const unified = getUnifiedAssignmentsList();
    fbContainer.innerHTML = feedbackItems
      .map((sub) => {
        const hw = unified.find((a) => a.id === sub.assignmentId);
        const pun = store.cachedStudentPunishments.find((p) => p.id === sub.assignmentId);
        const skillLabel = sub.skill ? sub.skill.charAt(0).toUpperCase() + sub.skill.slice(1) : "Task";
        const fallbackTitle = sub.assignmentId?.startsWith("PUN_")
          ? `Remedial ${skillLabel} Task`
          : sub.assignmentId?.startsWith("CUSTOMHW_")
            ? `Custom ${skillLabel} Homework`
            : sub.assignmentId;
        const title = sub.assignmentTitle || hw?.title || pun?.reason || fallbackTitle;
        const bandPill = sub.bandScore
          ? `<span class="badge badge-green">Band ${sub.bandScore}</span>`
          : `<span class="badge badge-green">Checked</span>`;
        return `
        <div class="hw-item" style="flex-direction:column;align-items:stretch;padding:14px 16px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong>${escapeHtml(title)}</strong>
            ${bandPill}
          </div>
          ${
            sub.teacherFeedback
              ? `<div class="feedback-callout" style="margin-top:8px;">${escapeHtml(sub.teacherFeedback)}</div>`
              : `<span class="muted" style="font-size:13px;margin-top:4px;margin-bottom:0;">Verified by teacher (no written note).</span>`
          }
          <div style="margin-top:10px;">${viewWorkButton(sub.assignmentId)}</div>
        </div>`;
      })
      .join("");
  }

  const mocksTbody = document.getElementById("student-mocks-tbody");
  if (store.studentMocksList.length === 0) {
    mocksTbody.innerHTML = `<tr><td colspan="7" class="muted center">No mock exam scores recorded yet.</td></tr>`;
  } else {
    mocksTbody.innerHTML = [...store.studentMocksList]
      .reverse()
      .map(
        (m) => `
      <tr>
        <td>${escapeHtml(m.date || "—")}</td>
        <td><strong>${escapeHtml(m.mockTitle)}</strong></td>
        <td>${m.listening}</td>
        <td>${m.reading}</td>
        <td>${m.writing}</td>
        <td>${m.speaking}</td>
        <td><span class="badge badge-blue">Band ${m.overall}</span></td>
      </tr>`
      )
      .join("");
  }
}
