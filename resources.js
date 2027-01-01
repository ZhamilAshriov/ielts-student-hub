// The practice library is one JSON file. The teacher uploads a new version on the Resources page,
// which saves it in Firestore. Until the first upload, the site's own resources.json is used.
import { doc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db } from "./firebase.js";
import { store } from "./store.js";
import { escapeHtml, getTodayStr, notify, withLoading } from "./utils.js";

const CATEGORY_LABELS = { shadowing: "Shadowing", listening: "Active Listening", reading: "Active Reading" };
const MAX_ITEMS = 1000;
const MAX_FILE_BYTES = 800 * 1024; // One Firestore document holds at most 1 MB.
const libraryRef = () => doc(db, "resources", "library");

let source = "site"; // "site" | "uploaded" | "error"
let uploadedAtMs = 0;
let listenersBound = false;

export async function loadResources() {
  let uploadUnreadable = false;
  try {
    const snap = await getDoc(libraryRef());
    if (snap.exists() && Array.isArray(snap.data().items)) {
      store.resources = snap.data().items;
      uploadedAtMs = snap.data().updatedAtMs || 0;
      source = "uploaded";
      return;
    }
  } catch (err) {
    // For example, before the newest security rules are published.
    console.warn("Uploaded resources could not be read:", err.code || err.message);
    uploadUnreadable = true;
  }
  try {
    const res = await fetch("./resources.json");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    store.resources = await res.json();
  } catch (err) {
    console.error("The built-in resources could not be loaded:", err);
    store.resources = [];
    uploadUnreadable = true;
  }
  source = uploadUnreadable ? "error" : "site";
}

export function getYoutubeId(url) {
  const m = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})(?![\w-])/i);
  return m ? m[1] : "";
}

// Checks the whole file first, so a mistake in one item never leaves a half-finished library.
export function parseResourceFile(text, today = getTodayStr()) {
  let list;
  try {
    list = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("This file is not a valid resources file.");
  }
  if (!Array.isArray(list) || list.length === 0) throw new Error("The file has no list of resources in it.");
  if (list.length > MAX_ITEMS) throw new Error(`The file has more than ${MAX_ITEMS} resources.`);

  const ids = new Set();
  return list.map((item, i) => {
    const field = (key) => (typeof item?.[key] === "string" ? item[key].trim() : "");
    const url = field("url");
    const title = field("title");
    const category = field("category").toLowerCase();
    const where = `Item ${i + 1}${title ? ` ("${title}")` : ""}`;
    if (!title) throw new Error(`${where} has no title.`);
    if (!Object.hasOwn(CATEGORY_LABELS, category)) {
      throw new Error(`${where}: the category must be shadowing, listening or reading.`);
    }
    if (!/^https?:\/\/\S+$/i.test(url)) throw new Error(`${where}: the link must start with https:// or http://`);
    const addedAt = field("addedAt") || today;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(addedAt)) throw new Error(`${where}: the date must look like ${today}.`);
    const id = field("id") || `item-${i + 1}`;
    if (ids.has(id)) throw new Error(`${where}: the id "${id}" is used twice.`);
    ids.add(id);
    const youtubeId = field("youtubeId") || getYoutubeId(url);
    if (youtubeId && !/^[\w-]{11}$/.test(youtubeId)) throw new Error(`${where}: the YouTube id is not valid.`);
    return { id, category, addedAt, title, duration: field("duration"), youtubeId, url, instructions: field("instructions") };
  });
}

export async function renderTeacherResourcesPage() {
  if (!listenersBound) {
    document.getElementById("resources-file")?.addEventListener("change", handleUpload);
    document.getElementById("resources-download-btn")?.addEventListener("click", downloadLibrary);
    listenersBound = true;
  }
  await loadResources();
  renderSummary();
}

function renderSummary() {
  const items = store.resources;
  document.getElementById("resources-summary").textContent =
    source === "uploaded"
      ? `${items.length} resources, from the file you uploaded on ${new Date(uploadedAtMs).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}.`
      : `${items.length} resources, from the file that comes with the site. You haven't uploaded one yet.`;
  document.getElementById("resources-load-warning").classList.toggle("hidden", source !== "error");

  document.getElementById("teacher-resources-list").innerHTML = Object.entries(CATEGORY_LABELS)
    .map(([key, label]) => {
      const inCategory = items.filter((r) => r.category === key);
      return `
      <details class="resource-group">
        <summary><strong>${label}</strong> <span class="muted">${inCategory.length}</span></summary>
        <ul>${inCategory
          .map((r) => `<li><a href="${escapeHtml(r.url)}" target="_blank" rel="noopener">${escapeHtml(r.title)}</a></li>`)
          .join("")}</ul>
      </details>`;
    })
    .join("");
}

async function handleUpload(e) {
  const input = e.target;
  const file = input.files[0];
  if (!file) return;
  try {
    if (file.size > MAX_FILE_BYTES) throw new Error("This file is too large. The limit is 800 KB.");
    const items = parseResourceFile(await file.text());
    const nextUrls = new Set(items.map((r) => r.url));
    const oldUrls = new Set(store.resources.map((r) => r.url));
    const added = [...nextUrls].filter((u) => !oldUrls.has(u)).length;
    const removed = [...oldUrls].filter((u) => !nextUrls.has(u)).length;
    const question =
      `Replace the whole library with this file?\n\n` +
      `• ${items.length} resources in the file\n• ${added} new link(s)\n• ${removed} current link(s) will be removed`;
    if (!confirm(question)) return;

    await withLoading(document.getElementById("resources-download-btn"), "Saving...", () =>
      setDoc(libraryRef(), { items, updatedAtMs: Date.now() })
    );
    notify(`${items.length} resources are now live for students!`, "success");
    await renderTeacherResourcesPage();
  } catch (err) {
    console.error("Upload failed:", err);
    if (err.code === "permission-denied") {
      notify("Firebase refused the upload. Publish the newest firestore.rules in the Firebase Console first.", "error");
    } else if (!err.notified) {
      notify(err.message, "error");
    }
  } finally {
    input.value = "";
  }
}

function downloadLibrary() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(store.resources, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "resources.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
