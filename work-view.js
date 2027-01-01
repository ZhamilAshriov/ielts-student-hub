// Shared pieces for showing a task, a piece of submitted work, and a pop-up window.
// Used by both the teacher and the student pages.
import { escapeHtml } from "./utils.js";
import { safeHttpsUrl } from "./sanitize.js";

export function toCloudinaryThumb(url, width = 450) {
  if (!url || !url.includes("/image/upload/")) return url;
  return url.replace("/image/upload/", `/image/upload/w_${width},q_auto,f_auto/`);
}

export function toCloudinaryMp3(url) {
  if (!url || !url.includes("/video/upload/")) return url;
  return url.replace(/\.(webm|ogg|m4a|wav|mp4|aac)(\?.*)?$/i, ".mp3$2");
}

export function imagesHtml(urls, alt) {
  return (Array.isArray(urls) ? urls : [])
    .map(safeHttpsUrl)
    .filter(Boolean)
    .map(
      (url) =>
        `<a href="${escapeHtml(url)}" target="_blank" rel="noopener"><img src="${escapeHtml(toCloudinaryThumb(url))}" loading="lazy" alt="${escapeHtml(alt)}" style="max-width:100%;max-height:220px;border:1px solid var(--border);border-radius:8px;margin:0 8px 8px 0;display:inline-block;" /></a>`
    )
    .join("");
}

export function audioPlayersHtml(urls) {
  return (Array.isArray(urls) ? urls : [])
    .map(safeHttpsUrl)
    .filter(Boolean)
    .map(
      (url, i) => `
      <div style="margin-top:8px;">
        <div style="font-size:12px;font-weight:600;margin-bottom:4px;">Recording #${i + 1}</div>
        <audio controls preload="metadata" src="${escapeHtml(toCloudinaryMp3(url))}" style="width:100%;height:36px;"></audio>
      </div>`
    )
    .join("");
}

// What the teacher asked for: the essay question, speaking topics or instructions.
export function getTaskQuestion(task) {
  if (!task) return "";
  const d = task.details || {};
  if (task.skill === "writing") return d.promptText || task.promptText || "";
  if (task.skill === "speaking") return [d.questions, d.notes].filter(Boolean).join("\n\n") || task.instructions || "";
  return d.instructions || task.instructions || "";
}

export function taskQuestionHtml(task) {
  if (!task) return "";
  const title = task.title || task.reason || "";
  const question = getTaskQuestion(task);
  const images = imagesHtml(task.imageUrls, "Task picture");
  return `
    <div class="task-question">
      <div class="field-label">Task</div>
      <strong>${escapeHtml(title)}</strong>
      ${question && question !== title ? `<div style="white-space:pre-line;margin-top:6px;">${escapeHtml(question)}</div>` : ""}
      ${images ? `<div style="margin-top:10px;">${images}</div>` : ""}
    </div>`;
}

// The student's own work, for a submission or for an earlier version the teacher returned.
export function submittedWorkHtml(work) {
  const audio = audioPlayersHtml(work.audioUrls?.length ? work.audioUrls : [work.audioUrl]);
  const shots = imagesHtml(work.screenshotUrls?.length ? work.screenshotUrls : [work.screenshotUrl], "Attached work");
  const charts = imagesHtml(work.chartImageUrls?.length ? work.chartImageUrls : [work.chartImageUrl], "Task 1 chart");
  const parts = [
    work.rawScore != null ? `<p><strong>Score:</strong> ${Number(work.rawScore) || 0} / ${Number(work.totalQuestions) || 40}</p>` : "",
    charts,
    work.essayText ? `<div class="passage-box">${escapeHtml(work.essayText)}</div>` : "",
    work.notes ? `<div class="passage-box">${escapeHtml(work.notes)}</div>` : "",
    audio,
    shots ? `<div style="margin-top:8px;">${shots}</div>` : ""
  ].filter(Boolean);
  return parts.length ? parts.join("") : `<p class="muted">Nothing was attached.</p>`;
}

// Opens a pop-up window and returns { overlay, close }.
export function openModal({ title, bodyHtml, footerHtml = "" }) {
  document.getElementById("app-modal-overlay")?.remove();
  const opener = document.activeElement;
  const overlay = document.createElement("div");
  overlay.id = "app-modal-overlay";
  overlay.className = "app-modal-overlay";
  overlay.innerHTML = `
    <div class="app-modal" role="dialog" aria-modal="true" aria-labelledby="app-modal-title">
      <div class="app-modal-head">
        <h3 id="app-modal-title" style="margin:0;font-size:16px;">${escapeHtml(title)}</h3>
        <button type="button" class="icon-btn" data-modal-close aria-label="Close">✕</button>
      </div>
      <div class="app-modal-body">${bodyHtml}</div>
      ${footerHtml ? `<div class="app-modal-foot">${footerHtml}</div>` : ""}
    </div>`;

  const onKey = (e) => {
    if (e.key === "Escape") close();
  };
  function close() {
    document.removeEventListener("keydown", onKey);
    overlay.remove();
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  }
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay || e.target.closest("[data-modal-close]")) close();
  });
  document.addEventListener("keydown", onKey);
  document.body.appendChild(overlay);
  overlay.querySelector("[data-modal-close]").focus({ preventScroll: true });
  return { overlay, close };
}
