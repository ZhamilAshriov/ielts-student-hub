import {
  createUserWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  doc,
  setDoc,
  getDoc,
  updateDoc,
  deleteDoc,
  collection,
  getDocs,
  query,
  where,
  serverTimestamp,
  writeBatch,
  deleteField,
  FieldPath
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db, getSecondaryAuth, LOGIN_DOMAIN } from "./firebase.js";
import { store } from "./store.js";
import {
  escapeHtml,
  notify,
  withLoading,
  getTodayStr,
  formatDueDate,
  parseLocalDeadline,
  loadExternalScript
} from "./utils.js";
import { uploadImagesToCloudinary } from "./submissions.js";
import { normalizeStudent, normalizeSubmission, normalizeAttendance, normalizeIntegrity } from "./sanitize.js";
import {
  MISTAKE_LABELS,
  MOCK_SKILLS,
  rawToIeltsBand,
  calcOverallIelts,
  buildScoreChart,
  computeDynamicMistakes,
  sumMistakeTotals,
  renderMistakeBars
} from "./charts.js";
import {
  sortAnnouncementsList,
  formatAnnouncementDate,
  getAnnouncementBadgeClass,
  buildAnnouncementReactionsHtml,
  toggleAnnouncementReaction
} from "./announcements.js";
import { ASSIGNMENTS } from "./assignments-data.js";
import { toCloudinaryThumb, toCloudinaryMp3, imagesHtml, audioPlayersHtml, taskQuestionHtml, submittedWorkHtml, openModal } from "./work-view.js";
import { getWritingTaskType, getWritingImages, toGradingImageUrl, buildWritingParts } from "./writing-grading.js";

const QRCODE_JS_CDN = "https://cdn.jsdelivr.net/npm/qrcode@1.5.1/build/qrcode.min.js";

let inspectorChartInstance = null;
let showArchivedCustomHw = false;
let showArchivedMatrixHw = false;
let showArchivedGraded = false;
let teacherListenersBound = false;
let mocksLoaded = false;
let groupMocksSeen = false;
let gradingSkillFilter = "all";
let editingAnnouncementId = null;
let editingHwIds = null;
let editingHwExistingImages = [];
let editingHwTargetLabel = "";
let renderedHwGroups = new Map();
let dailyTrackerFilter = "all"; // "all" | "missed-both" | "missed-anki" | "missed-spk" | "done-both"
let dailyTrackerSearch = "";
let dailyTrackerSort = "urgent";

export function initTeacherModule() {
  if (!teacherListenersBound) {
    bindTeacherStaticListeners();
    bindTeacherDelegatedClicks();
    teacherListenersBound = true;
  }
  loadTeacherData();
}

function bindTeacherStaticListeners() {
  const hwSkillSel = document.getElementById("hw-skill-select");
  if (hwSkillSel) {
    hwSkillSel.addEventListener("change", () => renderSkillConfigForm("hw-skill-select", "hw-config-container"));
    renderSkillConfigForm("hw-skill-select", "hw-config-container");
  }

  const punSkillSel = document.getElementById("pun-skill-select");
  if (punSkillSel) {
    punSkillSel.addEventListener("change", () => renderSkillConfigForm("pun-skill-select", "pun-config-container"));
    renderSkillConfigForm("pun-skill-select", "pun-config-container");
  }

  document.getElementById("assign-hw-form")?.addEventListener("submit", handleAssignHomework);
  document.getElementById("assign-pun-form")?.addEventListener("submit", handleAssignPunishment);
  document.getElementById("create-student-form")?.addEventListener("submit", handleCreateStudent);
  document.getElementById("announcement-form")?.addEventListener("submit", handlePostAnnouncement);
  document.getElementById("mock-score-form")?.addEventListener("submit", handleSaveMockScore);

  document.getElementById("close-inspector-btn")?.addEventListener("click", () => {
    document.getElementById("teacher-inspector-card")?.classList.add("hidden");
  });

  document.getElementById("refresh-hw-btn")?.addEventListener("click", loadTeacherData);
  document.getElementById("refresh-pun-btn")?.addEventListener("click", loadTeacherData);
  document.getElementById("refresh-ann-btn")?.addEventListener("click", loadTeacherData);
  document.getElementById("refresh-roster-btn")?.addEventListener("click", loadTeacherData);
  document.getElementById("class-goal-btn")?.addEventListener("click", openClassGoalForm);
  document.getElementById("refresh-matrix-btn")?.addEventListener("click", loadTeacherData);
  document.getElementById("refresh-grading-btn")?.addEventListener("click", loadTeacherData);
  document.getElementById("refresh-attendance-table-btn")?.addEventListener("click", renderTeacherAttendanceManager);
  document.getElementById("refresh-daily-tracker-btn")?.addEventListener("click", loadTeacherData);
  document.getElementById("copy-daily-pending-btn")?.addEventListener("click", copyDailyPendingList);
  document.getElementById("daily-tracker-search")?.addEventListener("input", (e) => {
    dailyTrackerSearch = e.target.value.trim().toLowerCase();
    renderTeacherDailyTracker();
  });
  document.getElementById("daily-tracker-sort")?.addEventListener("change", (e) => {
    dailyTrackerSort = e.target.value;
    renderTeacherDailyTracker();
  });

  ["refresh-roster-btn", "refresh-attendance-table-btn"].forEach((anchorId) => {
    const anchor = document.getElementById(anchorId);
    if (anchor && !anchor.parentElement?.querySelector(`[data-action="print-all-reports"]`)) {
      const btnRu = document.createElement("button");
      btnRu.type = "button";
      btnRu.className = "btn btn-primary btn-sm";
      btnRu.style.marginLeft = "0";
      btnRu.dataset.action = "print-all-reports";
      btnRu.dataset.lang = "ru";
      btnRu.textContent = "🖨️ Отчёт (RU)";

      const btnEn = document.createElement("button");
      btnEn.type = "button";
      btnEn.className = "btn btn-outline btn-sm";
      btnEn.style.marginLeft = "0";
      btnEn.dataset.action = "print-all-reports";
      btnEn.dataset.lang = "en";
      btnEn.textContent = "🖨️ Report (EN)";

      anchor.insertAdjacentElement("afterend", btnEn);
      anchor.insertAdjacentElement("afterend", btnRu);
    }
  });
}

function bindTeacherDelegatedClicks() {
  document.getElementById("app-shell")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn || store.role !== "teacher") return;
    try {
      await handleTeacherAction(btn);
    } catch (err) {
      console.error("Teacher action failed:", err);
      if (!err.notified) notify(`That did not work: ${err.message}`, "error");
    }
  });

  document.getElementById("app-shell")?.addEventListener("change", (e) => {
    const sel = e.target.closest("[data-action='toggle-writing-task']");
    if (!sel) return;
    toggleWritingTaskConfig(sel, sel.dataset.containerId);
  });
}

async function handleTeacherAction(btn) {
  const action = btn.dataset.action;

  if (action === "toggle-reaction") {
    await toggleAnnouncementReaction(btn.dataset.docId, btn.dataset.emoji, () =>
      renderTeacherAnnouncementsList(store.cachedAnnouncements)
    );
  } else if (action === "inspect-student") {
    await inspectStudent(btn.dataset.studentId);
  } else if (action === "edit-goal") {
    openGoalForm(btn.dataset.studentId);
  } else if (action === "undo-student-speaking") {
    await undoStudentSpeakingToday(btn.dataset.studentId);
  } else if (action === "edit-ann") {
    startEditAnnouncement(btn.dataset.docId);
  } else if (action === "cancel-edit-ann") {
    resetAnnouncementEditor();
  } else if (action === "delete-ann") {
    await deleteAnnouncement(btn.dataset.docId);
  } else if (action === "toggle-archived-hw") {
    showArchivedCustomHw = !showArchivedCustomHw;
    renderTeacherCustomHw(store.cachedTeacherHw, store.cachedStudents);
  } else if (action === "edit-hw") {
    startEditHomework(btn.dataset.groupKey);
  } else if (action === "cancel-edit-hw") {
    resetHwEditor();
  } else if (action === "remove-hw-edit-img") {
    editingHwExistingImages.splice(Number(btn.dataset.idx), 1);
    renderHwEditImagesPreview();
  } else if (action === "view-hw-submissions") {
    openHwSubmissionsModal(btn.dataset.groupKey);
  } else if (action === "toggle-archived-matrix") {
    showArchivedMatrixHw = !showArchivedMatrixHw;
    renderTeacherHwMatrix(store.cachedStudents, store.cachedSubmissions);
  } else if (action === "toggle-archived-graded") {
    showArchivedGraded = !showArchivedGraded;
    renderTeacherGradingQueue(store.cachedStudents, store.cachedSubmissions);
  } else if (action === "delete-dynamic-task") {
    await deleteDynamicTask(btn.dataset.id, btn.dataset.collection);
  } else if (action === "quick-punish") {
    quickAssignPunishment(btn.dataset.studentId, btn.dataset.skill);
  } else if (action === "save-grade") {
    await saveTeacherGrade(btn.dataset.docId, btn.dataset.assignmentId, btn.dataset.noBand === "true");
  } else if (action === "unverify-grade") {
    await unverifyTeacherGrade(btn.dataset.docId, btn.dataset.assignmentId);
  } else if (action === "delete-submission") {
    await deleteSubmission(btn.dataset.docId, btn.dataset.assignmentId);
  } else if (action === "return-submission") {
    returnSubmissionForRedo(btn.dataset.docId, btn.dataset.assignmentId);
  } else if (action === "ai-eval-writing") {
    await evaluateWritingSubmission(btn.dataset.docId);
  } else if (action === "ai-eval-speaking") {
    await transcribeAndEvaluateSpeaking(btn.dataset.docId);
  } else if (action === "set-gemini-key") {
    setTeacherGeminiKey();
  } else if (action === "filter-grading-skill") {
    gradingSkillFilter = btn.dataset.skill;
    renderTeacherGradingQueue(store.cachedStudents, store.cachedSubmissions);
  } else if (action === "filter-daily-tracker") {
    dailyTrackerFilter = btn.dataset.filter;
    renderTeacherDailyTracker();
  } else if (action === "print-all-reports") {
    await openPrintableTeacherReports(btn.dataset.lang || "ru");
  }
}

export async function ensureTeacherMocksLoaded(force = false) {
  if (mocksLoaded && !force) return;
  const mocksSnap = await getDocs(collection(db, "mockScores"));
  const mocks = [];
  mocksSnap.forEach((d) => mocks.push({ docId: d.id, ...d.data() }));
  mocks.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  store.cachedMocks = mocks;
  mocksLoaded = true;
  groupMocksSeen = true;
  renderRecentMocksTable(store.cachedStudents, store.cachedMocks);
}

export async function loadTeacherData() {
  mocksLoaded = false;
  const [usersSnap, subsSnap, annSnap, customHwSnap, punSnap] = await Promise.all([
    getDocs(collection(db, "users")),
    getDocs(collection(db, "submissions")),
    getDocs(collection(db, "announcements")),
    getDocs(collection(db, "customAssignments")),
    getDocs(collection(db, "punishments"))
  ]);

  const students = [];
  usersSnap.forEach((d) => {
    if (d.data().role === "student") students.push(normalizeStudent(d.data(), d.id));
  });
  students.sort((a, b) => a.studentId.localeCompare(b.studentId));
  store.cachedStudents = students;

  const submissions = [];
  subsSnap.forEach((d) => submissions.push(normalizeSubmission(d.data(), d.id)));
  store.cachedSubmissions = submissions;

  const rawAnns = [];
  annSnap.forEach((d) => rawAnns.push({ docId: d.id, ...d.data() }));
  store.cachedAnnouncements = sortAnnouncementsList(rawAnns);

  const teacherHw = [];
  customHwSnap.forEach((d) => teacherHw.push(d.data()));
  teacherHw.sort((a, b) => (b.dueDate || "").localeCompare(a.dueDate || ""));
  store.cachedTeacherHw = teacherHw;

  const teacherPuns = [];
  punSnap.forEach((d) => teacherPuns.push(d.data()));
  teacherPuns.sort((a, b) => (b.dueDate || "").localeCompare(a.dueDate || ""));
  store.cachedTeacherPunishments = teacherPuns;

  renderTeacherRoster(store.cachedStudents);
  renderTeacherHwMatrix(store.cachedStudents, store.cachedSubmissions);
  renderTeacherGradingQueue(store.cachedStudents, store.cachedSubmissions);
  populateMockStudentDropdown(store.cachedStudents);
  populateTargetDropdowns(store.cachedStudents);
  renderTeacherAnnouncementsList(store.cachedAnnouncements);
  renderTeacherCustomHw(store.cachedTeacherHw, store.cachedStudents);
  renderTeacherPunishments(store.cachedTeacherPunishments, store.cachedStudents);
  renderTeacherDailyTracker();
  publishGroupStats();
}

// Students may not read each other's records, so the teacher's app publishes the group
// averages, mistake totals and leaderboard that the student Statistics page shows.
async function publishGroupStats() {
  try {
    if (!groupMocksSeen) await ensureTeacherMocksLoaded();

    const mistakeTotals = sumMistakeTotals(store.cachedSubmissions);

    const latestByStudent = {};
    store.cachedMocks.forEach((m) => {
      const prev = latestByStudent[m.studentId];
      if (!prev || (m.date || "") > (prev.date || "")) latestByStudent[m.studentId] = m;
    });
    const latest = Object.values(latestByStudent);
    const avg = {};
    const max = {};
    MOCK_SKILLS.forEach((key) => {
      const values = latest.map((m) => Number(m[key]) || 0);
      avg[key] = values.length ? Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(1)) : 0;
      max[key] = Math.max(0, ...values);
    });

    const summary = {
      leaderboard: store.cachedStudents.map((s) => ({
        studentId: s.studentId,
        fullName: s.fullName,
        streak: s.ankiStats.streak,
        lastReviewedDate: s.ankiStats.lastReviewedDate,
        totalReviewed: s.ankiStats.totalReviewed
      })),
      mistakeTotals,
      mockBands: { avg, max }
    };
    await setDoc(doc(db, "groupStats", "summary"), { ...summary, updatedAtMs: Date.now() });
  } catch (err) {
    console.error("Group statistics were not published:", err);
  }
}

function populateTargetDropdowns(students) {
  const optionsHtml =
    `<option value="">-- Choose Target --</option><option value="ALL">📢 All Students (Whole Class Broadcast)</option>` +
    students.map((s) => `<option value="${escapeHtml(s.studentId)}">${escapeHtml(s.studentId)} — ${escapeHtml(s.fullName)}</option>`).join("");
  const hwSel = document.getElementById("hw-target-select");
  const punSel = document.getElementById("pun-target-select");
  if (hwSel) hwSel.innerHTML = optionsHtml;
  if (punSel) punSel.innerHTML = optionsHtml;
}

function renderSkillConfigForm(skillSelectId, containerId) {
  const skill = document.getElementById(skillSelectId)?.value;
  const container = document.getElementById(containerId);
  if (!container) return;

  if (skill === "listening" || skill === "reading") {
    container.innerHTML = `<div class="form-group"><label>Number of Test Sets / Passages</label><input type="number" class="config-count" min="1" max="10" value="1" required /></div>`;
  } else if (skill === "writing") {
    container.innerHTML = `
      <div class="form-group">
        <label>Writing Task Type</label>
        <select class="config-w-task" data-action="toggle-writing-task" data-container-id="${containerId}">
          <option value="task1">Task 1 (Chart / Graph / Diagram - Requires Image Upload)</option>
          <option value="task2">Task 2 (Essay - Custom Title & Prompt)</option>
        </select>
      </div>
      <div class="config-writing-subfields">
        <div class="form-group"><label>Task 1 Title / Instructions</label><input type="text" class="config-w-title" placeholder="e.g. Summarize the line graph below" required /></div>
      </div>`;
  } else if (skill === "speaking") {
    container.innerHTML = `
      <div class="form-group"><label>Speaking Questions / Topics</label><textarea class="config-spk-questions" rows="3" placeholder="Enter questions here..." required></textarea></div>
      <div class="form-group"><label>Notes & Instructions for Students</label><textarea class="config-spk-notes" rows="2" placeholder="e.g. Speak for 2 full minutes. Record clearly." required></textarea></div>`;
  } else if (skill === "grammar") {
    container.innerHTML = `
      <div class="form-group"><label>Grammar Instructions / Title</label><input type="text" class="config-g-title" placeholder="e.g. Grammar Book: Sections 1-6" required /></div>
      <div class="form-group"><label>Detailed Notes for Students</label><textarea class="config-g-notes" rows="2" placeholder="e.g. Complete exercises and upload a clear photo."></textarea></div>`;
  } else if (skill === "other") {
    container.innerHTML = `
      <div class="form-group"><label>Task Title / Topic</label><input type="text" class="config-o-title" placeholder="e.g. Vocabulary Workbook Unit 3" required /></div>
      <div class="form-group"><label>Task Instructions</label><textarea class="config-o-notes" rows="2" placeholder="e.g. Write your answers in the response box..."></textarea></div>`;
  }
}

function toggleWritingTaskConfig(selectEl, containerId) {
  const container = document.getElementById(containerId);
  const subfields = container?.querySelector(".config-writing-subfields");
  if (!subfields) return;

  if (selectEl.value === "task1") {
    subfields.innerHTML = `<div class="form-group"><label>Task 1 Title / Instructions</label><input type="text" class="config-w-title" placeholder="e.g. Summarize the line graph below" required /></div>`;
  } else {
    subfields.innerHTML = `
      <div class="form-group"><label>Task 2 Essay Title</label><input type="text" class="config-w-title" placeholder="e.g. Opinion Essay: Remote Work" required /></div>
      <div class="form-group"><label>Essay Prompt / Question</label><textarea class="config-w-prompt" rows="3" placeholder="Enter the full essay prompt here..." required></textarea></div>`;
  }
}

function extractDynamicFormDetails(skill, containerId) {
  const container = document.getElementById(containerId);
  let title = "";
  let details = {};

  if (skill === "listening" || skill === "reading") {
    const count = container.querySelector(".config-count").value;
    title = `${count}x ${skill.toUpperCase()} Test Set(s)`;
    details = { testCount: Number(count) };
  } else if (skill === "writing") {
    const isTask1 = container.querySelector(".config-w-task").value === "task1";
    title = container.querySelector(".config-w-title").value.trim();
    details = isTask1
      ? { taskType: "task1", title }
      : { taskType: "task2", title, promptText: container.querySelector(".config-w-prompt").value.trim() };
  } else if (skill === "speaking") {
    title = "Speaking Practice & Questions";
    details = {
      questions: container.querySelector(".config-spk-questions").value.trim(),
      notes: container.querySelector(".config-spk-notes").value.trim()
    };
  } else if (skill === "grammar") {
    title = container.querySelector(".config-g-title").value.trim();
    details = { instructions: container.querySelector(".config-g-notes").value.trim() };
  } else if (skill === "other") {
    title = container.querySelector(".config-o-title").value.trim();
    details = { instructions: container.querySelector(".config-o-notes").value.trim() };
  }
  return { title, details };
}

function toDatetimeLocalValue(isoStr) {
  if (!isoStr) return `${getTodayStr()}T23:59`;
  const m = String(isoStr).match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/);
  if (m) return m[1];
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return `${getTodayStr()}T23:59`;
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function renderHwEditImagesPreview() {
  const fileInput = document.getElementById("hw-attach-images");
  if (!fileInput || !fileInput.parentElement) return;

  let wrap = document.getElementById("hw-edit-images-preview");
  if (!editingHwIds || editingHwExistingImages.length === 0) {
    wrap?.remove();
    return;
  }

  if (!wrap) {
    wrap = document.createElement("div");
    wrap.id = "hw-edit-images-preview";
    wrap.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;";
    fileInput.insertAdjacentElement("afterend", wrap);
  }

  wrap.innerHTML = editingHwExistingImages
    .map(
      (url, idx) => `
      <div style="position:relative;border:1px solid var(--border);border-radius:8px;padding:4px;background:#fff;">
        <img src="${escapeHtml(toCloudinaryThumb(url, 180))}" alt="Attached" style="height:64px;width:64px;object-fit:cover;border-radius:6px;display:block;" />
        <button type="button" data-action="remove-hw-edit-img" data-idx="${idx}" title="Remove image"
          style="position:absolute;top:-6px;right:-6px;width:20px;height:20px;border-radius:999px;border:1px solid var(--danger-border);background:var(--danger-soft);color:var(--danger-text);font-size:11px;font-weight:700;cursor:pointer;line-height:1;">✕</button>
      </div>`
    )
    .join("");
}

function startEditHomework(groupKey) {
  const group = renderedHwGroups.get(groupKey);
  if (!group || !group.items.length) return;

  const first = group.items[0];
  editingHwIds = group.items.map((item) => item.id);
  editingHwExistingImages = Array.isArray(first.imageUrls) ? [...first.imageUrls] : [];
  editingHwTargetLabel = group.items.length > 1 ? `Group (${group.items.length} students)` : first.studentId;

  const targetSel = document.getElementById("hw-target-select");
  if (targetSel) {
    targetSel.value = group.items.length > 1 ? "ALL" : first.studentId;
    targetSel.disabled = true;
  }

  const skillSel = document.getElementById("hw-skill-select");
  if (skillSel) {
    skillSel.value = first.skill || "other";
    renderSkillConfigForm("hw-skill-select", "hw-config-container");
  }

  const container = document.getElementById("hw-config-container");
  if (container) {
    if (first.skill === "listening" || first.skill === "reading") {
      const inp = container.querySelector(".config-count");
      if (inp) inp.value = first.details?.testCount || 1;
    } else if (first.skill === "writing") {
      const taskSel = container.querySelector(".config-w-task");
      const taskType = first.details?.taskType === "task2" ? "task2" : "task1";
      if (taskSel) {
        taskSel.value = taskType;
        toggleWritingTaskConfig(taskSel, "hw-config-container");
      }
      const titleInp = container.querySelector(".config-w-title");
      if (titleInp) titleInp.value = first.details?.title || first.title || "";
      if (taskType === "task2") {
        const promptInp = container.querySelector(".config-w-prompt");
        if (promptInp) promptInp.value = first.details?.promptText || "";
      }
    } else if (first.skill === "speaking") {
      const qInp = container.querySelector(".config-spk-questions");
      const nInp = container.querySelector(".config-spk-notes");
      if (qInp) qInp.value = first.details?.questions || "";
      if (nInp) nInp.value = first.details?.notes || "";
    } else if (first.skill === "grammar") {
      const tInp = container.querySelector(".config-g-title");
      const nInp = container.querySelector(".config-g-notes");
      if (tInp) tInp.value = first.title || "";
      if (nInp) nInp.value = first.details?.instructions || "";
    } else {
      const tInp = container.querySelector(".config-o-title");
      const nInp = container.querySelector(".config-o-notes");
      if (tInp) tInp.value = first.title || "";
      if (nInp) nInp.value = first.details?.instructions || "";
    }
  }

  const dueEl = document.getElementById("hw-duedate");
  if (dueEl) dueEl.value = toDatetimeLocalValue(first.dueDate);

  const fileInput = document.getElementById("hw-attach-images");
  if (fileInput) fileInput.value = "";
  renderHwEditImagesPreview();

  const btn = document.getElementById("assign-hw-btn");
  if (btn) btn.textContent = group.items.length > 1 ? `Save Changes (${group.items.length} students)` : "Save Changes";

  const msgEl = document.getElementById("hw-assign-msg");
  if (msgEl) {
    msgEl.style.color = "var(--primary)";
    msgEl.textContent = `Editing: ${first.title} — ${editingHwTargetLabel}. Select new images only if you want to add more.`;
  }

  let cancelBtn = document.getElementById("cancel-edit-hw-btn");
  if (!cancelBtn && btn?.parentElement) {
    cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.id = "cancel-edit-hw-btn";
    cancelBtn.className = "btn btn-outline btn-full";
    cancelBtn.style.marginTop = "8px";
    cancelBtn.dataset.action = "cancel-edit-hw";
    cancelBtn.textContent = "Cancel Edit";
    btn.insertAdjacentElement("afterend", cancelBtn);
  }

  document.getElementById("assign-hw-form")?.scrollIntoView({ behavior: "smooth" });
}

function resetHwEditor() {
  editingHwIds = null;
  editingHwExistingImages = [];
  editingHwTargetLabel = "";

  document.getElementById("assign-hw-form")?.reset();
  const targetSel = document.getElementById("hw-target-select");
  if (targetSel) targetSel.disabled = false;

  const dueEl = document.getElementById("hw-duedate");
  if (dueEl) dueEl.value = `${getTodayStr()}T23:59`;

  renderSkillConfigForm("hw-skill-select", "hw-config-container");
  document.getElementById("hw-edit-images-preview")?.remove();

  const btn = document.getElementById("assign-hw-btn");
  if (btn) btn.textContent = "Publish Homework 🚀";
  document.getElementById("cancel-edit-hw-btn")?.remove();
}

async function handleAssignHomework(e) {
  e.preventDefault();
  const btn = document.getElementById("assign-hw-btn");
  const msgEl = document.getElementById("hw-assign-msg");
  const target = document.getElementById("hw-target-select").value;
  const skill = document.getElementById("hw-skill-select").value;
  const dueDate = document.getElementById("hw-duedate").value;
  const isEditing = Array.isArray(editingHwIds) && editingHwIds.length > 0;

  if ((!isEditing && !target) || !dueDate) {
    return notify("Please select a target and deadline.", "warning");
  }

  const { title, details } = extractDynamicFormDetails(skill, "hw-config-container");
  msgEl.textContent = "";

  let editCompleted = false;
  let editSummary = "";

  await withLoading(btn, isEditing ? "Saving..." : "Publishing...", async () => {
    const uploadedUrls = await uploadImagesToCloudinary("hw-attach-images", false);

    if (isEditing) {
      const nextImageUrls = [...editingHwExistingImages, ...uploadedUrls];
      const idsToUpdate = [...editingHwIds];
      const targetLabel = editingHwTargetLabel;

      await Promise.all(
        idsToUpdate.map((taskId) =>
          updateDoc(doc(db, "customAssignments", taskId), {
            skill,
            title,
            details,
            imageUrls: nextImageUrls,
            dueDate,
            updatedAtMs: Date.now()
          })
        )
      );

      editCompleted = true;
      editSummary = `Updated "${title}" for ${targetLabel}!`;
      notify("Homework updated!", "success");
    } else {
      let activeWeek = "Current Assignments";
      if (ASSIGNMENTS.length > 0) {
        const upcoming = ASSIGNMENTS.find((a) => parseLocalDeadline(a.dueDate) >= new Date());
        activeWeek = upcoming ? upcoming.week : ASSIGNMENTS[ASSIGNMENTS.length - 1].week;
      }

      const targets = target === "ALL" ? store.cachedStudents.map((s) => s.studentId) : [target];
      const batchId = `B_${Date.now()}`;
      for (const studentId of targets) {
        const taskId = `CUSTOMHW_${studentId}_${Date.now()}`;
        await setDoc(doc(db, "customAssignments", taskId), {
          id: taskId,
          batchId,
          studentId,
          skill,
          title,
          details,
          imageUrls: uploadedUrls,
          dueDate,
          week: activeWeek,
          status: "pending",
          createdAt: serverTimestamp()
        });
      }

      msgEl.style.color = "var(--success)";
      msgEl.textContent = target === "ALL" ? "Successfully broadcasted homework!" : `Assigned to ${target}!`;
      notify("Homework published!", "success");
      e.target.reset();
      document.getElementById("hw-duedate").value = `${getTodayStr()}T23:59`;
      renderSkillConfigForm("hw-skill-select", "hw-config-container");
    }

    await loadTeacherData();
  });

  if (editCompleted) {
    resetHwEditor();
    msgEl.style.color = "var(--success)";
    msgEl.textContent = editSummary;
  }
}

function openHwSubmissionsModal(groupKey) {
  const group = renderedHwGroups.get(groupKey);
  if (!group) return;

  const nameMap = {};
  store.cachedStudents.forEach((s) => {
    nameMap[s.studentId] = s.fullName;
  });

  const subByKey = new Map();
  store.cachedSubmissions.forEach((sub) => {
    if (sub.assignmentId && sub.studentId) {
      subByKey.set(`${sub.assignmentId}_${sub.studentId}`, sub);
    }
  });

  const submitted = [];
  const pending = [];

  [...group.items]
    .sort((a, b) => a.studentId.localeCompare(b.studentId))
    .forEach((item) => {
      const sub = subByKey.get(`${item.id}_${item.studentId}`);
      const isDone = Boolean(sub) || item.status === "submitted" || item.status === "verified";
      const entry = {
        studentId: item.studentId,
        fullName: nameMap[item.studentId] || item.studentId,
        item,
        sub
      };
      if (isDone) submitted.push(entry);
      else pending.push(entry);
    });

  document.getElementById("hw-status-modal-overlay")?.remove();

  const overlay = document.createElement("div");
  overlay.id = "hw-status-modal-overlay";
  overlay.style.cssText = `
    position: fixed; inset: 0; background: rgba(15, 23, 42, 0.5);
    display: flex; align-items: center; justify-content: center;
    padding: 16px; z-index: 9999; backdrop-filter: blur(2px);
  `;

  const submittedRowsHtml =
    submitted.length === 0
      ? `<p class="muted" style="margin:8px 0 0;">No submissions yet.</p>`
      : submitted
          .map(({ studentId, fullName, item, sub }) => {
            const isVerified = sub?.status === "graded" || item.status === "verified";
            const bandTxt = sub?.bandScore != null ? ` • Band ${escapeHtml(sub.bandScore)}` : "";
            const badgeHtml = isVerified
              ? `<span class="badge badge-green">Verified${bandTxt}</span>`
              : sub?.isLate
                ? `<span class="badge badge-yellow">Late${bandTxt}</span>`
                : `<span class="badge badge-blue">Submitted${bandTxt}</span>`;
            const whenTxt = sub?.submittedAt?.toDate
              ? `<div class="muted" style="font-size:11px;margin:2px 0 0;">${escapeHtml(formatDueDate(sub.submittedAt.toDate().toISOString()))}</div>`
              : "";
            return `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border);">
                <div style="min-width:0;">
                  <div style="font-size:13px;"><strong>${escapeHtml(studentId)}</strong> — ${escapeHtml(fullName)}</div>
                  ${whenTxt}
                </div>
                ${badgeHtml}
              </div>`;
          })
          .join("");

  const pendingRowsHtml =
    pending.length === 0
      ? `<p style="color:var(--success-text);font-weight:600;font-size:13px;margin:8px 0 0;">🎉 Everyone submitted!</p>`
      : pending
          .map(
            ({ studentId, fullName }) => `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border);">
              <div style="font-size:13px;"><strong>${escapeHtml(studentId)}</strong> — ${escapeHtml(fullName)}</div>
              <span class="badge badge-red">Pending</span>
            </div>`
          )
          .join("");

  overlay.innerHTML = `
    <div style="background:#fff;border:1px solid var(--border);border-radius:16px;max-width:740px;width:100%;max-height:84vh;display:flex;flex-direction:column;box-shadow:var(--shadow-md);overflow:hidden;">
      <div style="padding:18px 22px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
            <span class="role-pill">${escapeHtml(group.skill.toUpperCase())}</span>
            <span class="badge badge-blue">${submitted.length} / ${group.items.length} Done</span>
            <span class="muted" style="font-size:12px;margin:0;">Due: ${escapeHtml(formatDueDate(group.dueDate))}</span>
          </div>
          <h3 style="margin:0;font-size:16px;">${escapeHtml(group.title)}</h3>
        </div>
        <button type="button" id="hw-modal-close-x" style="background:none;border:none;font-size:20px;cursor:pointer;color:var(--muted);line-height:1;">✕</button>
      </div>
      <div style="padding:18px 22px;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:18px;">
        <div style="background:var(--success-soft);border:1px solid var(--success-border);border-radius:10px;padding:12px 14px;">
          <div style="font-weight:700;font-size:13px;color:var(--success-text);margin-bottom:6px;">✓ Submitted (${submitted.length})</div>
          <div style="background:#fff;border:1px solid var(--border);border-radius:8px;padding:0 12px;">${submittedRowsHtml}</div>
        </div>
        <div style="background:#f8fafc;border:1px solid var(--border);border-radius:10px;padding:12px 14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
            <span style="font-weight:700;font-size:13px;color:var(--text);">Not Submitted (${pending.length})</span>
            ${pending.length > 0 ? `<button type="button" class="btn btn-outline btn-sm" id="hw-modal-copy-pending" style="padding:3px 9px;font-size:11.5px;">Copy list</button>` : ""}
          </div>
          <div style="background:#fff;border:1px solid var(--border);border-radius:8px;padding:0 12px;">${pendingRowsHtml}</div>
        </div>
      </div>
      <div style="padding:14px 22px;border-top:1px solid var(--border);display:flex;justify-content:flex-end;gap:8px;background:#f8fafc;">
        <button type="button" class="btn btn-outline btn-sm" id="hw-modal-edit-btn">Edit HW</button>
        <button type="button" class="btn btn-primary btn-sm" id="hw-modal-close-btn">Close</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  const onEsc = (ev) => {
    if (ev.key === "Escape") closeModal();
  };
  const closeModal = () => {
    document.removeEventListener("keydown", onEsc);
    overlay.remove();
  };

  document.addEventListener("keydown", onEsc);
  document.getElementById("hw-modal-close-x")?.addEventListener("click", closeModal);
  document.getElementById("hw-modal-close-btn")?.addEventListener("click", closeModal);
  overlay.addEventListener("click", (ev) => {
    if (ev.target === overlay) closeModal();
  });

  document.getElementById("hw-modal-edit-btn")?.addEventListener("click", () => {
    closeModal();
    startEditHomework(groupKey);
  });

  document.getElementById("hw-modal-copy-pending")?.addEventListener("click", async () => {
    const text =
      `Pending — ${group.title}:\n` +
      pending.map((p) => `${p.studentId} — ${p.fullName}`).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      notify("Pending list copied!", "success");
    } catch {
      notify("Could not copy automatically.", "warning");
    }
  });
}

async function handleAssignPunishment(e) {
  e.preventDefault();
  const btn = document.getElementById("assign-pun-btn");
  const msgEl = document.getElementById("pun-assign-msg");
  const target = document.getElementById("pun-target-select").value;
  const skill = document.getElementById("pun-skill-select").value;
  const dueDate = document.getElementById("pun-duedate").value;
  if (!target || !dueDate) return notify("Please select a target and deadline.", "warning");

  let { title, details } = extractDynamicFormDetails(skill, "pun-config-container");
  title = `Extra/Remedial: ${title}`;
  msgEl.textContent = "";

  await withLoading(btn, "Assigning...", async () => {
    const targets = target === "ALL" ? store.cachedStudents.map((s) => s.studentId) : [target];
    const batchId = `B_${Date.now()}`;
    for (const studentId of targets) {
      const taskId = `PUN_${studentId}_${Date.now()}`;
      await setDoc(doc(db, "punishments", taskId), {
        id: taskId,
        batchId,
        studentId,
        skill,
        reason: title,
        details,
        status: "pending",
        dueDate,
        assignedAt: serverTimestamp()
      });
    }

    msgEl.style.color = "var(--success)";
    msgEl.textContent = target === "ALL" ? "Successfully assigned punishments!" : `Assigned punishment to ${target}!`;
    notify("Remedial task assigned!", "success");
    e.target.reset();
    document.getElementById("pun-duedate").value = `${getTodayStr()}T23:59`;
    renderSkillConfigForm("pun-skill-select", "pun-config-container");
    await loadTeacherData();
  });
}

// Copies of one task sent to several students. Tasks created before batchId existed are
// matched by content, because many share a title such as "Speaking Practice & Questions".
function getTaskGroupKey(task) {
  const identity = task.batchId || JSON.stringify(task.details || {});
  return [task.skill, task.title || task.reason, task.dueDate, identity].join("|");
}

function renderTeacherCustomHw(tasks, students) {
  const tbody = document.getElementById("group-hw-tbody");
  if (!tbody) return;

  const cutoffMs = Date.now() - 14 * 24 * 60 * 60 * 1000;
  const activeTasks = showArchivedCustomHw
    ? tasks
    : tasks.filter((t) => !t.dueDate || parseLocalDeadline(t.dueDate).getTime() >= cutoffMs);
  const hiddenCount = tasks.length - activeTasks.length;

  if (activeTasks.length === 0) {
    tbody.innerHTML =
      hiddenCount > 0
        ? `<tr><td colspan="4" class="muted center">No recent homework (${hiddenCount} older tasks hidden). <button type="button" class="btn btn-outline btn-sm" style="margin-left:8px;" data-action="toggle-archived-hw">Show Archived</button></td></tr>`
        : `<tr><td colspan="4" class="muted center">No active custom homework.</td></tr>`;
    return;
  }

  const nameMap = {};
  students.forEach((s) => {
    nameMap[s.studentId] = s.fullName;
  });

  const groupedMap = new Map();
  activeTasks.forEach((t) => {
    const key = getTaskGroupKey(t);
    if (!groupedMap.has(key)) {
      groupedMap.set(key, { representativeId: t.id, skill: t.skill, title: t.title, dueDate: t.dueDate, items: [] });
    }
    groupedMap.get(key).items.push(t);
  });

  renderedHwGroups = new Map();
  const subByKey = new Map();
  store.cachedSubmissions.forEach((sub) => {
    if (sub.assignmentId && sub.studentId) {
      subByKey.set(`${sub.assignmentId}_${sub.studentId}`, sub);
    }
  });

  const rowsHtml = Array.from(groupedMap.values())
    .map((group, gIdx) => {
      const groupKey = `hwg_${gIdx}`;
      renderedHwGroups.set(groupKey, group);

      const isBatch = group.items.length > 1;
      const first = group.items[0];
      const sortedItems = [...group.items].sort((a, b) => a.studentId.localeCompare(b.studentId));
      const isDoneItem = (i) =>
        Boolean(subByKey.get(`${i.id}_${i.studentId}`)) || i.status === "submitted" || i.status === "verified";

      let targetHtml = "";
      let statusHtml = "";

      if (isBatch) {
        const submittedStudents = sortedItems.filter(isDoneItem).map((i) => i.studentId);
        const pendingStudents = sortedItems.filter((i) => !isDoneItem(i)).map((i) => i.studentId);
        const doneCount = submittedStudents.length;

        const submittedLine =
          submittedStudents.length > 0
            ? `<div style="color:var(--success-text);font-size:11.5px;font-weight:500;margin-top:3px;">✓ Submitted (${submittedStudents.length}): ${escapeHtml(submittedStudents.slice(0, 4).join(", "))}${submittedStudents.length > 4 ? ` +${submittedStudents.length - 4} more` : ""}</div>`
            : `<div class="muted" style="font-size:11.5px;margin:3px 0 0;">✓ Submitted (0): None yet</div>`;

        const pendingLine =
          pendingStudents.length > 0
            ? `<div class="muted" style="font-size:11.5px;margin:2px 0 0;">Pending (${pendingStudents.length}): ${escapeHtml(pendingStudents.slice(0, 4).join(", "))}${pendingStudents.length > 4 ? ` +${pendingStudents.length - 4} more` : ""}</div>`
            : `<div style="color:var(--success-text);font-size:11.5px;font-weight:600;margin-top:2px;">All submitted!</div>`;

        targetHtml =
          `<strong>📢 Group (${group.items.length} students)</strong>` +
          submittedLine +
          pendingLine +
          `<button type="button" data-action="view-hw-submissions" data-group-key="${groupKey}" style="background:none;border:none;padding:0;margin-top:4px;font-size:11.5px;font-weight:600;color:var(--primary);cursor:pointer;">View full list ↗</button>`;

        const badgeClass = doneCount === group.items.length ? "badge-green" : doneCount > 0 ? "badge-blue" : "badge-red";
        statusHtml = `<button type="button" class="badge ${badgeClass}" data-action="view-hw-submissions" data-group-key="${groupKey}" style="cursor:pointer;" title="Click to see who submitted">${doneCount} / ${group.items.length} Done</button>`;
      } else {
        const sName = nameMap[first.studentId] || first.studentId;
        const sub = subByKey.get(`${first.id}_${first.studentId}`);
        targetHtml = `<strong>${escapeHtml(first.studentId)}</strong><br><span class="muted" style="font-size:12px;">${escapeHtml(sName)}</span>`;
        statusHtml =
          sub?.status === "graded" || first.status === "verified"
            ? `<button type="button" class="badge badge-green" data-action="view-hw-submissions" data-group-key="${groupKey}" style="cursor:pointer;">Verified${sub?.bandScore != null ? ` • ${escapeHtml(sub.bandScore)}` : ""}</button>`
            : sub || first.status === "submitted"
              ? `<button type="button" class="badge badge-blue" data-action="view-hw-submissions" data-group-key="${groupKey}" style="cursor:pointer;">Submitted</button>`
              : `<span class="badge badge-red">Pending</span>`;
      }

      const deleteLabel = isBatch ? "Delete All" : "Delete";
      return `
        <tr>
          <td>${targetHtml}</td>
          <td><span class="role-pill">${escapeHtml(group.skill.toUpperCase())}</span><br>${escapeHtml(group.title)}</td>
          <td>${statusHtml}<br><span class="muted" style="font-size:11px;">Due: ${formatDueDate(group.dueDate)}</span></td>
          <td>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              <button type="button" class="btn btn-outline btn-sm" data-action="edit-hw" data-group-key="${groupKey}">Edit</button>
              <button type="button" class="btn btn-outline btn-sm" style="color:var(--danger-text);border-color:var(--danger-border);background:var(--danger-soft);" data-action="delete-dynamic-task" data-id="${escapeHtml(group.representativeId)}" data-collection="customAssignments">${deleteLabel}</button>
            </div>
          </td>
        </tr>`;
    })
    .join("");

  const footerHtml =
    hiddenCount > 0 || showArchivedCustomHw
      ? `<tr><td colspan="4" class="center" style="padding:10px;"><button type="button" class="btn btn-outline btn-sm" data-action="toggle-archived-hw">${showArchivedCustomHw ? "Hide Archived (14d+)" : `Show Archived (${hiddenCount} older)`}</button></td></tr>`
      : "";

  tbody.innerHTML = rowsHtml + footerHtml;
}

function renderTeacherPunishments(tasks, students) {
  const tbody = document.getElementById("group-pun-tbody");
  if (!tbody) return;
  if (tasks.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" class="muted center">No active punishments.</td></tr>`;
    return;
  }
  const nameMap = {};
  students.forEach((s) => {
    nameMap[s.studentId] = s.fullName;
  });

  tbody.innerHTML = tasks
    .map((t) => {
      const sName = nameMap[t.studentId] || t.studentId;
      const statusBadge =
        t.status === "verified"
          ? `<span class="badge badge-green">Verified</span>`
          : t.status === "submitted"
            ? `<span class="badge badge-blue">Submitted</span>`
            : `<span class="badge badge-red">Pending</span>`;

      return `
        <tr>
          <td><strong>${escapeHtml(t.studentId)}</strong><br><span class="muted" style="font-size:12px;">${escapeHtml(sName)}</span></td>
          <td><span class="role-pill">${escapeHtml(t.skill.toUpperCase())}</span><br>${escapeHtml(t.reason)}</td>
          <td>${statusBadge}<br><span class="muted" style="font-size:11px;">Due: ${formatDueDate(t.dueDate)}</span></td>
          <td><button type="button" class="btn btn-outline btn-sm" style="color:var(--danger-text);border-color:var(--danger-border);background:var(--danger-soft);" data-action="delete-dynamic-task" data-id="${escapeHtml(t.id)}" data-collection="punishments">Delete</button></td>
        </tr>`;
    })
    .join("");
}

async function deleteDynamicTask(id, collectionName) {
  const list = collectionName === "customAssignments" ? store.cachedTeacherHw : store.cachedTeacherPunishments;
  const target = list.find((item) => item.id === id);
  const label = target ? target.title || target.reason : "";
  const matching = target ? list.filter((item) => getTaskGroupKey(item) === getTaskGroupKey(target)) : [];

  if (
    matching.length > 1 &&
    confirm(`Found ${matching.length} copies of "${label}" for this deadline.\n\nClick OK to delete ALL ${matching.length} copies at once, or Cancel to delete only this student's copy.`)
  ) {
    await Promise.all(matching.map((item) => deleteDoc(doc(db, collectionName, item.id))));
    const idsToRemove = new Set(matching.map((m) => m.id));
    if (collectionName === "customAssignments") {
      store.cachedTeacherHw = store.cachedTeacherHw.filter((t) => !idsToRemove.has(t.id));
      renderTeacherCustomHw(store.cachedTeacherHw, store.cachedStudents);
      renderTeacherHwMatrix(store.cachedStudents, store.cachedSubmissions);
    } else {
      store.cachedTeacherPunishments = store.cachedTeacherPunishments.filter((t) => !idsToRemove.has(t.id));
      renderTeacherPunishments(store.cachedTeacherPunishments, store.cachedStudents);
    }
    notify(`Deleted ${matching.length} tasks.`, "success");
    return;
  }

  if (!confirm("Delete this assigned record?")) return;
  await deleteDoc(doc(db, collectionName, id));
  if (collectionName === "customAssignments") {
    store.cachedTeacherHw = store.cachedTeacherHw.filter((t) => t.id !== id);
    renderTeacherCustomHw(store.cachedTeacherHw, store.cachedStudents);
    renderTeacherHwMatrix(store.cachedStudents, store.cachedSubmissions);
  } else {
    store.cachedTeacherPunishments = store.cachedTeacherPunishments.filter((t) => t.id !== id);
    renderTeacherPunishments(store.cachedTeacherPunishments, store.cachedStudents);
  }
  notify("Task deleted.", "success");
}

async function handleCreateStudent(e) {
  e.preventDefault();
  const msgEl = document.getElementById("create-student-msg");
  const btn = document.getElementById("create-student-btn");
  const fullName = document.getElementById("new-student-name").value.trim();
  const studentId = document.getElementById("new-student-id").value.trim().toUpperCase();
  const password = document.getElementById("new-student-pass").value;

  if (!/^ST-\d{2,4}$/.test(studentId)) {
    return notify("Student ID should follow format ST-101.", "warning");
  }
  if (password.length < 6) {
    return notify("Password must be at least 6 characters.", "warning");
  }

  msgEl.textContent = "";
  await withLoading(btn, "Creating...", async () => {
    try {
      const email = studentId.toLowerCase() + LOGIN_DOMAIN;
      const secAuth = getSecondaryAuth();
      await createUserWithEmailAndPassword(secAuth, email, password);
      await signOut(secAuth);

      await setDoc(doc(db, "users", studentId), {
        studentId,
        fullName,
        role: "student",
        createdAt: serverTimestamp(),
        ankiStats: { streak: 0, lastReviewedDate: null, todayCount: 0, totalReviewed: 0 },
        permanentMistakes: {}
      });

      msgEl.style.color = "var(--success)";
      msgEl.textContent = `Account created! Login ID: ${studentId} | Password: ${password}`;
      notify(`Created account for ${fullName}`, "success");
      e.target.reset();
      await loadTeacherData();
    } catch (err) {
      msgEl.style.color = "var(--danger)";
      msgEl.textContent = err.code === "auth/email-already-in-use"
          ? `Student ID "${studentId}" already exists.`
          : err.code === "auth/admin-restricted-operation" || err.code === "auth/operation-not-allowed"
            ? "Sign-up is switched off in Firebase (Authentication → Settings → User actions). Switch it on, create the student, then switch it off again."
            : `Error: ${err.message}`;
      throw err;
    }
  });
}

function formatNowStamp() {
  return new Date().toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function startEditAnnouncement(docId) {
  const ann = store.cachedAnnouncements.find((a) => a.docId === docId);
  if (!ann) return;

  editingAnnouncementId = docId;
  document.getElementById("ann-title").value = ann.title || "";
  document.getElementById("ann-tag").value = ann.tag || "GENERAL";
  document.getElementById("ann-body").value = ann.body || "";
  document.getElementById("ann-pinned").checked = Boolean(ann.pinned);

  const btn = document.getElementById("post-ann-btn");
  if (btn) btn.textContent = "Save Updated Announcement";

  let cancelBtn = document.getElementById("cancel-edit-ann-btn");
  if (!cancelBtn && btn?.parentElement) {
    cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.id = "cancel-edit-ann-btn";
    cancelBtn.className = "btn btn-outline btn-full";
    cancelBtn.style.marginTop = "8px";
    cancelBtn.dataset.action = "cancel-edit-ann";
    cancelBtn.textContent = "Cancel Edit";
    btn.insertAdjacentElement("afterend", cancelBtn);
  }

  document.getElementById("announcement-form")?.scrollIntoView({ behavior: "smooth" });
}

function resetAnnouncementEditor() {
  editingAnnouncementId = null;
  document.getElementById("announcement-form")?.reset();
  const btn = document.getElementById("post-ann-btn");
  if (btn) btn.textContent = "Publish Announcement";
  document.getElementById("cancel-edit-ann-btn")?.remove();
}

async function handlePostAnnouncement(e) {
  e.preventDefault();
  const msgEl = document.getElementById("ann-post-msg");
  const btn = document.getElementById("post-ann-btn");
  const title = document.getElementById("ann-title").value.trim();
  const tag = document.getElementById("ann-tag").value;
  const body = document.getElementById("ann-body").value.trim();
  const pinned = document.getElementById("ann-pinned").checked;

  msgEl.textContent = "";
  const isEditing = Boolean(editingAnnouncementId);

  await withLoading(btn, isEditing ? "Updating..." : "Publishing...", async () => {
    const stamp = formatNowStamp();

    if (isEditing) {
      const existing = store.cachedAnnouncements.find((a) => a.docId === editingAnnouncementId);
      const prevHistory = Array.isArray(existing?.updateHistory) ? existing.updateHistory : [];
      const nextHistory = [...prevHistory, stamp];

      await updateDoc(doc(db, "announcements", editingAnnouncementId), {
        title,
        tag,
        body,
        pinned,
        updateHistory: nextHistory,
        updatedAtMs: Date.now()
      });

      msgEl.style.color = "var(--success)";
      msgEl.textContent = `Announcement updated (Revision #${nextHistory.length})!`;
      notify("Announcement updated!", "success");
      resetAnnouncementEditor();
    } else {
      const docId = `ANN_${Date.now()}`;
      await setDoc(doc(db, "announcements", docId), {
        title,
        tag,
        body,
        pinned,
        dateLabel: stamp,
        updateHistory: [],
        createdAtMs: Date.now(),
        createdAt: serverTimestamp()
      });

      msgEl.style.color = "var(--success)";
      msgEl.textContent = "Announcement published!";
      notify("Announcement published!", "success");
      e.target.reset();
    }

    await loadTeacherData();
  });
}

function renderTeacherAnnouncementsList(list) {
  const container = document.getElementById("teacher-ann-list");
  if (!container) return;
  if (list.length === 0) {
    container.innerHTML = `<p class="muted center">No announcements published yet.</p>`;
    return;
  }
  container.innerHTML = list
    .map(
      (ann) => `
    <div class="hw-item" style="flex-direction:column;align-items:stretch;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
        <div>
          ${ann.pinned ? `<span class="badge badge-yellow" style="margin-right:4px;">📌 Pinned</span>` : ""}
          <span class="badge ${getAnnouncementBadgeClass(ann.tag)}">${escapeHtml(ann.tag || "GENERAL")}</span>
          <span class="muted" style="font-size:12px;margin-left:6px;">${formatAnnouncementDate(ann)}</span>
          <h3 style="margin-top:6px;">${escapeHtml(ann.title)}</h3>
        </div>
        <div style="display:flex;gap:6px;flex-shrink:0;">
          <button type="button" class="btn btn-outline btn-sm" data-action="edit-ann" data-doc-id="${escapeHtml(ann.docId)}">Edit</button>
          <button type="button" class="btn btn-outline btn-sm" style="color:var(--danger-text);border-color:var(--danger-border);background:var(--danger-soft);" data-action="delete-ann" data-doc-id="${escapeHtml(ann.docId)}">Delete</button>
        </div>
      </div>
      <p style="font-size:14px;white-space:pre-line;margin-top:8px;margin-bottom:0;color:var(--text);">${escapeHtml(ann.body)}</p>
      ${buildAnnouncementReactionsHtml(ann, "TEACHER", true)}
    </div>`
    )
    .join("");
}

async function deleteAnnouncement(docId) {
  if (!confirm("Delete this announcement?")) return;
  await deleteDoc(doc(db, "announcements", docId));
  store.cachedAnnouncements = store.cachedAnnouncements.filter((a) => a.docId !== docId);
  renderTeacherAnnouncementsList(store.cachedAnnouncements);
  notify("Announcement deleted.", "success");
}

async function undoStudentSpeakingToday(studentId) {
  const student = store.cachedStudents.find((s) => s.studentId === studentId);
  if (!student) return;
  const today = getTodayStr();
  const prev = student.speakingStats || {};
  if (prev.lastCompletedDate !== today) return;

  if (!confirm(`Undo today's self-marked Daily Speaking for ${student.fullName} (${studentId})?`)) {
    return;
  }

  const shiftIso = (dateStr, delta) => {
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + delta));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
  };

  const historyDates = (Array.isArray(prev.historyDates) ? prev.historyDates : [])
    .filter((d) => d !== today)
    .sort();
  const historySet = new Set(historyDates);

  const hasValidBackup = prev.undoBackup && prev.undoBackup.date === today;
  const restoredLastDate = hasValidBackup
    ? prev.undoBackup.lastCompletedDate || null
    : historyDates.length > 0
      ? historyDates[historyDates.length - 1]
      : null;

  let restoredStreak = 0;
  if (hasValidBackup) {
    restoredStreak = Number(prev.undoBackup.streak || 0);
  } else if (restoredLastDate && historySet.has(restoredLastDate)) {
    let cursor = restoredLastDate;
    while (historySet.has(cursor)) {
      restoredStreak += 1;
      cursor = shiftIso(cursor, -1);
    }
  }

  const restoredTotal = hasValidBackup
    ? Math.max(0, Number(prev.undoBackup.totalCompleted || 0))
    : Math.max(0, Number(prev.totalCompleted || 1) - 1);

  const revertedStats = {
    streak: restoredStreak,
    lastCompletedDate: restoredLastDate,
    totalCompleted: restoredTotal,
    historyDates,
    todayDate: null,
    todayMethod: null,
    todaySections: [],
    todayClipsCount: 0,
    totalRecordingsCount: Number(prev.totalRecordingsCount || 0),
    lastRecordedDate: prev.lastRecordedDate || null,
    undoBackup: null
  };

  await setDoc(doc(db, "users", studentId), { speakingStats: revertedStats }, { merge: true });
  student.speakingStats = revertedStats;
  renderTeacherRoster(store.cachedStudents);
  renderTeacherDailyTracker();
  notify(`Reset today's speaking status for ${studentId}.`, "success");
}

function buildDailyTrackerRows(students) {
  const todayStr = getTodayStr();
  const yesterdayStr = getTodayStr(-1);

  return (students || []).map((s) => {
    const anki = s.ankiStats || {};
    const ankiTodayCount = anki.lastReviewedDate === todayStr ? Number(anki.todayCount || 0) : 0;
    const ankiDoneToday = ankiTodayCount > 0;
    const ankiStreak =
      anki.lastReviewedDate && anki.lastReviewedDate >= yesterdayStr ? Number(anki.streak || 0) : 0;
    const ankiTotal = Number(anki.totalReviewed || 0);

    const sp = s.speakingStats || {};
    const spDoneToday = sp.lastCompletedDate === todayStr;
    const spRecordedToday = spDoneToday && sp.todayDate === todayStr && sp.todayMethod === "recorded";
    const spPartsCount = Array.isArray(sp.todaySections) ? sp.todaySections.length : 0;
    const spStreak =
      sp.lastCompletedDate && sp.lastCompletedDate >= yesterdayStr ? Number(sp.streak || 0) : 0;
    const spTotalDays = Number(sp.totalCompleted || 0);
    const spTotalClips = Number(sp.totalRecordingsCount || 0);

    const historySet = new Set(Array.isArray(sp.historyDates) ? sp.historyDates : []);
    if (sp.lastCompletedDate) historySet.add(sp.lastCompletedDate);

    return {
      student: s,
      studentId: s.studentId,
      fullName: s.fullName || s.studentId,
      ankiTodayCount,
      ankiDoneToday,
      ankiStreak,
      ankiTotal,
      spDoneToday,
      spRecordedToday,
      spPartsCount,
      spStreak,
      spTotalDays,
      spTotalClips,
      historySet,
      doneBoth: ankiDoneToday && spDoneToday,
      missedBoth: !ankiDoneToday && !spDoneToday
    };
  });
}

async function copyDailyPendingList() {
  const rows = buildDailyTrackerRows(store.cachedStudents);
  const missedAnki = rows.filter((r) => !r.ankiDoneToday);
  const missedSpk = rows.filter((r) => !r.spDoneToday);

  const lines = [`Daily Consistency Check — ${getTodayStr()}`];
  lines.push(
    `\nPending Anki (${missedAnki.length}):\n` +
      (missedAnki.length ? missedAnki.map((r) => `${r.studentId} — ${r.fullName}`).join("\n") : "All done!")
  );
  lines.push(
    `\nPending Daily Speaking (${missedSpk.length}):\n` +
      (missedSpk.length ? missedSpk.map((r) => `${r.studentId} — ${r.fullName}`).join("\n") : "All done!")
  );

  try {
    await navigator.clipboard.writeText(lines.join("\n"));
    notify("Copied pending Anki & Speaking list!", "success");
  } catch {
    notify("Could not copy automatically.", "warning");
  }
}

export function renderTeacherDailyTracker() {
  const tbody = document.getElementById("teacher-daily-tracker-tbody");
  const kpiBox = document.getElementById("daily-tracker-kpis");
  const tabsBox = document.getElementById("daily-tracker-tabs");
  const navBadge = document.getElementById("nav-daily-tracker-badge");

  const rows = buildDailyTrackerRows(store.cachedStudents);
  const total = rows.length;
  const ankiDoneCount = rows.filter((r) => r.ankiDoneToday).length;
  const spkDoneCount = rows.filter((r) => r.spDoneToday).length;
  const spkRecCount = rows.filter((r) => r.spRecordedToday).length;
  const missedBothCount = rows.filter((r) => r.missedBoth).length;
  const missedAnkiCount = rows.filter((r) => !r.ankiDoneToday).length;
  const missedSpkCount = rows.filter((r) => !r.spDoneToday).length;
  const doneBothCount = rows.filter((r) => r.doneBoth).length;

  const avgAnkiStreak = total ? (rows.reduce((sum, r) => sum + r.ankiStreak, 0) / total).toFixed(1) : "0.0";
  const avgSpkStreak = total ? (rows.reduce((sum, r) => sum + r.spStreak, 0) / total).toFixed(1) : "0.0";

  if (navBadge) {
    const needAction = rows.filter((r) => !r.doneBoth).length;
    navBadge.textContent = needAction;
    navBadge.classList.toggle("pill-badge-done", total > 0 && needAction === 0);
  }

  if (!tbody || !kpiBox || !tabsBox) return;

  kpiBox.innerHTML = `
    <div class="stat-box">
      <span class="stat-label">Anki Reviewed Today</span>
      <span class="stat-value" style="color:var(--primary);">${ankiDoneCount} / ${total}</span>
      <span class="stat-sub">${missedAnkiCount} pending today</span>
    </div>
    <div class="stat-box">
      <span class="stat-label">Speaking Done Today</span>
      <span class="stat-value" style="color:var(--success-text);">${spkDoneCount} / ${total}</span>
      <span class="stat-sub">${spkRecCount} recorded • ${spkDoneCount - spkRecCount} self-marked</span>
    </div>
    <div class="stat-box">
      <span class="stat-label">Avg Anki Streak</span>
      <span class="stat-value">🔥 ${avgAnkiStreak}d</span>
      <span class="stat-sub">${doneBothCount} completed both today</span>
    </div>
    <div class="stat-box">
      <span class="stat-label">Avg Speaking Streak</span>
      <span class="stat-value">🔥 ${avgSpkStreak}d</span>
      <span class="stat-sub">${missedBothCount} missed both today</span>
    </div>
  `;

  const tabs = [
    { key: "all", label: "All Students", count: total },
    { key: "missed-both", label: "Missed Both", count: missedBothCount },
    { key: "missed-anki", label: "Missed Anki", count: missedAnkiCount },
    { key: "missed-spk", label: "Missed Speaking", count: missedSpkCount },
    { key: "done-both", label: "Done Both", count: doneBothCount }
  ];

  tabsBox.innerHTML = `
    <div class="underline-tabs" role="tablist">
      ${tabs
        .map(
          (t) => `<button type="button" class="underline-tab ${dailyTrackerFilter === t.key ? "active" : ""}" data-action="filter-daily-tracker" data-filter="${t.key}">
            ${t.label} <span class="tab-count">${t.count}</span>
          </button>`
        )
        .join("")}
    </div>
  `;

  const filtered = rows
    .filter((r) => {
      if (dailyTrackerFilter === "missed-both" && !r.missedBoth) return false;
      if (dailyTrackerFilter === "missed-anki" && r.ankiDoneToday) return false;
      if (dailyTrackerFilter === "missed-spk" && r.spDoneToday) return false;
      if (dailyTrackerFilter === "done-both" && !r.doneBoth) return false;
      if (dailyTrackerSearch) {
        const hay = `${r.studentId} ${r.fullName}`.toLowerCase();
        if (!hay.includes(dailyTrackerSearch)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (dailyTrackerSort === "id") return a.studentId.localeCompare(b.studentId);
      if (dailyTrackerSort === "anki-streak") return b.ankiStreak - a.ankiStreak || b.ankiTodayCount - a.ankiTodayCount;
      if (dailyTrackerSort === "anki-today") return b.ankiTodayCount - a.ankiTodayCount || b.ankiStreak - a.ankiStreak;
      if (dailyTrackerSort === "spk-streak") return b.spStreak - a.spStreak || b.spTotalDays - a.spTotalDays;
      if (dailyTrackerSort === "cards-total") return b.ankiTotal - a.ankiTotal;
      const scoreA = (a.ankiDoneToday ? 1 : 0) + (a.spDoneToday ? 1 : 0);
      const scoreB = (b.ankiDoneToday ? 1 : 0) + (b.spDoneToday ? 1 : 0);
      if (scoreA !== scoreB) return scoreA - scoreB;
      return a.studentId.localeCompare(b.studentId);
    });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="muted center" style="padding:24px 0;">No students match this filter.</td></tr>`;
    return;
  }

  const last7Days = Array.from({ length: 7 }, (_, idx) => getTodayStr(idx - 6));

  tbody.innerHTML = filtered
    .map((r) => {
      const ankiBadge = r.ankiDoneToday
        ? `<span class="badge badge-green">✓ ${r.ankiTodayCount} card${r.ankiTodayCount === 1 ? "" : "s"}</span>`
        : `<span class="badge badge-red">0 today</span>`;

      const spkBadge = r.spRecordedToday
        ? `<span class="badge badge-green">🎙 ${r.spPartsCount || 1}/3 recorded</span>`
        : r.spDoneToday
          ? `<div style="display:inline-flex;align-items:center;gap:4px;">
               <span class="badge badge-blue">✓ Self-marked</span>
               <button type="button" data-action="undo-student-speaking" data-student-id="${escapeHtml(r.studentId)}" title="Undo today's self-mark"
                 style="background:none;border:1px solid var(--border);border-radius:6px;padding:1px 5px;font-size:11px;color:var(--muted);cursor:pointer;line-height:1.2;">↺</button>
             </div>`
          : `<span class="badge badge-red">Not done</span>`;

      const dotsHtml = last7Days
        .map((d) => `<span class="ds-day-dot ${r.historySet.has(d) ? "done" : ""}" title="${d}: ${r.historySet.has(d) ? "Done" : "Missed"}"></span>`)
        .join("");

      const spkTooltip = `Total days: ${r.spTotalDays} • Total takes recorded: ${r.spTotalClips}`;

      return `
        <tr>
          <td>
            <strong>${escapeHtml(r.studentId)}</strong>
            <div class="muted" style="font-size:12px;margin:0;">${escapeHtml(r.fullName)}</div>
          </td>
          <td>${ankiBadge}</td>
          <td>🔥 ${r.ankiStreak}d</td>
          <td>${r.ankiTotal}</td>
          <td title="${escapeHtml(spkTooltip)}">${spkBadge}</td>
          <td title="${escapeHtml(spkTooltip)}">
            <div class="ds-7day-strip" aria-label="Last 7 days speaking">${dotsHtml}</div>
          </td>
          <td>🔥 ${r.spStreak}d</td>
          <td>
            <button type="button" class="btn btn-outline btn-sm" data-action="inspect-student" data-student-id="${escapeHtml(r.studentId)}">Inspect</button>
          </td>
        </tr>`;
    })
    .join("");
}

function renderTeacherRoster(students) {
  const tbody = document.getElementById("roster-table-body");
  document.getElementById("student-count").textContent = students.length;
  if (students.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="muted center">No students created yet.</td></tr>`;
    return;
  }
  const todayStr = getTodayStr();
  const yesterdayStr = getTodayStr(-1);
  const last7Days = Array.from({ length: 7 }, (_, idx) => getTodayStr(idx - 6));

  tbody.innerHTML = students
    .map((s) => {
      const stats = s.ankiStats || {};
      const reviewedToday = stats.lastReviewedDate === todayStr ? stats.todayCount || 0 : 0;

      const sp = s.speakingStats || {};
      const spStreak = sp.lastCompletedDate && sp.lastCompletedDate >= yesterdayStr ? Number(sp.streak || 0) : 0;
      const spDoneToday = sp.lastCompletedDate === todayStr;
      const spRecordedToday = spDoneToday && sp.todayDate === todayStr && sp.todayMethod === "recorded";
      const spPartsCount = Array.isArray(sp.todaySections) ? sp.todaySections.length : 0;
      const historySet = new Set(Array.isArray(sp.historyDates) ? sp.historyDates : []);
      if (sp.lastCompletedDate) historySet.add(sp.lastCompletedDate);

      const spBadge = spRecordedToday
        ? `<span class="badge badge-green">🎙 ${spPartsCount || 1}/3 today</span>`
        : spDoneToday
          ? `<div style="display:inline-flex;align-items:center;gap:4px;">
               <span class="badge badge-blue">✓ Self-marked</span>
               <button type="button" data-action="undo-student-speaking" data-student-id="${escapeHtml(s.studentId)}" title="Undo today's self-mark"
                 style="background:none;border:1px solid var(--border);border-radius:6px;padding:1px 5px;font-size:11px;color:var(--muted);cursor:pointer;line-height:1.2;">↺</button>
             </div>`
          : `<span class="muted" style="font-size:12px;">🔥 ${spStreak}d</span>`;

      const dotsHtml = last7Days
        .map((d) => `<span class="ds-day-dot ${historySet.has(d) ? "done" : ""}" title="${d}: ${historySet.has(d) ? "Done" : "Missed"}"></span>`)
        .join("");

      const goal = [
        s.targetBand ? `Target ${s.targetBand.toFixed(1)}` : "",
        SECTIONS.filter((skill) => s.targetSkills[skill])
          .map((skill) => `${skill[0].toUpperCase()} ${s.targetSkills[skill].toFixed(1)}`)
          .join(" • "),
        s.examDate ? `Exam ${s.examDate}` : ""
      ].filter(Boolean);
      const goalLine = goal.length
        ? `<div class="muted" style="font-size:12px;margin:2px 0 0;white-space:nowrap;">${goal.map(escapeHtml).join("<br>")}</div>`
        : "";

      const spTitle = `Streak: ${spStreak}d • Total days: ${sp.totalCompleted || 0} • Takes recorded: ${sp.totalRecordingsCount || 0}`;

      return `
      <tr>
        <td><strong>${escapeHtml(s.studentId)}</strong></td>
        <td>${escapeHtml(s.fullName)}${goalLine}</td>
        <td>🔥 ${Number(stats.streak) || 0}d</td>
        <td>${reviewedToday > 0 ? `<span style="color:var(--success-text);font-weight:600;">${reviewedToday}</span>` : `<span class="muted">0</span>`}</td>
        <td title="${escapeHtml(spTitle)}">
          <div style="display:flex;flex-direction:column;gap:2px;">
            <div>${spBadge}</div>
            <div class="ds-7day-strip" aria-label="Last 7 days speaking">${dotsHtml}</div>
          </div>
        </td>
        <td><div style="display:flex;flex-direction:column;align-items:flex-start;gap:6px;"><button type="button" class="btn btn-outline btn-sm" data-action="inspect-student" data-student-id="${escapeHtml(s.studentId)}">Inspect Stats</button>
          <button type="button" class="btn btn-outline btn-sm" data-action="edit-goal" data-student-id="${escapeHtml(s.studentId)}">Set Target</button></div></td>
      </tr>`;
    })
    .join("");
}

const TARGET_BANDS = Array.from({ length: 11 }, (_, i) => 4 + i * 0.5);
const SECTIONS = ["listening", "reading", "writing", "speaking"];
const capitalize = (word) => word[0].toUpperCase() + word.slice(1);

function bandOptions(selected) {
  return TARGET_BANDS.map((b) => `<option value="${b}" ${b === selected ? "selected" : ""}>Band ${b.toFixed(1)}</option>`).join("");
}

// Overall band, one band for each section, and the exam date. "overall" as a section's
// value means it has no target of its own and uses the overall band.
function goalFieldsHtml({ emptyBand, sectionOptions, bands = {}, examDate = "" }) {
  return `
    <div class="form-group">
      <label for="goal-band">Target Overall Band</label>
      <select id="goal-band">
        <option value="">${emptyBand}</option>
        ${bandOptions(bands.overall)}
      </select>
    </div>
    <div class="goal-form-sections">
      ${SECTIONS.map(
        (skill) => `
        <div class="form-group">
          <label for="goal-${skill}">${capitalize(skill)}</label>
          <select id="goal-${skill}">
            ${sectionOptions}
            ${bandOptions(bands[skill])}
          </select>
        </div>`
      ).join("")}
    </div>
    <p id="goal-average" class="muted" aria-live="polite"></p>
    <div class="form-group">
      <label for="goal-date">Exam Date</label>
      <input type="date" id="goal-date" value="${escapeHtml(examDate)}" />
    </div>`;
}

function readGoalForm(overlay) {
  const value = (id) => overlay.querySelector(`#goal-${id}`).value;
  return {
    overall: Number(value("band")) || null,
    sections: Object.fromEntries(SECTIONS.map((skill) => [skill, value(skill)])),
    examDate: value("date")
  };
}

// Says which overall band the four section targets make together.
function bindGoalAverage(overlay) {
  const update = () => {
    const { overall, sections } = readGoalForm(overlay);
    const values = Object.values(sections);
    const bands = values.map((v) => (v === "overall" ? overall : Number(v)));
    const hasOwn = values.some((v) => Number(v) > 0);
    overlay.querySelector("#goal-average").textContent =
      hasOwn && bands.every(Boolean)
        ? `Together these section targets make Band ${calcOverallIelts(...bands).toFixed(1)} overall.`
        : "";
  };
  overlay.addEventListener("change", update);
  update();
}

// Gives every student the same targets. A field left as it is keeps each student's own value.
function openClassGoalForm() {
  const students = store.cachedStudents;
  if (students.length === 0) {
    notify("There are no students on the roster yet.", "error");
    return;
  }
  const withTarget = students.filter((s) => s.targetBand || s.examDate || Object.keys(s.targetSkills).length > 0).length;
  const { overlay, close } = openModal({
    title: `Target for everyone (${students.length})`,
    bodyHtml: `
      <form id="class-goal-form">
        <p class="muted">Anything you don't fill in stays as it is for each student.${
          withTarget > 0 ? ` <strong>${withTarget} of ${students.length} already have a target or exam date, and what you fill in here replaces it.</strong>` : ""
        }</p>
        ${goalFieldsHtml({
          emptyBand: "Keep as it is",
          sectionOptions: `<option value="">Keep as it is</option><option value="overall">Same as overall</option>`
        })}
        <p id="class-goal-msg" class="error-msg" role="alert"></p>
      </form>`,
    footerHtml: `
      <button type="button" class="btn btn-outline btn-sm" data-modal-close>Cancel</button>
      <button type="submit" form="class-goal-form" class="btn btn-primary btn-sm" id="class-goal-save-btn">Save for Everyone</button>`
  });
  bindGoalAverage(overlay);
  overlay.querySelector("#class-goal-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const { overall, sections, examDate } = readGoalForm(overlay);
    const changedSections = Object.entries(sections).filter(([, v]) => v !== "");
    const changes = { ...(overall ? { targetBand: overall } : {}), ...(examDate ? { examDate } : {}) };
    if (Object.keys(changes).length === 0 && changedSections.length === 0) {
      overlay.querySelector("#class-goal-msg").textContent = "Choose a band or an exam date first.";
      return;
    }
    // Dotted names change one section and leave the student's other sections alone.
    const payload = { ...changes };
    changedSections.forEach(([skill, v]) => {
      payload[`targetSkills.${skill}`] = v === "overall" ? deleteField() : Number(v);
    });
    try {
      await withLoading(overlay.querySelector("#class-goal-save-btn"), "Saving...", () => {
        const batch = writeBatch(db);
        students.forEach((s) => batch.update(doc(db, "users", s.studentId), payload));
        return batch.commit();
      });
      students.forEach((s) => {
        Object.assign(s, changes);
        changedSections.forEach(([skill, v]) => {
          if (v === "overall") delete s.targetSkills[skill];
          else s.targetSkills[skill] = Number(v);
        });
      });
      renderTeacherRoster(store.cachedStudents);
      close();
      notify(`Target saved for ${students.length} student${students.length === 1 ? "" : "s"}!`, "success");
    } catch (err) {
      console.error("Class target was not saved:", err);
    }
  });
}

function openGoalForm(studentId) {
  const student = store.cachedStudents.find((s) => s.studentId === studentId);
  if (!student) return;
  const { overlay, close } = openModal({
    title: `Target for ${student.fullName}`,
    bodyHtml: `
      <form id="goal-form">
        ${goalFieldsHtml({
          emptyBand: "Not set",
          sectionOptions: `<option value="overall">Same as overall</option>`,
          bands: { ...student.targetSkills, overall: student.targetBand },
          examDate: student.examDate
        })}
      </form>`,
    footerHtml: `
      <button type="button" class="btn btn-outline btn-sm" data-modal-close>Cancel</button>
      <button type="submit" form="goal-form" class="btn btn-primary btn-sm" id="goal-save-btn">Save Target</button>`
  });
  bindGoalAverage(overlay);
  overlay.querySelector("#goal-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const { overall: targetBand, sections, examDate } = readGoalForm(overlay);
    const targetSkills = Object.fromEntries(
      Object.entries(sections).filter(([, v]) => v !== "overall").map(([skill, v]) => [skill, Number(v)])
    );
    try {
      await withLoading(overlay.querySelector("#goal-save-btn"), "Saving...", () =>
        updateDoc(doc(db, "users", studentId), { targetBand, targetSkills, examDate })
      );
      Object.assign(student, { targetBand, targetSkills, examDate });
      renderTeacherRoster(store.cachedStudents);
      close();
      notify("Target saved!", "success");
    } catch (err) {
      console.error("Target was not saved:", err);
    }
  });
}

async function inspectStudent(studentId) {
  const student = store.cachedStudents.find((s) => s.studentId === studentId);
  if (!student) return;
  await ensureTeacherMocksLoaded();

  const card = document.getElementById("teacher-inspector-card");
  card.classList.remove("hidden");
  document.getElementById("inspector-student-title").textContent = `${student.fullName} (${student.studentId}) — Performance Profile`;

  const sSubs = store.cachedSubmissions.filter((sub) => sub.studentId === studentId);
  const sMocks = store.cachedMocks.filter((m) => m.studentId === studentId);

  inspectorChartInstance = await buildScoreChart("inspector-score-chart", sSubs, sMocks, inspectorChartInstance);
  const dynamicStudentMistakes = computeDynamicMistakes(sSubs, 6);
  const inspectorMistakeData =
    Object.keys(dynamicStudentMistakes).length > 0 ? dynamicStudentMistakes : student.permanentMistakes || {};
  renderMistakeBars("inspector-mistakes-box", inspectorMistakeData, "No mistakes logged yet.");
  card.scrollIntoView({ behavior: "smooth" });
}

function populateMockStudentDropdown(students) {
  const sel = document.getElementById("mock-student-select");
  if (!sel) return;
  const currentVal = sel.value;
  sel.innerHTML =
    `<option value="">-- Choose Student --</option>` +
    students.map((s) => `<option value="${escapeHtml(s.studentId)}">${escapeHtml(s.studentId)} — ${escapeHtml(s.fullName)}</option>`).join("");
  if (currentVal) sel.value = currentVal;
}

function renderRecentMocksTable(students, mocks) {
  const tbody = document.getElementById("recent-mocks-tbody");
  if (!tbody) return;
  if (mocks.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="muted center">No mock scores logged yet.</td></tr>`;
    return;
  }
  const nameMap = {};
  students.forEach((s) => {
    nameMap[s.studentId] = s.fullName;
  });
  tbody.innerHTML = mocks
    .map(
      (m) => `
    <tr>
      <td>${escapeHtml(m.date || "—")}</td>
      <td><strong>${escapeHtml(m.studentId)}</strong><br><span class="muted" style="font-size:12px;">${escapeHtml(nameMap[m.studentId] || "")}</span></td>
      <td>${escapeHtml(m.mockTitle)}</td>
      <td>${m.listening} / ${m.reading} / ${m.writing} / ${m.speaking}</td>
      <td><span class="badge badge-blue">Band ${m.overall}</span></td>
    </tr>`
    )
    .join("");
}

async function handleSaveMockScore(e) {
  e.preventDefault();
  const msgEl = document.getElementById("mock-save-msg");
  const btn = document.getElementById("save-mock-btn");

  const studentId = document.getElementById("mock-student-select").value;
  const mockTitle = document.getElementById("mock-title-input").value.trim();
  const date = document.getElementById("mock-date-input").value;
  const listening = Number(document.getElementById("mock-l").value);
  const reading = Number(document.getElementById("mock-r").value);
  const writing = Number(document.getElementById("mock-w").value);
  const speaking = Number(document.getElementById("mock-s").value);
  const overall = calcOverallIelts(listening, reading, writing, speaking);

  msgEl.textContent = "";
  await withLoading(btn, "Saving...", async () => {
    const docId = `${date}_${studentId}_${Date.now()}`;
    await setDoc(doc(db, "mockScores", docId), {
      studentId,
      mockTitle,
      date,
      listening,
      reading,
      writing,
      speaking,
      overall,
      createdAt: serverTimestamp()
    });
    msgEl.style.color = "var(--success)";
    msgEl.textContent = `Saved ${mockTitle} for ${studentId} (Overall Band ${overall})!`;
    notify(`Saved Band ${overall} for ${studentId}`, "success");
    e.target.reset();
    document.getElementById("mock-date-input").value = getTodayStr();
    await ensureTeacherMocksLoaded(true);
    await loadTeacherData();
  });
}

function renderTeacherHwMatrix(students, submissions) {
  const container = document.getElementById("hw-matrix-container");
  if (!container) return;
  if (students.length === 0) {
    container.innerHTML = `<p class="muted center">No students in roster yet.</p>`;
    return;
  }

  const now = new Date();
  const oneDayMs = 24 * 60 * 60 * 1000;
  const cutoffMs = now.getTime() - 14 * oneDayMs;
  const delinquentRecords = [];
  let hiddenIssuesCount = 0;

  students.forEach((s) => {
    const studentCustomTasks = store.cachedTeacherHw
      .filter((t) => t.studentId === s.studentId || t.studentId === "ALL")
      .map((t) => ({ id: t.id, title: t.title || t.reason, skill: t.skill, dueDate: t.dueDate }));

    const studentAssignments = [...ASSIGNMENTS, ...studentCustomTasks];
    const issues = [];

    studentAssignments.forEach((a) => {
      const sub = submissions.find((item) => item.studentId === s.studentId && item.assignmentId === a.id);
      const effectiveDue = s.deadlineExtensions?.[a.id] || a.dueDate;
      const dueTime = parseLocalDeadline(effectiveDue).getTime();
      const isPastDue = now.getTime() > dueTime;
      const isOverOneDayLate = now.getTime() > dueTime + oneDayMs;
      const isArchived = dueTime < cutoffMs;

      if ((!sub && isPastDue) || (sub && sub.isLate)) {
        if (!showArchivedMatrixHw && isArchived) {
          hiddenIssuesCount++;
          return;
        }
        if (!sub && isPastDue) {
          const punishBtn = isOverOneDayLate
            ? `<button type="button" class="btn btn-outline btn-sm" style="color:var(--danger-text);border-color:var(--danger-border);background:var(--danger-soft);margin-left:auto;" data-action="quick-punish" data-student-id="${escapeHtml(s.studentId)}" data-skill="${escapeHtml(a.skill)}">⚡ Assign Punishment</button>`
            : "";
          issues.push(
            `<div style="margin-bottom:8px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;"><span class="badge badge-red">Missing</span> <span><strong>${escapeHtml(a.title)}</strong> <span class="muted" style="font-size:12px;">(Due: ${formatDueDate(a.dueDate)})</span></span>${punishBtn}</div>`
          );
        } else if (sub && sub.isLate) {
          issues.push(
            `<div style="margin-bottom:8px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;"><span class="badge badge-yellow">Late</span> <span><strong>${escapeHtml(a.title)}</strong> <span class="muted" style="font-size:12px;">(Submitted: ${sub.submittedAt?.toDate ? formatDueDate(sub.submittedAt.toDate().toISOString()) : "Late"})</span></span></div>`
          );
        }
      }
    });

    if (issues.length > 0) delinquentRecords.push({ student: s, issues });
  });

  const archiveToggleBtn =
    hiddenIssuesCount > 0 || showArchivedMatrixHw
      ? `<button type="button" class="btn btn-outline btn-sm" data-action="toggle-archived-matrix">${showArchivedMatrixHw ? "Hide Archived (14d+)" : `Show Archived (${hiddenIssuesCount} older)`}</button>`
      : "";

  if (delinquentRecords.length === 0) {
    container.innerHTML = `
      <div style="text-align:center; padding: 40px 20px; border: 1px dashed var(--border); border-radius: 8px;">
        <div style="font-size:32px; margin-bottom:12px;">🎉</div>
        <h3 style="margin-bottom:8px;">All Caught Up!</h3>
        <p class="muted">Every student has submitted all recent past-due assignments on time.</p>
        ${archiveToggleBtn ? `<div style="margin-top:12px;">${archiveToggleBtn}</div>` : ""}
      </div>`;
    return;
  }

  const rows = delinquentRecords
    .map(
      (record) => `
    <div class="grade-card" style="margin-bottom:16px;">
      <div style="font-weight:600; font-size:15px; margin-bottom:12px; border-bottom:1px solid var(--border); padding-bottom:8px; color:var(--primary);">
        ${escapeHtml(record.student.fullName)} <span class="muted" style="font-size:13px; font-weight:400;">(${escapeHtml(record.student.studentId)})</span>
      </div>
      <div>${record.issues.join("")}</div>
    </div>`
    )
    .join("");

  container.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:16px;">
      <p class="muted" style="font-size:14px; margin:0;">Showing students who have missing or late assignments from the last 14 days.</p>
      ${archiveToggleBtn}
    </div>
    ${rows}`;
}

// Redrawing the queue replaces every card, so unsaved feedback and bands are carried over.
function captureGradingEdits(container) {
  const fieldsIn = (card) => [...card.querySelectorAll("input, select")];
  const isEdited = (el) =>
    el.tagName === "SELECT"
      ? el.value !== ([...el.options].find((o) => o.defaultSelected) || el.options[0])?.value
      : el.type === "checkbox"
        ? el.checked !== el.defaultChecked
        : el.value !== el.defaultValue;

  const edits = [];
  let focused = null;
  container.querySelectorAll("[id^='grade-card-']").forEach((card) => {
    fieldsIn(card).forEach((el, idx) => {
      if (isEdited(el)) edits.push({ cardId: card.id, idx, value: el.value, checked: el.checked });
      if (el === document.activeElement) focused = { cardId: card.id, idx, caret: el.selectionStart };
    });
  });

  const find = ({ cardId, idx }) => {
    const card = document.getElementById(cardId);
    return card ? fieldsIn(card)[idx] : null;
  };
  return () => {
    edits.forEach((edit) => {
      const el = find(edit);
      if (el?.type === "checkbox") el.checked = edit.checked;
      else if (el) el.value = edit.value;
    });
    const el = focused && find(focused);
    if (el) {
      el.focus({ preventScroll: true });
      if (el.type === "text" && focused.caret != null) el.setSelectionRange(focused.caret, focused.caret);
    }
  };
}

export function renderTeacherGradingQueue(students, submissions) {
  const container = document.getElementById("grading-list-container");
  const badge = document.getElementById("nav-grade-badge");
  if (!container) return;

  const studentMap = {};
  const studentById = {};
  students.forEach((s) => {
    studentMap[s.studentId] = s.fullName;
    studentById[s.studentId] = s;
  });

  const allAssignments = [...ASSIGNMENTS, ...store.cachedTeacherHw, ...store.cachedTeacherPunishments];
  const hwMap = {};
  allAssignments.forEach((a) => {
    hwMap[a.id] = a;
  });

  const pendingAll = submissions
    .filter((sub) => sub.status !== "graded")
    .sort((a, b) => {
      const tA = a.submittedAt?.toMillis ? a.submittedAt.toMillis() : 0;
      const tB = b.submittedAt?.toMillis ? b.submittedAt.toMillis() : 0;
      return tB - tA;
    });

  const gradedAll = submissions
    .filter((sub) => sub.status === "graded")
    .sort((a, b) => {
      const tA = a.gradedAt?.toMillis ? a.gradedAt.toMillis() : a.gradedAt || 0;
      const tB = b.gradedAt?.toMillis ? b.gradedAt.toMillis() : b.gradedAt || 0;
      return tB - tA;
    });

  if (badge) badge.textContent = pendingAll.length;

  const skillTabs = [
    { key: "all", label: "All" },
    { key: "listening", label: "Listening" },
    { key: "reading", label: "Reading" },
    { key: "speaking", label: "Speaking" },
    { key: "writing", label: "Writing" },
    { key: "grammar", label: "Grammar" },
    { key: "other", label: "Other" }
  ];

  const getSkillBucket = (sub) => {
    const sk = (sub.skill || "other").toLowerCase();
    return ["listening", "reading", "speaking", "writing", "grammar"].includes(sk) ? sk : "other";
  };

  const counts = { all: pendingAll.length };
  pendingAll.forEach((sub) => {
    const bucket = getSkillBucket(sub);
    counts[bucket] = (counts[bucket] || 0) + 1;
  });

  const subNavHtml = `
    <div class="underline-tabs" role="tablist" style="align-items:center;">
      ${skillTabs
        .map((t) => {
          const active = gradingSkillFilter === t.key;
          const cnt = counts[t.key] || 0;
          return `<button type="button" class="underline-tab ${active ? "active" : ""}" data-action="filter-grading-skill" data-skill="${t.key}">
            ${t.label} <span class="tab-count">${cnt}</span>
          </button>`;
        })
        .join("")}
      <button type="button" class="btn btn-outline btn-sm" style="margin-left:auto;margin-bottom:4px;white-space:nowrap;" data-action="set-gemini-key">🔑 AI Key</button>
    </div>
  `;

  const matchesSkill = (sub) =>
    gradingSkillFilter === "all" || getSkillBucket(sub) === gradingSkillFilter;

  const filteredPending = pendingAll.filter(matchesSkill);
  const filteredGraded = showArchivedGraded ? gradedAll.filter(matchesSkill) : [];

  const renderCard = (sub, isAlreadyGraded) => {
    const sName = studentMap[sub.studentId] || sub.studentId;
    const hw = hwMap[sub.assignmentId];
    const hwTitle = hw ? hw.title || hw.reason : sub.assignmentTitle || sub.assignmentId;
    const skill = (sub.skill || "other").toLowerCase();
    const noBandRequired =
      skill === "grammar" ||
      skill === "other" ||
      sub.isDrill ||
      ((skill === "reading" || skill === "listening") && Number(sub.totalQuestions) % 40 !== 0);

    const imgHtml = imagesHtml(sub.screenshotUrls, "Attached Work");
    const chartImgHtml = imagesHtml(sub.chartImageUrls, "Task 1 Chart");

    const hasMultiSets = Array.isArray(sub.setScores) && sub.setScores.length > 1;
    const autoSetBands = hasMultiSets ? sub.setScores.map((sc) => rawToIeltsBand(Number(sc), 40)) : [];

    let contentHtml = "";
    if (skill === "reading" || skill === "listening") {
      const scoreSummaryHtml = hasMultiSets
        ? `${sub.setScores.map((sc) => `${sc}/40`).join(", ")} <span class="muted" style="font-size:12px;">(${sub.rawScore ?? 0}/${sub.totalQuestions ?? 40} total)</span> ` +
          autoSetBands
            .map((b, idx) => `<span class="badge badge-blue" style="margin-left:4px;">Set ${idx + 1}: Band ${b.toFixed(1)}</span>`)
            .join("")
        : `${sub.rawScore ?? 0} / ${sub.totalQuestions ?? 40} ` +
          (sub.bandScore
            ? `<span class="badge badge-blue" style="margin-left:6px;">Band ${escapeHtml(sub.bandScore)}</span>`
            : `<span class="badge badge-gray" style="margin-left:6px;">Practice Drill</span>`);

      contentHtml = `
        <div style="margin:10px 0;font-size:14px;">
          <strong>Reported Score:</strong> ${scoreSummaryHtml}
        </div>
        ${imgHtml ? `<div style="margin-top:8px;">${imgHtml}</div>` : ""}`;
    } else if (skill === "writing") {
      contentHtml = `
        ${chartImgHtml ? `<div style="margin-top:8px;">${chartImgHtml}</div>` : ""}
        <div class="passage-box" style="margin:10px 0;max-height:220px;overflow-y:auto;white-space:pre-line;font-size:13px;">${escapeHtml(sub.essayText || "")}</div>
        <div class="muted" style="font-size:12px;">Word count: ${Number(sub.wordCount) || 0} words</div>`;
    } else if (skill === "speaking") {
      contentHtml = audioPlayersHtml(sub.audioUrls) || `<p class="muted">No audio attached.</p>`;
    } else {
      contentHtml = `
        ${sub.notes ? `<div class="passage-box" style="margin:10px 0;font-size:13px;white-space:pre-line;">${escapeHtml(sub.notes)}</div>` : ""}
        ${imgHtml ? `<div style="margin-top:8px;">${imgHtml}</div>` : ""}`;
    }

    const formattedEval = formatAiEvaluation(sub.aiEvaluation);
    let integrityBannerHtml = "";
    if (sub.aiIntegrity && sub.aiIntegrity.risk) {
      const risk = sub.aiIntegrity.risk.toUpperCase();
      const bg = risk === "HIGH" ? "var(--danger-soft)" : risk === "MEDIUM" ? "var(--warning-soft)" : "var(--success-soft)";
      const border = risk === "HIGH" ? "var(--danger-border)" : risk === "MEDIUM" ? "var(--warning-border)" : "var(--success-border)";
      const color = risk === "HIGH" ? "var(--danger-text)" : risk === "MEDIUM" ? "var(--warning-text)" : "var(--success-text)";
      const icon = risk === "HIGH" ? "🚨" : risk === "MEDIUM" ? "⚠️" : "✅";
      const titleText =
        skill === "speaking"
          ? risk === "LOW"
            ? "Spontaneous & Natural Speech"
            : `Memorized / Scripted Speech Risk: ${risk}`
          : risk === "LOW"
            ? "Authentic Student Writing"
            : `AI / Cheating Risk: ${risk}`;

      integrityBannerHtml = `
        <div style="background:${bg};border:1px solid ${border};color:${color};border-radius:8px;padding:10px 12px;font-size:13px;margin-bottom:${sub.transcript || formattedEval ? "8px" : "0"};">
          <strong>${icon} ${titleText}</strong>${sub.aiIntegrity.confidence ? ` <span style="opacity:0.85;">(${escapeHtml(String(sub.aiIntegrity.confidence))}% confidence)</span>` : ""}
          ${sub.aiIntegrity.reason ? `<div style="margin-top:4px;color:var(--text);">${escapeHtml(sub.aiIntegrity.reason)}</div>` : ""}
        </div>`;
    }

    const aiBoxHtml =
      integrityBannerHtml || sub.transcript || formattedEval
        ? `<div style="background:#f8fafc;border:1px solid var(--border);border-radius:8px;padding:12px;font-size:13px;white-space:pre-line;">
            ${integrityBannerHtml}
            ${sub.transcript ? `<div style="margin-bottom:8px;"><strong>📝 Transcript:</strong>\n${escapeHtml(sub.transcript)}</div>` : ""}
            ${formattedEval ? `<div><strong>✨ AI Assessment:</strong>\n${escapeHtml(formattedEval)}</div>` : ""}
          </div>`
        : "";
    const shareAiHtml =
      sub.transcript || formattedEval
        ? `<label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
            <input type="checkbox" id="share-ai-${escapeHtml(sub.docId)}" style="width:auto;" ${sub.aiShared ? "checked" : ""} />
            Show this AI feedback to the student when I save (the cheating check stays private)
          </label>`
        : "";
    const earlierWork = studentById[sub.studentId]?.returnedWork?.[sub.assignmentId];
    const earlierHtml = earlierWork
      ? `<details><summary style="cursor:pointer;font-size:13px;font-weight:600;">Earlier version you returned</summary><div style="margin-top:8px;">${submittedWorkHtml(earlierWork)}</div></details>`
      : "";

    const aiBtnHtml =
      skill === "writing"
        ? `<button type="button" class="btn btn-outline btn-sm" id="ai-wrt-btn-${escapeHtml(sub.docId)}" data-action="ai-eval-writing" data-doc-id="${escapeHtml(sub.docId)}">✨ AI Grade Writing</button>`
        : skill === "speaking"
          ? `<button type="button" class="btn btn-outline btn-sm" id="ai-spk-btn-${escapeHtml(sub.docId)}" data-action="ai-eval-speaking" data-doc-id="${escapeHtml(sub.docId)}">✨ AI Grade Speaking</button>`
          : "";

    const bandList = Array.from({ length: 17 }, (_, i) => (1 + i * 0.5).toFixed(1));
    const buildBandOptions = (selectedVal) =>
      bandList
        .map((b) => `<option value="${b}" ${String(selectedVal ?? "") === b ? "selected" : ""}>Band ${b}</option>`)
        .join("");

    let bandInputHtml = "";
    if (!noBandRequired) {
      if (hasMultiSets) {
        bandInputHtml = sub.setScores
          .map((sc, idx) => {
            const defaultBand =
              Array.isArray(sub.setBands) && sub.setBands[idx] != null
                ? Number(sub.setBands[idx]).toFixed(1)
                : autoSetBands[idx].toFixed(1);
            return `<select class="set-band-select-${escapeHtml(sub.docId)}" style="width:155px;" title="Set ${idx + 1}: ${sc}/40">
              ${buildBandOptions(defaultBand)}
            </select>`;
          })
          .join("");
      } else {
        const defaultSingleBand =
          sub.bandScore != null
            ? Number(sub.bandScore).toFixed(1)
            : (skill === "reading" || skill === "listening") && sub.rawScore != null
              ? rawToIeltsBand(Number(sub.rawScore), Number(sub.totalQuestions) || 40).toFixed(1)
              : "";
        bandInputHtml = `<select id="band-${escapeHtml(sub.docId)}" style="width:125px;">
          <option value="">-- Band --</option>
          ${buildBandOptions(defaultSingleBand)}
        </select>`;
      }
    }

    return `
      <div class="hw-item" style="flex-direction:column;align-items:stretch;gap:12px;${isAlreadyGraded ? "opacity:0.88;" : ""}" id="grade-card-${escapeHtml(sub.docId)}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div>
            <span class="role-pill">${escapeHtml(skill.toUpperCase())}</span>
            <strong>${escapeHtml(sName)} (${escapeHtml(sub.studentId)})</strong>
            <span class="muted" style="margin-left:6px;">• ${escapeHtml(hwTitle)}</span>
            ${sub.isLate ? `<span class="badge badge-red" style="margin-left:6px;">Late</span>` : ""}
            ${isAlreadyGraded ? `<span class="badge badge-green" style="margin-left:6px;">Verified</span>` : ""}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${aiBtnHtml}
            <button type="button" class="btn btn-outline btn-sm" style="color:var(--warning-text);border-color:var(--warning-border);background:var(--warning-soft);" data-action="return-submission" data-doc-id="${escapeHtml(sub.docId)}" data-assignment-id="${escapeHtml(sub.assignmentId || "")}">↩ Return</button>
            <button type="button" class="btn btn-outline btn-sm" style="color:var(--danger-text);border-color:var(--danger-border);background:var(--danger-soft);" data-action="delete-submission" data-doc-id="${escapeHtml(sub.docId)}" data-assignment-id="${escapeHtml(sub.assignmentId || "")}">Delete</button>
          </div>
        </div>

        ${taskQuestionHtml(hw)}
        ${contentHtml}
        ${earlierHtml}
        ${aiBoxHtml}
        ${shareAiHtml}

        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;border-top:1px solid var(--border);padding-top:12px;">
          ${bandInputHtml}
          <input type="text" id="fb-${escapeHtml(sub.docId)}" value="${escapeHtml(sub.teacherFeedback || "")}" placeholder="Teacher feedback / notes..." style="flex:1;min-width:200px;" />
          ${
            isAlreadyGraded
              ? `<button type="button" class="btn btn-outline btn-sm" style="color:var(--warning-text);border-color:var(--warning-border);background:var(--warning-soft);" data-action="unverify-grade" data-doc-id="${escapeHtml(sub.docId)}" data-assignment-id="${escapeHtml(sub.assignmentId || "")}">↩ Call Back</button>`
              : ""
          }
          <button type="button" class="btn btn-primary btn-sm" data-action="save-grade" data-doc-id="${escapeHtml(sub.docId)}" data-assignment-id="${escapeHtml(sub.assignmentId || "")}" data-no-band="${noBandRequired}">${isAlreadyGraded ? "Update Grade" : "Verify & Save"}</button>
        </div>
      </div>
    `;
  };

  const pendingHtml =
    filteredPending.length === 0
      ? `<p class="muted center" style="padding:28px 0;">🎉 No ungraded submissions in ${
          gradingSkillFilter === "all" ? "any category" : gradingSkillFilter.toUpperCase()
        }!</p>`
      : `<div style="display:flex;flex-direction:column;gap:14px;">${filteredPending.map((s) => renderCard(s, false)).join("")}</div>`;

  const gradedToggleHtml =
    gradedAll.length > 0
      ? `<div class="center" style="margin-top:20px;">
           <button type="button" class="btn btn-outline btn-sm" data-action="toggle-archived-graded">
             ${showArchivedGraded ? "Hide Already Verified Submissions" : `Show Already Verified Submissions (${gradedAll.length})`}
           </button>
         </div>`
      : "";

  const gradedHtml =
    showArchivedGraded && filteredGraded.length > 0
      ? `<div style="margin-top:20px;border-top:1px dashed var(--border);padding-top:16px;">
           <h4 style="margin-bottom:12px;color:var(--muted);">Already Verified</h4>
           <div style="display:flex;flex-direction:column;gap:14px;">${filteredGraded.map((s) => renderCard(s, true)).join("")}</div>
         </div>`
      : "";

  const restoreEdits = captureGradingEdits(container);
  container.innerHTML = subNavHtml + pendingHtml + gradedToggleHtml + gradedHtml;
  restoreEdits();
}

async function saveTeacherGrade(docId, assignmentId, noBandRequired = false) {
  const sub = store.cachedSubmissions.find((s) => s.docId === docId);
  const student = store.cachedStudents.find((s) => s.studentId === sub?.studentId);
  const studentLabel = student ? `${student.fullName} (${student.studentId})` : sub?.studentId || "Student";

  const setSelects = Array.from(document.querySelectorAll(`.set-band-select-${docId}`));
  const rawBand = document.getElementById(`band-${docId}`)?.value;
  const fbVal = document.getElementById(`fb-${docId}`)?.value.trim() || "";
  const updatePayload = { teacherFeedback: fbVal, status: "graded", gradedAt: serverTimestamp() };
  const shareBox = document.getElementById(`share-ai-${docId}`);
  if (shareBox) updatePayload.aiShared = shareBox.checked;

  let bandSummary = "Checked (No Band)";
  if (!noBandRequired) {
    if (setSelects.length > 0) {
      if (setSelects.some((sel) => !sel.value)) {
        return notify("Please select a band for every test set before verifying.", "warning");
      }
      const setBands = setSelects.map((sel) => Number(sel.value));
      const avg = setBands.reduce((sum, b) => sum + b, 0) / setBands.length;
      updatePayload.setBands = setBands;
      updatePayload.bandScore = Math.round(avg * 2) / 2;
      bandSummary = `Sets: ${setBands.map((b) => `Band ${b.toFixed(1)}`).join(", ")} (Avg: Band ${updatePayload.bandScore.toFixed(1)})`;
    } else {
      if (!rawBand) {
        return notify("Please select a Band score before verifying.", "warning");
      }
      updatePayload.bandScore = Number(rawBand);
      bandSummary = `Band ${updatePayload.bandScore.toFixed(1)}`;
    }
  }

  const confirmMsg =
    `Confirm verification for ${studentLabel}?\n\n` +
    `• Result: ${bandSummary}\n` +
    `• Feedback: ${fbVal ? `"${fbVal}"` : "(No written note)"}` +
    (shareBox ? `\n• AI feedback: ${shareBox.checked ? "shown to the student" : "hidden from the student"}` : "");

  if (!confirm(confirmMsg)) return;

  const batch = writeBatch(db);
  batch.update(doc(db, "submissions", docId), updatePayload);
  // The earlier version was kept only for the rewrite.
  if (student?.returnedWork[assignmentId]) {
    batch.update(doc(db, "users", student.studentId), new FieldPath("returnedWork", assignmentId), deleteField());
  }
  await batch.commit();
  if (student) delete student.returnedWork[assignmentId];

  if (assignmentId && assignmentId.startsWith("PUN_")) {
    await updateDoc(doc(db, "punishments", assignmentId), { status: "verified" }).catch(() => {});
  }

  const subIdx = store.cachedSubmissions.findIndex((s) => s.docId === docId);
  if (subIdx !== -1) {
    store.cachedSubmissions[subIdx] = { ...store.cachedSubmissions[subIdx], ...updatePayload, gradedAt: Date.now() };
  }
  if (assignmentId && assignmentId.startsWith("PUN_")) {
    const punIdx = store.cachedTeacherPunishments.findIndex((p) => p.id === assignmentId);
    if (punIdx !== -1) store.cachedTeacherPunishments[punIdx].status = "verified";
    renderTeacherPunishments(store.cachedTeacherPunishments, store.cachedStudents);
  }

  notify("Verified & feedback saved!", "success");
  renderTeacherGradingQueue(store.cachedStudents, store.cachedSubmissions);
}

async function unverifyTeacherGrade(docId, assignmentId) {
  const sub = store.cachedSubmissions.find((s) => s.docId === docId);
  const student = store.cachedStudents.find((s) => s.studentId === sub?.studentId);
  const studentLabel = student ? `${student.fullName} (${student.studentId})` : sub?.studentId || "Student";

  if (!confirm(`Call back verification for ${studentLabel}?\n\nThis will move the submission back to your ungraded Grading Queue.`)) {
    return;
  }

  await updateDoc(doc(db, "submissions", docId), {
    status: "submitted",
    gradedAt: null
  });

  if (assignmentId && assignmentId.startsWith("PUN_")) {
    await updateDoc(doc(db, "punishments", assignmentId), { status: "submitted" }).catch(() => {});
    const punIdx = store.cachedTeacherPunishments.findIndex((p) => p.id === assignmentId);
    if (punIdx !== -1) store.cachedTeacherPunishments[punIdx].status = "submitted";
    renderTeacherPunishments(store.cachedTeacherPunishments, store.cachedStudents);
  }

  const subIdx = store.cachedSubmissions.findIndex((s) => s.docId === docId);
  if (subIdx !== -1) {
    store.cachedSubmissions[subIdx].status = "submitted";
    store.cachedSubmissions[subIdx].gradedAt = null;
  }

  notify("Submission called back to Grading Queue!", "info");
  renderTeacherGradingQueue(store.cachedStudents, store.cachedSubmissions);
}

async function findTaskRef(assignmentId) {
  const collectionName = assignmentId?.startsWith("CUSTOMHW_")
    ? "customAssignments"
    : assignmentId?.startsWith("PUN_")
      ? "punishments"
      : null;
  if (!collectionName) return null;
  const ref = doc(db, collectionName, assignmentId);
  return (await getDoc(ref)).exists() ? ref : null;
}

function updateCachedTask(assignmentId, patch) {
  const hw = store.cachedTeacherHw.find((t) => t.id === assignmentId);
  const pun = store.cachedTeacherPunishments.find((t) => t.id === assignmentId);
  if (hw) Object.assign(hw, patch);
  if (pun) Object.assign(pun, patch);
  renderTeacherCustomHw(store.cachedTeacherHw, store.cachedStudents);
  renderTeacherPunishments(store.cachedTeacherPunishments, store.cachedStudents);
}

async function deleteSubmission(docId, assignmentId) {
  if (!confirm("Delete this student submission permanently?")) return;
  const taskRef = await findTaskRef(assignmentId);
  const batch = writeBatch(db);
  batch.delete(doc(db, "submissions", docId));
  if (taskRef) batch.update(taskRef, { status: "pending" });
  await batch.commit();
  updateCachedTask(assignmentId, { status: "pending" });

  store.cachedSubmissions = store.cachedSubmissions.filter((s) => s.docId !== docId);
  renderTeacherGradingQueue(store.cachedStudents, store.cachedSubmissions);
  renderTeacherHwMatrix(store.cachedStudents, store.cachedSubmissions);
  notify("Submission deleted.", "success");
}

const RETURN_REASONS = {
  improve: "Please improve this and submit it again.",
  accident: "Reopened because it was submitted by accident."
};

function returnSubmissionForRedo(docId, assignmentId) {
  const sub = store.cachedSubmissions.find((s) => s.docId === docId);
  if (!sub) return;
  const student = store.cachedStudents.find((s) => s.studentId === sub.studentId);
  const studentLabel = student ? `${student.fullName} (${student.studentId})` : sub.studentId;
  const typedNote = document.getElementById(`fb-${docId}`)?.value.trim() || sub.teacherFeedback || "";
  const tomorrow = `${getTodayStr(1)}T${new Date().toTimeString().slice(0, 5)}`;

  const { overlay, close } = openModal({
    title: `Return work to ${studentLabel}`,
    bodyHtml: `
      <form id="return-work-form">
        <div class="form-group">
          <label for="return-reason">Reason</label>
          <select id="return-reason">
            <option value="improve">It needs improvement</option>
            <option value="accident">It was submitted by accident</option>
          </select>
        </div>
        <div class="form-group">
          <label for="return-due">New Deadline</label>
          <input type="datetime-local" id="return-due" value="${tomorrow}" required />
        </div>
        <div class="form-group">
          <label for="return-note">Note for the Student (Optional)</label>
          <textarea id="return-note" rows="4" placeholder="What should they fix?">${escapeHtml(typedNote)}</textarea>
        </div>
        <p class="muted">The student gets their work back to edit, so they don't start again. The current grade and AI feedback are removed.</p>
      </form>`,
    footerHtml: `
      <button type="button" class="btn btn-outline btn-sm" data-modal-close>Cancel</button>
      <button type="submit" form="return-work-form" class="btn btn-primary btn-sm" id="return-confirm-btn">Return Work</button>`
  });

  overlay.querySelector("#return-work-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const due = overlay.querySelector("#return-due").value;
    if (!due || parseLocalDeadline(due).getTime() <= Date.now()) {
      return notify("Choose a deadline in the future.", "warning");
    }
    const note = overlay.querySelector("#return-note").value.trim() || RETURN_REASONS[overlay.querySelector("#return-reason").value];
    try {
      await withLoading(overlay.querySelector("#return-confirm-btn"), "Returning...", () =>
        returnSubmission({ sub, student, studentLabel, docId, assignmentId, newDueIso: due, note })
      );
      close();
    } catch (err) {
      console.error("Return failed:", err);
    }
  });
}

function pickReturnedWork(sub) {
  const work = {};
  ["essayText", "notes", "audioUrls", "screenshotUrls", "chartImageUrls", "rawScore", "totalQuestions"].forEach((key) => {
    const value = sub[key];
    if (Array.isArray(value) ? value.length > 0 : value != null && value !== "") work[key] = value;
  });
  return work;
}

async function returnSubmission({ sub, student, studentLabel, docId, assignmentId, newDueIso, note }) {
  // One batch: the student's work is only removed if the extension is saved with it.
  const returnedWork = pickReturnedWork(sub);
  const taskRef = await findTaskRef(assignmentId);
  const batch = writeBatch(db);
  batch.delete(doc(db, "submissions", docId));
  batch.update(
    doc(db, "users", sub.studentId),
    new FieldPath("deadlineExtensions", assignmentId),
    newDueIso,
    new FieldPath("returnedNotes", assignmentId),
    note,
    new FieldPath("returnedWork", assignmentId),
    returnedWork
  );
  if (taskRef) batch.update(taskRef, { status: "pending", dueDate: newDueIso });
  await batch.commit();

  if (student) {
    student.deadlineExtensions[assignmentId] = newDueIso;
    student.returnedNotes[assignmentId] = note;
    student.returnedWork[assignmentId] = returnedWork;
  }
  updateCachedTask(assignmentId, { status: "pending", dueDate: newDueIso });

  store.cachedSubmissions = store.cachedSubmissions.filter((s) => s.docId !== docId);
  renderTeacherGradingQueue(store.cachedStudents, store.cachedSubmissions);
  renderTeacherHwMatrix(store.cachedStudents, store.cachedSubmissions);
  notify(`Returned to ${studentLabel}. New deadline: ${formatDueDate(newDueIso)}`, "success");
}

function quickAssignPunishment(studentId, skill) {
  document.querySelector('#teacher-nav [data-target="teacher-punishments"]')?.click();
  const targetSel = document.getElementById("pun-target-select");
  if (targetSel) targetSel.value = studentId;

  const skillSel = document.getElementById("pun-skill-select");
  if (skillSel && [...skillSel.options].some((o) => o.value === skill)) {
    skillSel.value = skill;
    renderSkillConfigForm("pun-skill-select", "pun-config-container");
  }
}

function setTeacherGeminiKey() {
  const existing = localStorage.getItem("ielts_hub_gemini_key") || "";
  const input = prompt("Paste your Google AI Studio Gemini API key (saved only in this browser):", existing);
  if (input === null) return null;
  const trimmed = input.trim();
  if (trimmed) {
    localStorage.setItem("ielts_hub_gemini_key", trimmed);
    notify("Gemini API key saved to this browser!", "success");
    return trimmed;
  }
  localStorage.removeItem("ielts_hub_gemini_key");
  notify("Gemini API key cleared.", "info");
  return null;
}

async function logAiMistakesToStudent(studentId, mistakeTagCounts) {
  if (!studentId || !mistakeTagCounts || typeof mistakeTagCounts !== "object") return;
  const validEntries = Object.entries(mistakeTagCounts).filter(([k, v]) => MISTAKE_LABELS[k] && Number(v) > 0);
  if (validEntries.length === 0) return;

  const studentRef = doc(db, "users", studentId);
  const snap = await getDoc(studentRef);
  if (!snap.exists()) return;

  const currentMistakes = { ...(snap.data().permanentMistakes || {}) };
  validEntries.forEach(([key, count]) => {
    currentMistakes[key] = { wrong: (currentMistakes[key]?.wrong || 0) + Number(count) };
  });

  await updateDoc(studentRef, { permanentMistakes: currentMistakes });
  const idx = store.cachedStudents.findIndex((s) => s.studentId === studentId);
  if (idx !== -1) store.cachedStudents[idx].permanentMistakes = currentMistakes;
}

function formatAiEvaluation(rawEval) {
  if (!rawEval) return "";
  if (typeof rawEval === "string") return rawEval;
  if (Array.isArray(rawEval)) {
    return rawEval
      .map((item) => {
        if (typeof item === "string") return `• ${item}`;
        if (typeof item === "object" && item !== null) {
          const orig = item.original || item.sentence || item.before || "";
          const fixed = item.corrected || item.upgrade || item.improved || item.after || "";
          const note = item.explanation || item.reason || item.note || "";
          if (orig && fixed) {
            return `• "${orig}" → "${fixed}"${note ? ` (${note})` : ""}`;
          }
          return (
            "• " +
            Object.entries(item)
              .map(([k, v]) => `${k.replace(/([A-Z])/g, " $1").trim()}: ${formatAiEvaluation(v)}`)
              .join(" | ")
          );
        }
        return `• ${String(item)}`;
      })
      .join("\n");
  }
  if (typeof rawEval === "object") {
    return Object.entries(rawEval)
      .map(([k, v]) => {
        const label = k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()).trim();
        const formattedVal = formatAiEvaluation(v);
        return Array.isArray(v) ? `${label}:\n${formattedVal}` : `${label}: ${formattedVal}`;
      })
      .join("\n");
  }
  return String(rawEval);
}

let cachedAvailableGeminiModels = null;

async function getAvailableGeminiModels(apiKey) {
  if (cachedAvailableGeminiModels) return cachedAvailableGeminiModels;
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    );
    const data = await res.json();
    const blockedTerms = ["embedding", "image", "tts", "live", "aqa", "1.0", "1.5", "2.0", "2.5"];
    const supported = (data.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
      .map((m) => m.name.replace(/^models\//, ""))
      .filter((name) => name.includes("gemini") && !blockedTerms.some((term) => name.includes(term)));

    const prioritized = [
      ...supported.filter((n) => n === "gemini-3.8-flash"),
      ...supported.filter((n) => n !== "gemini-3.8-flash" && n.includes("flash")),
      ...supported.filter((n) => n.includes("pro"))
    ];
    cachedAvailableGeminiModels = prioritized.length > 0 ? prioritized : ["gemini-3.8-flash"];
  } catch {
    cachedAvailableGeminiModels = ["gemini-3.8-flash"];
  }
  return cachedAvailableGeminiModels;
}

async function callGeminiWithFallback(apiKey, payload, statusBtn = null) {
  const availableModels = await getAvailableGeminiModels(apiKey);
  const plan = [
    { model: availableModels[0] || "gemini-3.8-flash", delayMs: 0 },
    { model: availableModels[0] || "gemini-3.8-flash", delayMs: 2500 },
    ...(availableModels[1] ? [{ model: availableModels[1], delayMs: 500 }] : []),
    ...(availableModels[2] ? [{ model: availableModels[2], delayMs: 500 }] : []),
    { model: availableModels[0] || "gemini-3.8-flash", delayMs: 5000 }
  ];

  let lastError = null;

  for (let i = 0; i < plan.length; i++) {
    const { model, delayMs } = plan[i];
    if (delayMs > 0) {
      if (statusBtn) statusBtn.textContent = `✨ High demand, trying ${model} (${i + 1}/${plan.length})...`;
      await new Promise((r) => setTimeout(r, delayMs));
    }

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      }
    );

    const data = await res.json();
    if (res.ok) return data;

    lastError = new Error(data.error?.message || `Gemini API error (${res.status})`);
    if (res.status !== 503 && res.status !== 429 && res.status !== 404) {
      throw lastError;
    }
  }

  throw lastError;
}

// Throws instead of returning an empty result, so a blocked or cut-off reply is never saved as a grade.
function parseGeminiEvaluation(data) {
  const candidate = data.candidates?.[0];
  const text = (candidate?.content?.parts || [])
    .filter((part) => !part.thought)
    .map((part) => part.text || "")
    .join("");
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    // Handled below
  }
  if (!parsed?.evaluation) {
    const why = data.promptFeedback?.blockReason || candidate?.finishReason || "no answer";
    throw new Error(`Gemini did not return an assessment (${why}). Nothing was saved. Please try again.`);
  }
  return parsed;
}

async function transcribeAndEvaluateSpeaking(docId) {
  const sub = store.cachedSubmissions.find((s) => s.docId === docId);
  const allAudios = Array.isArray(sub?.audioUrls) && sub.audioUrls.length > 0 ? sub.audioUrls : sub?.audioUrl ? [sub.audioUrl] : [];
  if (!sub || allAudios.length === 0) return notify("No audio recording found for this submission.", "warning");

  let apiKey = localStorage.getItem("ielts_hub_gemini_key") || setTeacherGeminiKey();
  if (!apiKey) return;

  const btn = document.getElementById(`ai-spk-btn-${docId}`);
  await withLoading(btn, "⏳ Fetching audio...", async () => {
    const checkAudioPlayable = (url) =>
      new Promise((resolve) => {
        const probe = document.createElement("audio");
        probe.preload = "metadata";
        probe.onloadedmetadata = () => resolve(Number.isFinite(probe.duration) ? probe.duration > 0.3 : true);
        probe.onerror = () => resolve(false);
        probe.src = url;
      });

    const audioParts = [];
    const skippedClips = [];

    for (let i = 0; i < allAudios.length; i++) {
      const cleanUrl = toCloudinaryMp3(allAudios[i]);
      const isPlayable = await checkAudioPlayable(cleanUrl);
      if (!isPlayable) {
        skippedClips.push(i + 1);
        continue;
      }

      const audioRes = await fetch(cleanUrl);
      if (!audioRes.ok) {
        skippedClips.push(i + 1);
        continue;
      }
      const audioBlob = await audioRes.blob();
      if (audioBlob.size < 1000) {
        skippedClips.push(i + 1);
        continue;
      }

      const base64Audio = await blobToBase64(audioBlob);
      if (allAudios.length > 1) audioParts.push({ text: `[Recording ${i + 1} of ${allAudios.length}]` });
      audioParts.push({ inline_data: { mime_type: "audio/mp3", data: base64Audio } });
    }

    if (audioParts.length === 0) {
      throw new Error("All recordings in this submission are empty/corrupted (0:00). Click '↩ Return' so the student can re-record.");
    }
    if (skippedClips.length > 0) {
      notify(`Skipped empty/corrupted Recording #${skippedClips.join(", #")} and grading the valid audio...`, "warning");
    }

    if (btn) btn.textContent = "✨ Gemini analyzing...";
    const taskObj =
      store.cachedTeacherHw.find((h) => h.id === sub.assignmentId) ||
      store.cachedTeacherPunishments.find((p) => p.id === sub.assignmentId) ||
      ASSIGNMENTS.find((a) => a.id === sub.assignmentId);
    const promptContext = taskObj?.details?.questions || taskObj?.instructions || taskObj?.title || "IELTS Speaking task";

    const systemPrompt = `You are a strict, certified IELTS Speaking examiner and speech-authenticity detector.
Listen carefully to the student's audio response for this prompt: "${promptContext}".
Also analyze vocal delivery and content for memorized scripts, reading off a screen, or rehearsed template answers (e.g., flat reading intonation, unnatural pacing, reciting an unrelated memorized Part 2 story, or extreme gap between memorized C1 phrases and broken basic grammar).
Return valid JSON with four fields:
1. "transcript": Verbatim transcription preserving filler words (um, uh, like), pauses (...), and self-corrections.
2. "evaluation": Concise structured IELTS Speaking assessment (Estimated Overall Band, Fluency & Coherence, Lexical Resource, Grammatical Range & Accuracy, Pronunciation, and 2-3 Key Corrections & Upgrades).
3. "mistakeCounts": Object counting recurring error categories using ONLY keys: S_FLUENCY_HESITATION, S_GRAMMAR_TENSE, S_LEXICAL_RANGE, S_PRONUNCIATION (0 if none).
4. "integrity": Object with:
  - "risk": "LOW", "MEDIUM", or "HIGH"
  - "confidence": Number from 0 to 100
  - "reason": 1-2 concrete sentences explaining why the speech sounds spontaneous or memorized/read aloud (cite specific vocal/lexical clues).`;

    const geminiData = await callGeminiWithFallback(
      apiKey,
      {
        contents: [{ parts: [{ text: systemPrompt }, ...audioParts] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.2 }
      },
      btn
    );

    const parsed = parseGeminiEvaluation(geminiData);
    const transcript = parsed.transcript || "(No speech detected)";
    const aiEvaluation = formatAiEvaluation(parsed.evaluation);
    const mistakeCounts = parsed.mistakeCounts || {};
    const aiIntegrity = normalizeIntegrity(parsed.integrity);

    await updateDoc(doc(db, "submissions", docId), { transcript, aiEvaluation, aiIntegrity, mistakeCounts, aiMistakesLogged: true, aiShared: false });
    if (!sub.aiMistakesLogged && parsed.mistakeCounts) {
      await logAiMistakesToStudent(sub.studentId, parsed.mistakeCounts);
    }

    const subIdx = store.cachedSubmissions.findIndex((s) => s.docId === docId);
    if (subIdx !== -1) {
      store.cachedSubmissions[subIdx].transcript = transcript;
      store.cachedSubmissions[subIdx].aiEvaluation = aiEvaluation;
      store.cachedSubmissions[subIdx].aiIntegrity = aiIntegrity;
      store.cachedSubmissions[subIdx].mistakeCounts = mistakeCounts;
      store.cachedSubmissions[subIdx].aiMistakesLogged = true;
      store.cachedSubmissions[subIdx].aiShared = false;
    }

    notify("Speaking evaluated & weak spots logged!", "success");
    renderTeacherGradingQueue(store.cachedStudents, store.cachedSubmissions);
  });
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// Throws when a picture can't be loaded, so a Task 1 report is never graded without its chart.
async function loadGradingImages(images) {
  return Promise.all(
    images.map(async ({ url, source }) => {
      const blob = await fetch(toGradingImageUrl(url))
        .then((res) => (res.ok ? res.blob() : null))
        .catch(() => null);
      if (!blob?.type.startsWith("image/")) {
        throw new Error("The task picture could not be loaded, so the AI can't check the work against it. Nothing was saved. Please try again.");
      }
      return { source, mimeType: blob.type, data: await blobToBase64(blob) };
    })
  );
}

async function evaluateWritingSubmission(docId) {
  const sub = store.cachedSubmissions.find((s) => s.docId === docId);
  if (!sub || !sub.essayText) return notify("No essay text found for this submission.", "warning");

  let apiKey = localStorage.getItem("ielts_hub_gemini_key") || setTeacherGeminiKey();
  if (!apiKey) return;

  const btn = document.getElementById(`ai-wrt-btn-${docId}`);
  await withLoading(btn, "✨ Gemini grading essay...", async () => {
    const taskObj =
      store.cachedTeacherHw.find((h) => h.id === sub.assignmentId) ||
      store.cachedTeacherPunishments.find((p) => p.id === sub.assignmentId) ||
      ASSIGNMENTS.find((a) => a.id === sub.assignmentId);
    const taskType = getWritingTaskType(taskObj, sub);
    const promptText =
      taskObj?.details?.promptText || taskObj?.promptText || taskObj?.title || taskObj?.reason || sub.assignmentTitle || "IELTS Writing Task";
    const images = await loadGradingImages(getWritingImages(taskObj, sub));
    if (taskType === "task1" && images.length === 0) {
      notify("This Task 1 has no chart attached, so the AI can't check the figures.", "warning");
    } else if (!taskObj && taskType === "task2") {
      notify("The assignment for this work was deleted, so the AI is grading it as Task 2.", "warning");
    }

    const geminiData = await callGeminiWithFallback(
      apiKey,
      {
        contents: [{ parts: buildWritingParts({ taskType, promptText, essayText: sub.essayText, images }) }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.2 }
      },
      btn
    );

    const parsed = parseGeminiEvaluation(geminiData);
    const aiEvaluation = formatAiEvaluation(parsed.evaluation);
    const estimatedBand = parsed.estimatedBand || "";
    const mistakeCounts = parsed.mistakeCounts || {};
    const aiIntegrity = normalizeIntegrity(parsed.integrity);

    await updateDoc(doc(db, "submissions", docId), { aiEvaluation, aiIntegrity, mistakeCounts, aiMistakesLogged: true, aiShared: false });
    if (!sub.aiMistakesLogged && parsed.mistakeCounts) {
      await logAiMistakesToStudent(sub.studentId, parsed.mistakeCounts);
    }

    const subIdx = store.cachedSubmissions.findIndex((s) => s.docId === docId);
    if (subIdx !== -1) {
      store.cachedSubmissions[subIdx].aiEvaluation = aiEvaluation;
      store.cachedSubmissions[subIdx].aiIntegrity = aiIntegrity;
      store.cachedSubmissions[subIdx].mistakeCounts = mistakeCounts;
      store.cachedSubmissions[subIdx].aiMistakesLogged = true;
      store.cachedSubmissions[subIdx].aiShared = false;
    }

    notify("Writing evaluated & weak spots logged!", "success");
    renderTeacherGradingQueue(store.cachedStudents, store.cachedSubmissions);

    const bandSelect = document.getElementById(`band-${docId}`);
    if (bandSelect && estimatedBand && [...bandSelect.options].some((o) => o.value === estimatedBand)) {
      bandSelect.value = estimatedBand;
    }
  });
}

export async function renderTeacherAttendanceManager() {
  const canvas = document.getElementById("teacher-qr-canvas");
  const dateLabel = document.getElementById("qr-date-label");
  if (!canvas) return;

  if (typeof QRCode === "undefined") {
    try {
      await loadExternalScript(QRCODE_JS_CDN);
    } catch (err) {
      console.error("QRCode library failed to load:", err);
    }
  }

  const today = getTodayStr();
  if (dateLabel) dateLabel.textContent = `Lesson Date: ${today}`;

  const checkinUrl = `${window.location.origin}${window.location.pathname}?checkin=${today}`;
  if (typeof QRCode !== "undefined") {
    QRCode.toCanvas(canvas, checkinUrl, { width: 200, margin: 2, color: { dark: "#0f172a", light: "#ffffff" } }, (e) => {
      if (e) console.error(e);
    });
  }

  const attSnap = await getDocs(query(collection(db, "attendance"), where("date", "==", today)));
  const attendedMap = {};
  attSnap.forEach((d) => {
    attendedMap[d.data().studentId] = normalizeAttendance(d.data());
  });

  const tbody = document.getElementById("teacher-attendance-tbody");
  if (!tbody) return;
  if (store.cachedStudents.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" class="muted center">No students in roster.</td></tr>`;
    return;
  }

  tbody.innerHTML = store.cachedStudents
    .map((s) => {
      const record = attendedMap[s.studentId];
      const status = record?.status || "Absent";
      const timeStr = record?.checkedInAt?.toDate
        ? record.checkedInAt.toDate().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        : "—";
      const badgeClass = status === "Present" ? "badge-green" : status === "Late" ? "badge-yellow" : "badge-red";
      return `
      <tr>
        <td><strong>${escapeHtml(s.studentId)}</strong></td>
        <td>${escapeHtml(s.fullName)}</td>
        <td><span class="badge ${badgeClass}">${escapeHtml(status)}</span></td>
        <td>${timeStr}</td>
      </tr>`;
    })
    .join("");
}

async function openPrintableTeacherReports(lang = "ru") {
  const isRu = lang === "ru";
  if (!store.cachedStudents || store.cachedStudents.length === 0) {
    return notify(
      isRu ? "Список учеников пуст. Сначала нажмите Refresh." : "Student roster is empty. Please click Refresh first.",
      "warning"
    );
  }

  const printWin = window.open("", "_blank");
  if (!printWin) {
    return notify(
      isRu ? "Разрешите всплывающие окна в браузере для печати отчётов." : "Please allow pop-ups in your browser to print reports.",
      "warning"
    );
  }
  printWin.document.write(
    `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${isRu ? "Формирование отчётов..." : "Generating Reports..."}</title></head><body style="font-family:system-ui,sans-serif;padding:32px;color:#0f172a;">⏳ ${
      isRu
        ? "Загружаем данные посещаемости, карточек, домашних заданий и пробных тестов..."
        : "Loading attendance, flashcard, homework, and mock exam records..."
    }</body></html>`
  );

  try {
    await ensureTeacherMocksLoaded();
    const attSnap = await getDocs(collection(db, "attendance"));
    const attRecords = [];
    attSnap.forEach((d) => attRecords.push(normalizeAttendance(d.data())));

    const html = buildPrintableReportsHtml({
      students: store.cachedStudents,
      submissions: store.cachedSubmissions,
      mocks: store.cachedMocks,
      customHw: store.cachedTeacherHw,
      attendance: attRecords,
      lang
    });

    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
  } catch (err) {
    printWin.close();
    console.error("Print report error:", err);
    notify(isRu ? `Ошибка формирования отчёта: ${err.message}` : `Failed to generate printable report: ${err.message}`, "error");
  }
}

function buildPrintableReportsHtml({ students, submissions, mocks, customHw, attendance, lang = "ru" }) {
  const isRu = lang === "ru";
  const t = isRu
    ? {
        htmlLang: "ru",
        docTitle: "Отчёт успеваемости и посещаемости — Ambition Group",
        toolbarReady: "Готово к печати:",
        toolbarSummary: (n) => `1 лист посещаемости + 1 сводный лист группы + ${n} индивидуальных листов.`,
        printBtn: "🖨️ Распечатать / Сохранить в PDF",
        stPresent: "Был",
        stLate: "Опозд.",
        stAbsent: "Проп.",
        attTitle: "Ambition Group | IELTS Hub — Таблица посещаемости",
        attSub: (sCount, dCount) => `Учеников в группе: ${sCount} • Проведено занятий: ${dCount}`,
        printedTag: "Дата печати:",
        dateTag: "Дата:",
        colNum: "№",
        colName: "ФИО ученика",
        colRate: "%",
        grpTitle: "Сводная статистика успеваемости группы",
        grpSub: "Сравнительные показатели группы Ambition Group",
        kpiAvgAtt: "Средняя посещаемость",
        kpiHwOnTime: "ДЗ сдано вовремя (средн.)",
        kpiAnki: "Карточки Anki (средн.)",
        cardsUnit: "карт.",
        avgStreak: (v) => `Средний стрик: ${v} дн.`,
        kpiGroupMock: "Средний Mock Band группы",
        thAttend: "Посещ.",
        thCardsStreak: "Карточки (Стрик)",
        thHwOnTime: "ДЗ вовремя",
        thLateMissing: "Опозд. / Проп.",
        thAvgHwBand: "Ср. ДЗ Band",
        thMockBand: "Mock Band",
        grpMistakesTitle: "Наиболее частые ошибки в группе:",
        indTitle: "Индивидуальный отчёт об успеваемости",
        indKpiCards: "Повторение карточек (Anki)",
        indTodayStreak: (today, streak) => `Сегодня: ${today} • Стрик: 🔥 ${streak} дн.`,
        cmpCards: (v) => `Среднее по группе: <strong>${v} карт.</strong>`,
        indKpiHw: "Выполнение ДЗ вовремя",
        indHwBreakdown: (ot, lt, ms) => `Вовремя: ${ot} • Опозд.: ${lt} • Не сдано: ${ms}`,
        cmpGroupAvg: (v) => `Среднее по группе: <strong>${v}</strong>`,
        indKpiAtt: "Посещаемость занятий",
        indAttBreakdown: (p, l, a) => `Был: ${p} • Опозд.: ${l} • Проп.: ${a}`,
        indKpiBand: "Средний балл IELTS",
        indAvgHwBand: (v) => `Средний балл за ДЗ: ${v}`,
        cmpMock: (v) => `Средний Mock группы: <strong>${v}</strong>`,
        trajTitle: "1. Динамика баллов (Band Score Trajectory)",
        noTrajData: "Недостаточно оценок для построения графика.",
        sec1Title: "2. Сравнение результатов по навыкам (Ученик vs Группа)",
        thMetric: "Показатель",
        studentAvgRow: (name) => `<strong>${escapeHtml(name)} (средн.)</strong>`,
        groupAvgRow: "Средний показатель по группе",
        sec2Title: "3. История пробных экзаменов (Mock Exams)",
        thMockTitle: "Название Mock-теста",
        noMocks: "Пробные экзамены (Mock Tests) ещё не проводились.",
        sec3Title: "4. Профиль зон роста (анализ ошибок):",
        perTestUnit: "/ тест",
        perTaskUnit: "/ ответ",
        noMistakes: "Повторяющихся ошибок не зафиксировано.",
        sec4Title: "5. Несданные / просроченные задания:",
        moreItems: (n) => `...и ещё ${n}`,
        allSubmitted: "Все прошедшие задания сданы!",
        sec5Title: "6. Детализация посещаемости по датам",
        noAttLogs: "Нет записей посещаемости"
      }
    : {
        htmlLang: "en",
        docTitle: "Student Progress & Attendance Report — Ambition Group",
        toolbarReady: "Ready to Print:",
        toolbarSummary: (n) => `1 Group Attendance Matrix + 1 Group Summary + ${n} Individual Student Reports.`,
        printBtn: "🖨️ Print / Save as PDF",
        stPresent: "Present",
        stLate: "Late",
        stAbsent: "Absent",
        attTitle: "Ambition Group | IELTS Hub — Group Attendance Matrix",
        attSub: (sCount, dCount) => `Active Students: ${sCount} • Sessions Recorded: ${dCount}`,
        printedTag: "Printed:",
        dateTag: "Date:",
        colNum: "#",
        colName: "Full Name",
        colRate: "Rate",
        grpTitle: "Group Academic & Effort Summary",
        grpSub: "Cohort Benchmark Overview — Ambition Group",
        kpiAvgAtt: "Avg. Attendance Rate",
        kpiHwOnTime: "HW Submitted On Time",
        kpiAnki: "Anki Cards (Group Avg.)",
        cardsUnit: "cards",
        avgStreak: (v) => `Avg. Streak: ${v} days`,
        kpiGroupMock: "Group Mock Band Avg.",
        thAttend: "Attend.",
        thCardsStreak: "Cards (Streak)",
        thHwOnTime: "HW On Time",
        thLateMissing: "Late / Missing",
        thAvgHwBand: "Avg. HW Band",
        thMockBand: "Mock Band",
        grpMistakesTitle: "Most Common Group Error Categories:",
        indTitle: "Individual Student Progress Report",
        indKpiCards: "Vocabulary Flashcards (Anki)",
        indTodayStreak: (today, streak) => `Today: ${today} • Streak: 🔥 ${streak}d`,
        cmpCards: (v) => `Group Average: <strong>${v} cards</strong>`,
        indKpiHw: "Homework Timeliness",
        indHwBreakdown: (ot, lt, ms) => `On Time: ${ot} • Late: ${lt} • Missing: ${ms}`,
        cmpGroupAvg: (v) => `Group Average: <strong>${v}</strong>`,
        indKpiAtt: "Class Attendance",
        indAttBreakdown: (p, l, a) => `Present: ${p} • Late: ${l} • Absent: ${a}`,
        indKpiBand: "IELTS Band Performance",
        indAvgHwBand: (v) => `Avg. Homework Band: ${v}`,
        cmpMock: (v) => `Group Mock Avg.: <strong>${v}</strong>`,
        trajTitle: "1. Band Score Trajectory",
        noTrajData: "Not enough scored submissions yet to plot trajectory.",
        sec1Title: "2. Skill-by-Skill Comparison (Student vs. Group Average)",
        thMetric: "Metric",
        studentAvgRow: (name) => `<strong>${escapeHtml(name)} (Avg.)</strong>`,
        groupAvgRow: "Group Cohort Average",
        sec2Title: "3. Mock Exam Score History",
        thMockTitle: "Mock Exam Title",
        noMocks: "No mock exam scores recorded yet.",
        sec3Title: "4. Focus Areas & Error Breakdown:",
        perTestUnit: "/ test",
        perTaskUnit: "/ task",
        noMistakes: "No recurring error patterns recorded.",
        sec4Title: "5. Missing / Overdue Assignments:",
        moreItems: (n) => `...and ${n} more`,
        allSubmitted: "All past-due assignments submitted!",
        sec5Title: "6. Session-by-Session Attendance Log",
        noAttLogs: "No attendance records logged yet."
      };

  const todayStr = getTodayStr();
  const yesterdayStr = getTodayStr(-1);
  const nowMs = Date.now();
  const activeIds = new Set(students.map((s) => s.studentId));

  const dateSet = new Set();
  const attByStudentDate = {};
  attendance.forEach((rec) => {
    if (!rec.date || !activeIds.has(rec.studentId)) return;
    dateSet.add(rec.date);
    attByStudentDate[`${rec.studentId}_${rec.date}`] = rec;
  });
  const sortedDates = Array.from(dateSet).sort();

  const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
  const fmtNum = (val, digits = 1) => (val == null ? "—" : Number(val).toFixed(digits));
  const shortDate = (iso) => {
    const parts = iso.split("-");
    return parts.length === 3 ? `${parts[2]}.${parts[1]}` : iso;
  };

  const formatCategoryLabel = (key, skillHint = "") => {
    const raw = MISTAKE_LABELS[key] || key;
    if (raw.includes(":")) return raw;
    if (key.startsWith("W_")) return `Writing: ${raw}`;
    if (key.startsWith("S_")) return `Speaking: ${raw}`;
    const sk = (skillHint || "").toLowerCase();
    if (sk === "reading") return `Reading: ${raw}`;
    if (sk === "listening") return `Listening: ${raw}`;
    if (["TFNG", "YNNG", "MATCHING_HEADINGS", "MATCHING_INFO", "MATCHING_FEATURES", "MATCHING_SENTENCE_ENDINGS", "NOTE_COMPLETION", "SUMMARY_COMPLETION", "TABLE_COMPLETION", "FLOW_CHART_COMPLETION", "DIAGRAM_LABELLING"].includes(key)) {
      return `Reading: ${raw}`;
    }
    return raw;
  };

  const findTaskMeta = (assignmentId) =>
    ASSIGNMENTS.find((a) => a.id === assignmentId) ||
    customHw.find((a) => a.id === assignmentId) ||
    store.cachedTeacherPunishments.find((p) => p.id === assignmentId);

  const extractDateIso = (sub) => {
    if (sub.submittedAt?.toDate) return sub.submittedAt.toDate().toISOString().slice(0, 10);
    if (typeof sub.submittedAt?.seconds === "number") {
      return new Date(sub.submittedAt.seconds * 1000).toISOString().slice(0, 10);
    }
    if (sub.date) return sub.date;
    const hw = findTaskMeta(sub.assignmentId);
    if (hw?.dueDate) return hw.dueDate.slice(0, 10);
    return todayStr;
  };

  // Build SVG Band Trajectory Chart for a student
  const buildTrajectorySvg = (sSubs, sMocks) => {
    const slotsByKey = new Map();
    const ensureSlot = (slotKey, sortKey, label) => {
      if (!slotsByKey.has(slotKey)) {
        slotsByKey.set(slotKey, { sortKey, label, L: [], R: [], W: [], S: [], M: [] });
      }
      return slotsByKey.get(slotKey);
    };

    sMocks.forEach((m, idx) => {
      const d = m.date || `2026-01-0${idx + 1}`;
      const shortMock = (m.mockTitle || "Mock")
        .replace(/\s*20\d{2}\s*/g, " ")
        .replace(/Mock Exam/i, "Mock")
        .trim();
      const slot = ensureSlot(`MOCK_${d}_${idx}`, `${d}_0`, shortMock);
      if (m.listening != null) slot.L.push(Number(m.listening));
      if (m.reading != null) slot.R.push(Number(m.reading));
      if (m.writing != null) slot.W.push(Number(m.writing));
      if (m.speaking != null) slot.S.push(Number(m.speaking));
      if (m.overall != null) slot.M.push(Number(m.overall));
    });

    const sortedSubs = [...sSubs].sort((a, b) => {
      const tA = a.submittedAt?.toMillis ? a.submittedAt.toMillis() : 0;
      const tB = b.submittedAt?.toMillis ? b.submittedAt.toMillis() : 0;
      return tA - tB;
    });

    sortedSubs.forEach((sub) => {
      const sk = (sub.skill || "").toLowerCase();
      const hw = findTaskMeta(sub.assignmentId);
      if (sub.isDrill || (hw && hw.isDrill)) return;
      if ((sk === "reading" || sk === "listening") && sub.totalQuestions != null && Number(sub.totalQuestions) % 40 !== 0) {
        return;
      }

      let bandsToPlot = [];
      if (Array.isArray(sub.setBands) && sub.setBands.length > 0) {
        bandsToPlot = sub.setBands.map(Number).filter((n) => !isNaN(n));
      } else if (Array.isArray(sub.setScores) && sub.setScores.length > 0) {
        bandsToPlot = sub.setScores.map((sc) => rawToIeltsBand(Number(sc), 40));
      } else if (sub.bandScore != null && !isNaN(Number(sub.bandScore))) {
        bandsToPlot = [Number(sub.bandScore)];
      } else if ((sk === "listening" || sk === "reading") && sub.rawScore != null) {
        bandsToPlot = [rawToIeltsBand(Number(sub.rawScore), Number(sub.totalQuestions) || 40)];
      }

      if (bandsToPlot.length === 0) return;

      const d = extractDateIso(sub);
      const slot = ensureSlot(`DATE_${d}`, `${d}_1`, shortDate(d));
      if (sk === "listening") slot.L.push(...bandsToPlot);
      else if (sk === "reading") slot.R.push(...bandsToPlot);
      else if (sk === "writing") slot.W.push(...bandsToPlot);
      else if (sk === "speaking") slot.S.push(...bandsToPlot);
    });

    const expanded = [];
    Array.from(slotsByKey.values())
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
      .forEach((slot) => {
        const maxPoints = Math.max(1, slot.L.length, slot.R.length, slot.W.length, slot.S.length, slot.M.length);
        for (let i = 0; i < maxPoints; i++) {
          expanded.push({
            label: slot.label,
            L: slot.L[i] ?? null,
            R: slot.R[i] ?? null,
            W: slot.W[i] ?? null,
            S: slot.S[i] ?? null,
            M: slot.M[i] ?? null
          });
        }
      });

    const timeline = expanded.slice(-18);

    if (timeline.length === 0) {
      return `<div class="muted" style="font-size:11.5px;padding:8px 0;">${t.noTrajData}</div>`;
    }

    const W = 680;
    const H = 148;
    const padL = 28;
    const padR = 16;
    const padT = 12;
    const padB = 24;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const minB = 4.0;
    const maxB = 9.0;

    const getX = (i) => (timeline.length === 1 ? padL + plotW / 2 : padL + (i / (timeline.length - 1)) * plotW);
    const getY = (b) => padT + ((maxB - Math.max(minB, Math.min(maxB, b))) / (maxB - minB)) * plotH;

    const gridLines = [4.0, 5.0, 6.0, 7.0, 8.0, 9.0]
      .map((b) => {
        const y = getY(b).toFixed(1);
        return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#e2e8f0" stroke-width="1" />
                <text x="${padL - 5}" y="${Number(y) + 3}" font-size="9" fill="#64748b" text-anchor="end">${b.toFixed(1)}</text>`;
      })
      .join("");

    const labelStep = timeline.length > 10 ? Math.ceil(timeline.length / 9) : 1;
    const xLabels = timeline
      .map((pt, i) => {
        if (i % labelStep !== 0 && i !== timeline.length - 1) return "";
        const x = getX(i).toFixed(1);
        const safeLbl = pt.label.length > 13 ? pt.label.slice(0, 12) + "…" : pt.label;
        return `<text x="${x}" y="${H - 6}" font-size="9" fill="#475569" text-anchor="middle">${escapeHtml(safeLbl)}</text>`;
      })
      .join("");

    const renderSeries = (key, color, isMock = false) => {
      const pts = [];
      timeline.forEach((pt, i) => {
        if (pt[key] != null) pts.push({ x: getX(i), y: getY(pt[key]), val: pt[key] });
      });
      if (pts.length === 0) return "";
      const poly =
        pts.length > 1
          ? `<polyline fill="none" stroke="${color}" stroke-width="${isMock ? "2.2" : "1.8"}" ${isMock ? 'stroke-dasharray="4 2"' : ""} points="${pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")}" />`
          : "";
      const dots = pts
        .map((p) =>
          isMock
            ? `<rect x="${(p.x - 3.5).toFixed(1)}" y="${(p.y - 3.5).toFixed(1)}" width="7" height="7" fill="${color}" />`
            : `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.2" fill="${color}" />`
        )
        .join("");
      return poly + dots;
    };

    return `
      <div class="section-box" style="padding:8px 10px;">
        <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">
          ${gridLines}
          ${xLabels}
          ${renderSeries("L", "#2563eb")}
          ${renderSeries("R", "#16a34a")}
          ${renderSeries("W", "#d97706")}
          ${renderSeries("S", "#e11d48")}
          ${renderSeries("M", "#0f172a", true)}
        </svg>
        <div style="display:flex;justify-content:center;gap:14px;flex-wrap:wrap;font-size:10px;margin-top:4px;color:#334155;">
          <span><strong style="color:#0f172a;">■</strong> Overall Mock</span>
          <span><strong style="color:#2563eb;">●</strong> Listening</span>
          <span><strong style="color:#16a34a;">●</strong> Reading</span>
          <span><strong style="color:#d97706;">●</strong> Writing</span>
          <span><strong style="color:#e11d48;">●</strong> Speaking</span>
        </div>
      </div>`;
  };

  // Compute accurate per-test / per-task error breakdown
  const computeStudentErrorBreakdown = (sSubs, fallbackPermanent) => {
    const agg = {};
    const recentSubs = [...sSubs]
      .sort((a, b) => extractDateIso(b).localeCompare(extractDateIso(a)))
      .slice(0, 10);

    recentSubs.forEach((sub) => {
      if (!sub.mistakeCounts || typeof sub.mistakeCounts !== "object") return;
      const sk = (sub.skill || "").toLowerCase();
      const isObjTest = sk === "reading" || sk === "listening";
      const setsCount = isObjTest
        ? Array.isArray(sub.setScores) && sub.setScores.length > 0
          ? sub.setScores.length
          : Math.max(1, Math.round((Number(sub.totalQuestions) || 40) / 40))
        : 1;

      Object.entries(sub.mistakeCounts).forEach(([k, v]) => {
        const wrong = Number(v) || 0;
        if (wrong <= 0) return;
        const compositeKey = `${sk}|${k}`;
        if (!agg[compositeKey]) {
          agg[compositeKey] = {
            label: formatCategoryLabel(k, sk),
            totalWrong: 0,
            units: 0,
            isObjTest
          };
        }
        agg[compositeKey].totalWrong += wrong;
        agg[compositeKey].units += setsCount;
      });
    });

    let items = Object.values(agg);
    if (items.length === 0 && fallbackPermanent) {
      items = Object.entries(fallbackPermanent)
        .filter(([, v]) => (v?.wrong || 0) > 0)
        .map(([k, v]) => ({
          label: formatCategoryLabel(k),
          totalWrong: Number(v.wrong) || 0,
          units: 1,
          isObjTest: !k.startsWith("W_") && !k.startsWith("S_")
        }));
    }

    const totalAllWrong = items.reduce((sum, it) => sum + it.totalWrong, 0) || 1;
    return items
      .map((it) => ({
        label: it.label,
        totalWrong: it.totalWrong,
        perUnit: (it.totalWrong / Math.max(1, it.units)).toFixed(1),
        unitText: it.isObjTest ? t.perTestUnit : t.perTaskUnit,
        sharePct: Math.round((it.totalWrong / totalAllWrong) * 100)
      }))
      .sort((a, b) => b.totalWrong - a.totalWrong)
      .slice(0, 5);
  };

  // 2. Compute individual metrics for each student
  const studentReports = students.map((s) => {
    let presentCount = 0;
    let lateAttCount = 0;
    let absentCount = 0;
    const dailyAtt = sortedDates.map((d) => {
      const rec = attByStudentDate[`${s.studentId}_${d}`];
      const status = rec?.status || "Absent";
      if (status === "Present") presentCount++;
      else if (status === "Late") lateAttCount++;
      else absentCount++;
      return { date: d, status };
    });
    const totalLessons = sortedDates.length;
    const attRate = totalLessons > 0 ? Math.round(((presentCount + lateAttCount) / totalLessons) * 100) : null;

    const st = s.ankiStats || {};
    const totalCards = Number(st.totalReviewed || 0);
    const todayCards = st.lastReviewedDate === todayStr ? Number(st.todayCount || 0) : 0;
    const streak = st.lastReviewedDate && st.lastReviewedDate >= yesterdayStr ? Number(st.streak || 0) : 0;

    const studentCustom = customHw
      .filter((tItem) => tItem.studentId === s.studentId || tItem.studentId === "ALL")
      .map((tItem) => ({ id: tItem.id, title: tItem.title || tItem.reason, skill: tItem.skill, dueDate: tItem.dueDate }));
    const allTasks = [...ASSIGNMENTS, ...studentCustom];

    let onTimeHw = 0;
    let lateHw = 0;
    let missingHw = 0;
    const missingTitles = [];

    allTasks.forEach((task) => {
      const sub = submissions.find((item) => item.studentId === s.studentId && item.assignmentId === task.id);
      const effectiveDue = s.deadlineExtensions?.[task.id] || task.dueDate;
      const dueMs = effectiveDue ? parseLocalDeadline(effectiveDue).getTime() : 0;
      const isPastDue = dueMs > 0 && nowMs > dueMs;

      if (sub) {
        if (sub.isLate) lateHw++;
        else onTimeHw++;
      } else if (isPastDue) {
        missingHw++;
        missingTitles.push(task.title);
      }
    });

    const dueTotal = onTimeHw + lateHw + missingHw;
    const onTimeRate = dueTotal > 0 ? Math.round((onTimeHw / dueTotal) * 100) : null;

    const sSubs = submissions.filter((item) => item.studentId === s.studentId);
    const gradedBands = sSubs.filter((item) => item.bandScore != null).map((item) => Number(item.bandScore));
    const avgHwBand = avg(gradedBands);

    const sMocks = mocks
      .filter((m) => m.studentId === s.studentId)
      .sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    const avgMockOverall = avg(sMocks.map((m) => Number(m.overall)).filter((n) => !isNaN(n)));
    const avgMockL = avg(sMocks.map((m) => Number(m.listening)).filter((n) => !isNaN(n)));
    const avgMockR = avg(sMocks.map((m) => Number(m.reading)).filter((n) => !isNaN(n)));
    const avgMockW = avg(sMocks.map((m) => Number(m.writing)).filter((n) => !isNaN(n)));
    const avgMockS = avg(sMocks.map((m) => Number(m.speaking)).filter((n) => !isNaN(n)));

    const errorProfile = computeStudentErrorBreakdown(sSubs, s.permanentMistakes);
    const trajectorySvg = buildTrajectorySvg(sSubs, sMocks);

    return {
      student: s,
      presentCount,
      lateAttCount,
      absentCount,
      dailyAtt,
      attRate,
      totalCards,
      todayCards,
      streak,
      onTimeHw,
      lateHw,
      missingHw,
      dueTotal,
      onTimeRate,
      missingTitles,
      avgHwBand,
      sMocks,
      avgMockOverall,
      avgMockL,
      avgMockR,
      avgMockW,
      avgMockS,
      errorProfile,
      trajectorySvg
    };
  });

  // 3. Group Averages
  const groupStats = {
    avgAttRate: avg(studentReports.map((r) => r.attRate).filter((v) => v != null)),
    avgOnTimeRate: avg(studentReports.map((r) => r.onTimeRate).filter((v) => v != null)),
    avgCards: avg(studentReports.map((r) => r.totalCards)),
    avgStreak: avg(studentReports.map((r) => r.streak)),
    avgMockOverall: avg(studentReports.map((r) => r.avgMockOverall).filter((v) => v != null)),
    avgMockL: avg(studentReports.map((r) => r.avgMockL).filter((v) => v != null)),
    avgMockR: avg(studentReports.map((r) => r.avgMockR).filter((v) => v != null)),
    avgMockW: avg(studentReports.map((r) => r.avgMockW).filter((v) => v != null)),
    avgMockS: avg(studentReports.map((r) => r.avgMockS).filter((v) => v != null)),
    avgHwBand: avg(studentReports.map((r) => r.avgHwBand).filter((v) => v != null))
  };

  const groupMistakeMap = sumMistakeTotals(submissions);
  const topGroupMistakes = Object.entries(groupMistakeMap)
    .map(([k, count]) => ({ label: formatCategoryLabel(k), count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const translateStatus = (status) =>
    status === "Present" ? t.stPresent : status === "Late" ? t.stLate : t.stAbsent;

  // PAGE 1: Unified Group Attendance Matrix
  const attHeaderDates = sortedDates.map((d) => `<th class="center">${escapeHtml(shortDate(d))}</th>`).join("");
  const attRows = studentReports
    .map((r, idx) => {
      const cells = r.dailyAtt
        .map((item) => {
          const cls = item.status === "Present" ? "st-ok" : item.status === "Late" ? "st-late" : "st-abs";
          return `<td class="center ${cls}">${escapeHtml(translateStatus(item.status))}</td>`;
        })
        .join("");
      return `
        <tr>
          <td class="center">${idx + 1}</td>
          <td><strong>${escapeHtml(r.student.studentId)}</strong></td>
          <td>${escapeHtml(r.student.fullName)}</td>
          ${cells}
          <td class="center"><strong>${r.presentCount}</strong></td>
          <td class="center">${r.lateAttCount}</td>
          <td class="center">${r.absentCount}</td>
          <td class="center"><strong>${r.attRate != null ? `${r.attRate}%` : "—"}</strong></td>
        </tr>`;
    })
    .join("");

  const attendancePageHtml = `
    <div class="page page-break">
      <div class="header-row">
        <div>
          <h1>${t.attTitle}</h1>
          <div class="sub">${t.attSub(students.length, sortedDates.length)}</div>
        </div>
        <div class="date-tag">${t.printedTag} ${escapeHtml(todayStr)}</div>
      </div>
      <table>
        <thead>
          <tr>
            <th class="center">${t.colNum}</th>
            <th>ID</th>
            <th>${t.colName}</th>
            ${attHeaderDates}
            <th class="center">${t.stPresent}</th>
            <th class="center">${t.stLate}</th>
            <th class="center">${t.stAbsent}</th>
            <th class="center">${t.colRate}</th>
          </tr>
        </thead>
        <tbody>${attRows}</tbody>
      </table>
    </div>`;

  // PAGE 2: Group Performance Summary
  const groupSummaryRows = studentReports
    .map(
      (r, idx) => `
      <tr>
        <td class="center">${idx + 1}</td>
        <td><strong>${escapeHtml(r.student.studentId)}</strong></td>
        <td>${escapeHtml(r.student.fullName)}</td>
        <td class="center">${r.attRate != null ? `${r.attRate}%` : "—"}</td>
        <td class="center"><strong>${r.totalCards}</strong> <span class="muted">(🔥${r.streak}${isRu ? "д" : "d"})</span></td>
        <td class="center">${r.onTimeHw}/${r.dueTotal} (${r.onTimeRate != null ? `${r.onTimeRate}%` : "—"})</td>
        <td class="center">${r.lateHw} / ${r.missingHw}</td>
        <td class="center">${fmtNum(r.avgHwBand)}</td>
        <td class="center"><strong>${fmtNum(r.avgMockOverall)}</strong></td>
      </tr>`
    )
    .join("");

  const groupPageHtml = `
    <div class="page page-break">
      <div class="header-row">
        <div>
          <h1>${t.grpTitle}</h1>
          <div class="sub">${t.grpSub}</div>
        </div>
        <div class="date-tag">${t.dateTag} ${escapeHtml(todayStr)}</div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-box">
          <div class="kpi-label">${t.kpiAvgAtt}</div>
          <div class="kpi-val">${groupStats.avgAttRate != null ? `${Math.round(groupStats.avgAttRate)}%` : "—"}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">${t.kpiHwOnTime}</div>
          <div class="kpi-val">${groupStats.avgOnTimeRate != null ? `${Math.round(groupStats.avgOnTimeRate)}%` : "—"}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">${t.kpiAnki}</div>
          <div class="kpi-val">${groupStats.avgCards != null ? Math.round(groupStats.avgCards) : 0} ${t.cardsUnit}</div>
          <div class="kpi-sub">${t.avgStreak(groupStats.avgStreak != null ? groupStats.avgStreak.toFixed(1) : 0)}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">${t.kpiGroupMock}</div>
          <div class="kpi-val">${fmtNum(groupStats.avgMockOverall)}</div>
          <div class="kpi-sub">L: ${fmtNum(groupStats.avgMockL)} | R: ${fmtNum(groupStats.avgMockR)} | W: ${fmtNum(groupStats.avgMockW)} | S: ${fmtNum(groupStats.avgMockS)}</div>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th class="center">${t.colNum}</th>
            <th>ID</th>
            <th>${t.colName}</th>
            <th class="center">${t.thAttend}</th>
            <th class="center">${t.thCardsStreak}</th>
            <th class="center">${t.thHwOnTime}</th>
            <th class="center">${t.thLateMissing}</th>
            <th class="center">${t.thAvgHwBand}</th>
            <th class="center">${t.thMockBand}</th>
          </tr>
        </thead>
        <tbody>${groupSummaryRows}</tbody>
      </table>

      ${
        topGroupMistakes.length > 0
          ? `<div class="section-box" style="margin-top:12px;">
               <strong>${t.grpMistakesTitle}</strong>
               <div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:8px;">
                 ${topGroupMistakes.map((m) => `<span class="pill">${escapeHtml(m.label)}: <strong>${m.count}</strong></span>`).join("")}
               </div>
             </div>`
          : ""
      }
    </div>`;

  // PAGES 3..N: Individual Student Performance Reports
  const individualPagesHtml = studentReports
    .map((r, index) => {
      const isLast = index === studentReports.length - 1;
      const mockHistoryHtml =
        r.sMocks.length > 0
          ? `<table>
               <thead>
                 <tr>
                   <th>${isRu ? "Дата" : "Date"}</th>
                   <th>${t.thMockTitle}</th>
                   <th class="center">Listening</th>
                   <th class="center">Reading</th>
                   <th class="center">Writing</th>
                   <th class="center">Speaking</th>
                   <th class="center">Overall</th>
                 </tr>
               </thead>
               <tbody>
                 ${r.sMocks
                   .map(
                     (m) => `
                   <tr>
                     <td>${escapeHtml(m.date || "—")}</td>
                     <td>${escapeHtml(m.mockTitle || "Mock Exam")}</td>
                     <td class="center">${m.listening ?? "—"}</td>
                     <td class="center">${m.reading ?? "—"}</td>
                     <td class="center">${m.writing ?? "—"}</td>
                     <td class="center">${m.speaking ?? "—"}</td>
                     <td class="center"><strong>${m.overall ?? "—"}</strong></td>
                   </tr>`
                   )
                   .join("")}
               </tbody>
             </table>`
          : `<div class="muted" style="font-size:11.5px;">${t.noMocks}</div>`;

      const errorBarsHtml =
        r.errorProfile.length > 0
          ? r.errorProfile
              .map(
                (item) => `
                <div style="margin-top:6px;">
                  <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:2px;">
                    <span>${escapeHtml(item.label)}</span>
                    <strong style="color:#e11d48;">${item.sharePct}% (${item.perUnit} ${item.unitText})</strong>
                  </div>
                  <div style="height:5px;background:#e2e8f0;border-radius:99px;overflow:hidden;">
                    <div style="height:100%;width:${Math.min(100, Math.max(8, item.sharePct * 2.5))}%;background:#e11d48;border-radius:99px;"></div>
                  </div>
                </div>`
              )
              .join("")
          : `<div class="muted" style="margin-top:6px;font-size:11.5px;">${t.noMistakes}</div>`;

      const attStripHtml =
        r.dailyAtt.length > 0
          ? r.dailyAtt
              .map((d) => {
                const cls = d.status === "Present" ? "st-ok" : d.status === "Late" ? "st-late" : "st-abs";
                return `<span class="att-chip ${cls}">${escapeHtml(shortDate(d.date))}: <strong>${escapeHtml(translateStatus(d.status))}</strong></span>`;
              })
              .join("")
          : `<span class="muted">${t.noAttLogs}</span>`;

      return `
      <div class="page ${isLast ? "" : "page-break"}">
        <div class="header-row">
          <div>
            <h1>${t.indTitle}</h1>
            <div class="student-banner">${escapeHtml(r.student.fullName)} <span class="id-badge">${escapeHtml(r.student.studentId)}</span></div>
          </div>
          <div class="date-tag">Ambition Group | IELTS Hub<br>${t.dateTag} ${escapeHtml(todayStr)}</div>
        </div>

        <div class="kpi-grid">
          <div class="kpi-box">
            <div class="kpi-label">${t.indKpiCards}</div>
            <div class="kpi-val">${r.totalCards} ${t.cardsUnit}</div>
            <div class="kpi-sub">${t.indTodayStreak(r.todayCards, r.streak)}</div>
            <div class="cmp-line">${t.cmpCards(groupStats.avgCards != null ? Math.round(groupStats.avgCards) : 0)}</div>
          </div>

          <div class="kpi-box">
            <div class="kpi-label">${t.indKpiHw}</div>
            <div class="kpi-val">${r.onTimeRate != null ? `${r.onTimeRate}%` : "—"}</div>
            <div class="kpi-sub">${t.indHwBreakdown(r.onTimeHw, r.lateHw, r.missingHw)}</div>
            <div class="cmp-line">${t.cmpGroupAvg(groupStats.avgOnTimeRate != null ? `${Math.round(groupStats.avgOnTimeRate)}%` : "—")}</div>
          </div>

          <div class="kpi-box">
            <div class="kpi-label">${t.indKpiAtt}</div>
            <div class="kpi-val">${r.attRate != null ? `${r.attRate}%` : "—"}</div>
            <div class="kpi-sub">${t.indAttBreakdown(r.presentCount, r.lateAttCount, r.absentCount)}</div>
            <div class="cmp-line">${t.cmpGroupAvg(groupStats.avgAttRate != null ? `${Math.round(groupStats.avgAttRate)}%` : "—")}</div>
          </div>

          <div class="kpi-box">
            <div class="kpi-label">${t.indKpiBand}</div>
            <div class="kpi-val">Mock: ${fmtNum(r.avgMockOverall)}</div>
            <div class="kpi-sub">${t.indAvgHwBand(fmtNum(r.avgHwBand))}</div>
            <div class="cmp-line">${t.cmpMock(fmtNum(groupStats.avgMockOverall))}</div>
          </div>
        </div>

        <h3 class="sec-title">${t.trajTitle}</h3>
        ${r.trajectorySvg}

        <h3 class="sec-title">${t.sec1Title}</h3>
        <table>
          <thead>
            <tr>
              <th>${t.thMetric}</th>
              <th class="center">Listening</th>
              <th class="center">Reading</th>
              <th class="center">Writing</th>
              <th class="center">Speaking</th>
              <th class="center">Overall Mock</th>
              <th class="center">${t.thAvgHwBand}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>${t.studentAvgRow(r.student.fullName)}</td>
              <td class="center">${fmtNum(r.avgMockL)}</td>
              <td class="center">${fmtNum(r.avgMockR)}</td>
              <td class="center">${fmtNum(r.avgMockW)}</td>
              <td class="center">${fmtNum(r.avgMockS)}</td>
              <td class="center"><strong>${fmtNum(r.avgMockOverall)}</strong></td>
              <td class="center"><strong>${fmtNum(r.avgHwBand)}</strong></td>
            </tr>
            <tr style="background:#f8fafc;">
              <td>${t.groupAvgRow}</td>
              <td class="center">${fmtNum(groupStats.avgMockL)}</td>
              <td class="center">${fmtNum(groupStats.avgMockR)}</td>
              <td class="center">${fmtNum(groupStats.avgMockW)}</td>
              <td class="center">${fmtNum(groupStats.avgMockS)}</td>
              <td class="center"><strong>${fmtNum(groupStats.avgMockOverall)}</strong></td>
              <td class="center"><strong>${fmtNum(groupStats.avgHwBand)}</strong></td>
            </tr>
          </tbody>
        </table>

        <h3 class="sec-title">${t.sec2Title}</h3>
        ${mockHistoryHtml}

        <div class="two-col" style="margin-top:10px;">
          <div class="section-box">
            <strong>${t.sec3Title}</strong>
            ${errorBarsHtml}
          </div>

          <div class="section-box">
            <strong>${t.sec4Title}</strong>
            ${
              r.missingTitles.length > 0
                ? `<ul style="margin:6px 0 0 18px;padding:0;font-size:11.5px;color:#b91c1c;">
                     ${r.missingTitles.slice(0, 5).map((titleItem) => `<li>${escapeHtml(titleItem)}</li>`).join("")}
                     ${r.missingTitles.length > 5 ? `<li>${t.moreItems(r.missingTitles.length - 5)}</li>` : ""}
                   </ul>`
                : `<div style="margin-top:6px;font-size:11.5px;color:#15803d;font-weight:600;">${t.allSubmitted}</div>`
            }
          </div>
        </div>

        <h3 class="sec-title">${t.sec5Title}</h3>
        <div class="att-strip">${attStripHtml}</div>
      </div>`;
    })
    .join("");

  return `<!DOCTYPE html>
  <html lang="${t.htmlLang}">
  <head>
    <meta charset="utf-8">
    <title>${t.docTitle}</title>
    <style>
      @page { size: A4; margin: 9mm; }
      * { box-sizing: border-box; }
      body { font-family: "Inter", system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #0f172a; margin: 0; padding: 14px; background: #fff; font-size: 11.5px; font-variant-numeric: tabular-nums; }
      .toolbar { display: flex; justify-content: space-between; align-items: center; background: #eff6ff; border: 1px solid #bfdbfe; padding: 10px 16px; border-radius: 10px; margin-bottom: 16px; }
      .toolbar button { background: #2563eb; color: #fff; border: none; padding: 8px 16px; border-radius: 8px; font-weight: 600; cursor: pointer; font-size: 13px; }
      .page { width: 100%; }
      .page-break { page-break-after: always; break-after: page; }
      .header-row { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #2563eb; padding-bottom: 7px; margin-bottom: 10px; }
      h1 { font-size: 16px; font-weight: 700; letter-spacing: -0.015em; margin: 0 0 3px 0; color: #0f172a; }
      .sub { font-size: 11.5px; color: #64748b; }
      .student-banner { font-size: 15px; font-weight: 700; color: #0f172a; margin-top: 2px; }
      .id-badge { display: inline-block; background: #eff6ff; border: 1px solid #bfdbfe; color: #2563eb; font-size: 11px; font-weight: 600; padding: 1.5px 7px; border-radius: 999px; margin-left: 6px; }
      .date-tag { text-align: right; font-size: 10.5px; color: #64748b; }
      .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 10px; }
      .kpi-box { border: 1px solid #e2e8f0; border-radius: 9px; padding: 8px 10px; background: #ffffff; }
      .kpi-label { font-size: 9.5px; color: #64748b; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; }
      .kpi-val { font-size: 16px; font-weight: 700; letter-spacing: -0.02em; color: #0f172a; margin: 2px 0; }
      .kpi-sub { font-size: 10.5px; color: #334155; }
      .cmp-line { font-size: 10px; color: #2563eb; margin-top: 3px; padding-top: 3px; border-top: 1px dashed #e2e8f0; }
      .sec-title { font-size: 11.5px; font-weight: 700; margin: 9px 0 5px 0; color: #0f172a; }
      table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
      th, td { border: 1px solid #e2e8f0; padding: 4px 6px; text-align: left; }
      th { background: #f8fafc; font-size: 9.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.03em; color: #64748b; }
      .center { text-align: center; }
      .muted { color: #64748b; }
      .st-ok { color: #15803d; font-weight: 700; }
      .st-late { color: #b45309; font-weight: 700; }
      .st-abs { color: #be123c; font-weight: 600; }
      .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 9px; }
      .section-box { border: 1px solid #e2e8f0; border-radius: 9px; padding: 8px 10px; background: #fff; }
      .pill { display: inline-block; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 999px; padding: 2px 8px; font-size: 10.5px; }
      .att-strip { display: flex; flex-wrap: wrap; gap: 4px; }
      .att-chip { border: 1px solid #e2e8f0; border-radius: 5px; padding: 2px 6px; font-size: 10px; background: #f8fafc; }
      @media print {
        body { padding: 0; }
        .toolbar { display: none !important; }
      }
    </style>
  </head>
  <body>
    <div class="toolbar">
      <span><strong>${t.toolbarReady}</strong> ${t.toolbarSummary(students.length)}</span>
      <button type="button" onclick="window.print()">${t.printBtn}</button>
    </div>
    ${attendancePageHtml}
    ${groupPageHtml}
    ${individualPagesHtml}
    <script>window.onload = () => { setTimeout(() => window.print(), 350); };</script>
  </body>
  </html>`;
}
