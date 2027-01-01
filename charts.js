import { store } from "./store.js";
import { escapeHtml, loadExternalScript } from "./utils.js";
import { ASSIGNMENTS } from "./assignments-data.js";

const CHART_JS_CDN = "https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js";

export const MISTAKE_LABELS = {
  MCQ: "Reading: Multiple Choice",
  TFNG: "Reading: True / False / Not Given",
  YNNG: "Reading: Yes / No / Not Given",
  MATCHING_HEADINGS: "Reading: Matching Headings",
  MATCHING_INFO: "Reading: Matching Information",
  MATCHING_FEATURES: "Reading: Matching Features",
  MATCHING_SENTENCE_ENDINGS: "Reading: Matching Sentence Endings",
  SENTENCE_COMPLETION: "Reading: Sentence Completion",
  SUMMARY_COMPLETION: "Reading: Summary Completion",
  NOTE_COMPLETION: "Reading: Note Completion",
  TABLE_COMPLETION: "Reading: Table Completion",
  FLOW_CHART_COMPLETION: "Reading: Flow-chart Completion",
  DIAGRAM_LABELLING: "Reading: Diagram Labelling",
  SHORT_ANSWER: "Reading: Short-Answer Questions",
  L_MCQ: "Listening: Multiple Choice",
  MATCHING: "Listening: Matching",
  MAP_DIAGRAM: "Listening: Plan, Map, or Diagram",
  FORM_NOTE_TABLE_SUMMARY: "Listening: Form / Note / Table / Summary",
  L_SENTENCE_COMPLETION: "Listening: Sentence Completion",
  L_SHORT_ANSWER: "Listening: Short-Answer Questions",
  W_ARTICLES: "Writing: Articles & Determiners",
  W_TENSE: "Writing: Verb Tense Consistency",
  W_SVA: "Writing: Subject-Verb Agreement",
  W_PREPOSITIONS: "Writing: Prepositions",
  W_WORD_CHOICE: "Writing: Word Choice & Collocation",
  W_SENTENCE_STRUCTURE: "Writing: Run-ons & Fragments",
  W_TASK_RESPONSE: "Writing: Task Response / Coherence",
  S_FLUENCY_HESITATION: "Speaking: Hesitation & Fillers",
  S_GRAMMAR_TENSE: "Speaking: Grammar & Tense Control",
  S_LEXICAL_RANGE: "Speaking: Limited Vocabulary Range",
  S_PRONUNCIATION: "Speaking: Pronunciation & Stress"
};

const MISTAKE_SKILL_MAP = {
  MCQ: "reading",
  TFNG: "reading",
  YNNG: "reading",
  MATCHING_HEADINGS: "reading",
  MATCHING_INFO: "reading",
  MATCHING_FEATURES: "reading",
  MATCHING_SENTENCE_ENDINGS: "reading",
  SENTENCE_COMPLETION: "reading",
  SUMMARY_COMPLETION: "reading",
  NOTE_COMPLETION: "reading",
  TABLE_COMPLETION: "reading",
  FLOW_CHART_COMPLETION: "reading",
  DIAGRAM_LABELLING: "reading",
  SHORT_ANSWER: "reading",
  L_MCQ: "listening",
  MATCHING: "listening",
  MAP_DIAGRAM: "listening",
  FORM_NOTE_TABLE_SUMMARY: "listening",
  L_SENTENCE_COMPLETION: "listening",
  L_SHORT_ANSWER: "listening",
  W_ARTICLES: "writing",
  W_TENSE: "writing",
  W_SVA: "writing",
  W_PREPOSITIONS: "writing",
  W_WORD_CHOICE: "writing",
  W_SENTENCE_STRUCTURE: "writing",
  W_TASK_RESPONSE: "writing",
  S_FLUENCY_HESITATION: "speaking",
  S_GRAMMAR_TENSE: "speaking",
  S_LEXICAL_RANGE: "speaking",
  S_PRONUNCIATION: "speaking"
};

export function normalizeMistakeKey(type, skill = "") {
  const sk = (skill || "").toLowerCase();
  if (sk === "listening") {
    if (type === "MCQ") return "L_MCQ";
    if (type === "SENTENCE_COMPLETION") return "L_SENTENCE_COMPLETION";
    if (type === "SHORT_ANSWER") return "L_SHORT_ANSWER";
  }
  return type;
}

function getMistakeSkill(type) {
  if (MISTAKE_SKILL_MAP[type]) return MISTAKE_SKILL_MAP[type];
  if (type.startsWith("L_")) return "listening";
  if (type.startsWith("W_")) return "writing";
  if (type.startsWith("S_")) return "speaking";
  return "reading";
}

export const MOCK_SKILLS = ["listening", "reading", "writing", "speaking", "overall"];

export function rawToIeltsBand(raw, total = 40) {
  const scaled = Math.round((raw / total) * 40);
  if (scaled >= 39) return 9.0;
  if (scaled >= 37) return 8.5;
  if (scaled >= 35) return 8.0;
  if (scaled >= 33) return 7.5;
  if (scaled >= 30) return 7.0;
  if (scaled >= 27) return 6.5;
  if (scaled >= 23) return 6.0;
  if (scaled >= 19) return 5.5;
  if (scaled >= 15) return 5.0;
  if (scaled >= 13) return 4.5;
  if (scaled >= 10) return 4.0;
  // IELTS publishes no table this low; these are the commonly used estimates.
  if (scaled >= 8) return 3.5;
  if (scaled >= 6) return 3.0;
  if (scaled >= 4) return 2.5;
  if (scaled >= 3) return 2.0;
  return 1.0;
}

export function calcOverallIelts(l, r, w, s) {
  const avg = (Number(l) + Number(r) + Number(w) + Number(s)) / 4;
  return Math.round(avg * 2) / 2;
}

export async function buildScoreChart(canvasId, submissions, mocks, existingChart) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return existingChart;
  if (typeof Chart === "undefined") {
    await loadExternalScript(CHART_JS_CDN);
  }
  if (existingChart) existingChart.destroy();

  const eventsByKey = new Map();

  const getOrCreateSlot = (key, sortKey, label) => {
    if (!eventsByKey.has(key)) {
      eventsByKey.set(key, {
        sortKey,
        label,
        listening: [],
        reading: [],
        writing: [],
        speaking: [],
        overall: []
      });
    }
    return eventsByKey.get(key);
  };

  mocks.forEach((m, idx) => {
    const dateStr = m.date || `2026-01-0${idx + 1}`;
    const shortMock = (m.mockTitle || "Mock")
      .replace(/\s*20\d{2}\s*/g, " ")
      .replace(/Mock Exam/i, "Mock")
      .trim();
    const slot = getOrCreateSlot(`MOCK_${dateStr}_${idx}`, `${dateStr}_0`, shortMock);
    if (m.listening != null) slot.listening.push(Number(m.listening));
    if (m.reading != null) slot.reading.push(Number(m.reading));
    if (m.writing != null) slot.writing.push(Number(m.writing));
    if (m.speaking != null) slot.speaking.push(Number(m.speaking));
    if (m.overall != null) slot.overall.push(Number(m.overall));
  });

  const sortedSubs = [...submissions].sort((a, b) => {
    const tA = a.submittedAt?.toMillis ? a.submittedAt.toMillis() : 0;
    const tB = b.submittedAt?.toMillis ? b.submittedAt.toMillis() : 0;
    return tA - tB;
  });

  sortedSubs.forEach((sub) => {
    const hw =
      ASSIGNMENTS.find((a) => a.id === sub.assignmentId) ||
      store.cachedTeacherHw.find((a) => a.id === sub.assignmentId) ||
      store.cachedTeacherPunishments.find((p) => p.id === sub.assignmentId);
    if (!sub.bandScore || sub.isDrill || (hw && hw.isDrill)) return;
    if ((sub.skill === "reading" || sub.skill === "listening") && Number(sub.totalQuestions) % 40 !== 0) return;

    const dateObj = sub.submittedAt?.toDate
      ? sub.submittedAt.toDate()
      : hw?.dueDate
        ? new Date(hw.dueDate)
        : new Date("2026-11-15");
    const dateStr = dateObj.toISOString().split("T")[0];
    const shortDate = dateObj.toLocaleDateString("en-US", { month: "short", day: "numeric" });

    const bandsToPlot =
      Array.isArray(sub.setBands) && sub.setBands.length > 0
        ? sub.setBands.map(Number)
        : Array.isArray(sub.setScores) && sub.setScores.length > 0
          ? sub.setScores.map((sc) => rawToIeltsBand(Number(sc), 40))
          : [Number(sub.bandScore)];

    const slot = getOrCreateSlot(`DATE_${dateStr}`, `${dateStr}_1`, shortDate);
    if (slot[sub.skill]) {
      slot[sub.skill].push(...bandsToPlot);
    }
  });

  const events = [];
  Array.from(eventsByKey.values())
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
    .forEach((slot) => {
      const maxPoints = Math.max(
        1,
        slot.listening.length,
        slot.reading.length,
        slot.writing.length,
        slot.speaking.length,
        slot.overall.length
      );
      for (let i = 0; i < maxPoints; i++) {
        events.push({
          label: slot.label,
          listening: slot.listening[i] ?? null,
          reading: slot.reading[i] ?? null,
          writing: slot.writing[i] ?? null,
          speaking: slot.speaking[i] ?? null,
          overall: slot.overall[i] ?? null
        });
      }
    });

  const labels = events.length > 0 ? events.map((e) => e.label) : ["No Scores Yet"];

  return new Chart(canvas, {
    type: "line",
    data: {
      labels,
            datasets: [
        { label: "Overall (Mock)", data: events.map((e) => e.overall), borderColor: "#0f172a", backgroundColor: "#0f172a", borderWidth: 2.5, pointRadius: 3, pointHoverRadius: 5, spanGaps: true, tension: 0.3 },
        { label: "Listening", data: events.map((e) => e.listening), borderColor: "#2563eb", backgroundColor: "#2563eb", borderWidth: 2, pointRadius: 2.5, pointHoverRadius: 4.5, spanGaps: true, tension: 0.3 },
        { label: "Reading", data: events.map((e) => e.reading), borderColor: "#16a34a", backgroundColor: "#16a34a", borderWidth: 2, pointRadius: 2.5, pointHoverRadius: 4.5, spanGaps: true, tension: 0.3 },
        { label: "Writing", data: events.map((e) => e.writing), borderColor: "#d97706", backgroundColor: "#d97706", borderWidth: 2, pointRadius: 2.5, pointHoverRadius: 4.5, spanGaps: true, tension: 0.3 },
        { label: "Speaking", data: events.map((e) => e.speaking), borderColor: "#e11d48", backgroundColor: "#e11d48", borderWidth: 2, pointRadius: 2.5, pointHoverRadius: 4.5, spanGaps: true, tension: 0.3 }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          ticks: { maxRotation: 0, minRotation: 0, autoSkip: true, color: "#64748b", font: { family: "'Onest', system-ui, sans-serif", size: 11 } },
          grid: { display: false },
          border: { color: "#e2e8f0" }
        },
        y: {
          suggestedMin: 4.0,
          max: 9.0,
          ticks: { stepSize: 0.5, color: "#64748b", font: { family: "'Onest', system-ui, sans-serif", size: 11 } },
          grid: { color: "#f1f5f9" },
          border: { display: false }
        }
      },
      plugins: { legend: { position: "bottom", labels: { usePointStyle: true, pointStyleWidth: 8, color: "#334155", font: { family: "'Onest', system-ui, sans-serif", size: 11 } } } }
    }
  });
}

export async function buildGroupCompareChart(canvasId, myMocks, groupBands, existingChart) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return existingChart;
  if (typeof Chart === "undefined") {
    await loadExternalScript(CHART_JS_CDN);
  }
  if (existingChart) existingChart.destroy();

  const myLatest = myMocks.length > 0 ? myMocks[myMocks.length - 1] : null;

  const avgSkill = (key) => Number(groupBands?.avg?.[key]) || 0;
  const maxSkill = (key) => Number(groupBands?.max?.[key]) || 0;
  const skills = MOCK_SKILLS;

  return new Chart(canvas, {
    type: "bar",
    data: {
      labels: ["Listening", "Reading", "Writing", "Speaking", "Overall"],
            datasets: [
        { label: "You (Latest Mock)", data: skills.map((k) => (myLatest ? Number(myLatest[k]) : 0)), backgroundColor: "#2563eb", borderRadius: 8 },
        { label: "Group Average", data: skills.map((k) => avgSkill(k)), backgroundColor: "#94a3b8", borderRadius: 8 },
        { label: "Group Highest", data: skills.map((k) => maxSkill(k)), backgroundColor: "#16a34a", borderRadius: 8 }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          ticks: { color: "#64748b", font: { family: "'Onest', system-ui, sans-serif", size: 11 } },
          grid: { display: false },
          border: { color: "#e2e8f0" }
        },
        y: {
          suggestedMin: 4.0,
          max: 9.0,
          ticks: { stepSize: 0.5, color: "#64748b", font: { family: "'Onest', system-ui, sans-serif", size: 11 } },
          grid: { color: "#f1f5f9" },
          border: { display: false }
        }
      },
      plugins: { legend: { position: "bottom", labels: { usePointStyle: true, pointStyleWidth: 8, color: "#334155", font: { family: "'Onest', system-ui, sans-serif", size: 11 } } } }
    }
  });
}

export function sumMistakeTotals(submissions) {
  const totals = {};
  submissions.forEach((sub) => {
    Object.entries(sub.mistakeCounts || {}).forEach(([rawType, count]) => {
      const type = normalizeMistakeKey(rawType, sub.skill);
      if (count > 0) totals[type] = (totals[type] || 0) + count;
    });
  });
  return totals;
}

export function computeDynamicMistakes(submissions, windowSize = 6) {
  const sorted = [...submissions].sort((a, b) => {
    const tA = a.submittedAt?.toMillis ? a.submittedAt.toMillis() : 0;
    const tB = b.submittedAt?.toMillis ? b.submittedAt.toMillis() : 0;
    return tB - tA; // newest first
  });

  const skillBuckets = { reading: [], listening: [], writing: [], speaking: [] };
  sorted.forEach((sub) => {
    const sk = (sub.skill || "").toLowerCase();
    if (skillBuckets[sk] && sub.mistakeCounts && skillBuckets[sk].length < windowSize) {
      skillBuckets[sk].push(sub);
    }
  });

  const stats = {};
  Object.entries(skillBuckets).forEach(([sk, subs]) => {
    const isObjTest = sk === "reading" || sk === "listening";
    const subUnits = subs.map((sub) =>
      isObjTest
        ? Array.isArray(sub.setScores) && sub.setScores.length > 0
          ? sub.setScores.length
          : Math.max(1, Math.round((Number(sub.totalQuestions) || 40) / 40))
        : 1
    );
    const totalUnits = subUnits.reduce((sum, u) => sum + u, 0);
    const half = Math.ceil(subs.length / 2);
    const recentUnits = subUnits.slice(0, half).reduce((sum, u) => sum + u, 0);
    const olderUnits = subUnits.slice(half).reduce((sum, u) => sum + u, 0);

    subs.forEach((sub, idx) => {
      const isRecentHalf = idx < half;
      Object.entries(sub.mistakeCounts || {}).forEach(([rawType, rawVal]) => {
        const type = normalizeMistakeKey(rawType, sk);
        const count = typeof rawVal === "number" ? rawVal : rawVal?.wrong || 0;
        if (!stats[type]) {
          stats[type] = {
            wrong: 0,
            recentHalf: 0,
            olderHalf: 0,
            unitsCount: totalUnits,
            recentUnits,
            olderUnits,
            isObjTest
          };
        }
        stats[type].wrong += count;
        if (isRecentHalf) stats[type].recentHalf += count;
        else stats[type].olderHalf += count;
      });
    });
  });

  return stats;
}

export function renderMistakeBars(containerId, mistakesObj, emptyText, barColor = "var(--danger)") {
  const container = document.getElementById(containerId);
  if (!container) return;

  // Replace overly harsh static card heading if present
  const cardHeading = container.closest(".card")?.querySelector("h2, h3");
  if (cardHeading && cardHeading.textContent.includes("Permanent Weakness Profile")) {
    cardHeading.textContent = "Focus Areas & Error Breakdown";
  }

  const allEntries = Object.entries(mistakesObj || {})
    .map(([type, val]) => {
      const isObj = typeof val === "object" && val !== null;
      const skill = getMistakeSkill(type);
      const isObjTest = isObj && val.isObjTest != null ? val.isObjTest : skill === "reading" || skill === "listening";
      return {
        type,
        skill,
        isObjTest,
        wrong: typeof val === "number" ? val : val?.wrong || 0,
        recentHalf: isObj ? val.recentHalf ?? null : null,
        olderHalf: isObj ? val.olderHalf ?? null : null,
        unitsCount: isObj ? (val.unitsCount ?? val.testsCount ?? null) : null,
        recentUnits: isObj ? val.recentUnits ?? null : null,
        olderUnits: isObj ? val.olderUnits ?? null : null
      };
    })
    .filter((item) => item.wrong > 0)
    .sort((a, b) => {
      const rateA = a.unitsCount ? a.wrong / a.unitsCount : a.wrong;
      const rateB = b.unitsCount ? b.wrong / b.unitsCount : b.wrong;
      return rateB - rateA;
    });

  if (allEntries.length === 0) {
    container.innerHTML = `<p class="muted">${emptyText}</p>`;
    return;
  }

  let activeSkill = "all";
  const tabs = [
    { key: "all", label: "All" },
    { key: "listening", label: "Listening" },
    { key: "reading", label: "Reading" },
    { key: "writing", label: "Writing" },
    { key: "speaking", label: "Speaking" }
  ];

  const render = () => {
    const filtered = activeSkill === "all" ? allEntries : allEntries.filter((e) => e.skill === activeSkill);
    const totalInSkill = filtered.reduce((sum, e) => sum + e.wrong, 0) || 1;
    const maxRate = Math.max(...filtered.map((e) => (e.unitsCount ? e.wrong / e.unitsCount : e.wrong)), 1);

    const navHtml = `
      <div class="underline-tabs" role="tablist">
        ${tabs
          .map((t) => {
            const count = t.key === "all" ? allEntries.length : allEntries.filter((e) => e.skill === t.key).length;
            const isActive = activeSkill === t.key;
            return `<button type="button" class="underline-tab ${isActive ? "active" : ""}" data-mistake-skill="${t.key}">
              ${t.label} <span class="tab-count">${count}</span>
            </button>`;
          })
          .join("")}
      </div>
    `;


    const barsHtml =
      filtered.length === 0
        ? `<p class="muted center" style="padding:16px 0;">No ${activeSkill} mistakes logged yet.</p>`
        : filtered
            .map((item) => {
              const rate = item.unitsCount ? item.wrong / item.unitsCount : item.wrong;
              const pctOfMax = Math.min(100, Math.max(8, Math.round((rate / maxRate) * 100)));
              const sharePct = Math.round((item.wrong / totalInSkill) * 100);
              const unitSuffix = item.isObjTest ? "/ test" : "/ task";

              let trendBadge = "";
              if (item.recentHalf !== null && item.olderHalf !== null && item.recentUnits > 0 && item.olderUnits > 0) {
                const recentAvg = item.recentHalf / item.recentUnits;
                const olderAvg = item.olderHalf / item.olderUnits;
                if (recentAvg < olderAvg * 0.9) {
                  trendBadge = `<span class="badge badge-green" style="font-size:10px;padding:1px 6px;margin-left:6px;">↓ Improving</span>`;
                } else if (recentAvg > olderAvg * 1.1) {
                  trendBadge = `<span class="badge badge-red" style="font-size:10px;padding:1px 6px;margin-left:6px;">↑ Rising</span>`;
                }
              }

              const metricLabel = item.unitsCount
                ? activeSkill === "all"
                  ? `${rate.toFixed(1)} ${unitSuffix} (${item.wrong} total)`
                  : `${sharePct}% • ${rate.toFixed(1)} ${unitSuffix}`
                : `${item.wrong} total`;

              return `
                <div class="type-bar-row">
                  <div class="type-bar-head">
                    <span>${escapeHtml(MISTAKE_LABELS[item.type] || item.type)}${trendBadge}</span>
                    <span style="color:${barColor};">${metricLabel}</span>
                  </div>
                  <div class="progress-track"><div class="progress-fill" style="width:${pctOfMax}%;background:${barColor};"></div></div>
                </div>
              `;
            })
            .join("");

    container.innerHTML = navHtml + barsHtml;
  };

  container.onclick = (e) => {
    const btn = e.target.closest("[data-mistake-skill]");
    if (!btn) return;
    activeSkill = btn.dataset.mistakeSkill;
    render();
  };

  render();
}
