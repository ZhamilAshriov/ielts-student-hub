import {
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  updatePassword
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { auth, LOGIN_DOMAIN } from "./firebase.js";
import { store, clearLoginTimer, resolveUserRole } from "./store.js";
import { getTodayStr, notify, withLoading } from "./utils.js";
import { initSounds } from "./sounds.js";
import { coverWithSnow } from "./snow-transition.js";
import { openModal } from "./work-view.js";
import { stopActiveRecordingCleanup } from "./recorder.js";
import { renderDailySpeakingPage, stopDailySpeakingTimers } from "./daily-speaking.js";
import {
  initTeacherModule,
  ensureTeacherMocksLoaded,
  renderTeacherAttendanceManager,
  renderTeacherDailyTracker
} from "./teacher.js";
import { renderTeacherResourcesPage } from "./resources.js";
import {
  initStudentModule,
  showHomeworkListView,
  renderStudentPunishmentsList,
  renderStatisticsPage
} from "./student.js";

if ("serviceWorker" in navigator) {
  let refreshing = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!refreshing) {
      refreshing = true;
      window.location.reload();
    }
  });

  navigator.serviceWorker
    .register("./sw.js")
    .then((reg) => {
      reg.update().catch(() => {});
    })
    .catch(() => {});
}

const PAGE_META = {
  "student-dashboard": {
    title: "Home",
    subtitle: "Your vocabulary, speaking, homework, and news for today"
  },
  "student-anki": {
    title: "Daily Anki",
    subtitle: "Spaced-repetition flashcards for active vocabulary retention"
  },
  "student-daily-speaking": {
    title: "Daily Speaking",
    subtitle: "Fresh group set every day: 12 Part 1 questions, 1 Cue Card, and 8 Part 3 questions"
  },
  "student-homework": {
    title: "Assignments",
    subtitle: "Upload screenshots, essays, grammar pages, and speaking recordings"
  },
  "student-punishments": {
    title: "Punishments & Extras",
    subtitle: "Remedial practice and extra drills assigned by your teacher"
  },
  "student-stats": {
    title: "Statistics & Progress",
    subtitle: "Band score trajectory, focus areas, leaderboard, and teacher feedback"
  },
  "student-resources": {
    title: "Practice Resources",
    subtitle: "Sorted newest first — Shadowing, Active Listening, and Active Reading"
  },
  "student-attendance": {
    title: "Attendance",
    subtitle: "Scan the classroom QR code to record today's attendance"
  },
  "teacher-roster": {
    title: "Students & Accounts",
    subtitle: "Manage Ambition Group roster, inspect individual stats, and print reports"
  },
  "teacher-daily-tracker": {
    title: "Anki & Speaking Tracker",
    subtitle: "Monitor daily vocabulary reviews and speaking consistency across the group"
  },
  "teacher-hw-tracker": {
    title: "Late & Missing Work",
    subtitle: "Each student's late and missing homework from the last 14 days"
  },
  "teacher-resources": {
    title: "Resources",
    subtitle: "Update the practice library by uploading one file"
  },
  "teacher-grading": {
    title: "Grading Queue",
    subtitle: "Review student work, run AI checks, verify bands, and leave feedback"
  },
  "teacher-mocks": {
    title: "Enter Mock Scores",
    subtitle: "Record official mock exam results for every student"
  },
  "teacher-announcements": {
    title: "Announcements",
    subtitle: "Publish updates, exam reminders, and pinned notices"
  },
  "teacher-homework-builder": {
    title: "Assign Homework",
    subtitle: "Publish skill-specific assignments to individuals or the whole class"
  },
  "teacher-punishments": {
    title: "Assign Punishment",
    subtitle: "Assign remedial or extra practice tasks with custom deadlines"
  },
  "teacher-attendance": {
    title: "Attendance Tracker",
    subtitle: "Display today's lesson QR code and monitor live check-ins"
  }
};

function formatLoginEmail(rawId) {
  const clean = rawId.trim().toLowerCase();
  return clean.includes("@") ? clean : clean + LOGIN_DOMAIN;
}

function getInitials(name = "") {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "AG";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function syncUserAvatar(name) {
  const avatar = document.getElementById("user-avatar");
  if (avatar) avatar.textContent = getInitials(name);
}

function initHeaderDatePill() {
  const pill = document.getElementById("page-date-pill");
  if (!pill) return;
  pill.textContent = new Date().toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric"
  });
}

function closeMobileSidebar() {
  document.getElementById("app-sidebar")?.classList.remove("open");
  document.getElementById("sidebar-backdrop")?.classList.remove("open");
}

function initSidebarDrawer() {
  const toggleBtn = document.getElementById("sidebar-toggle-btn");
  const backdrop = document.getElementById("sidebar-backdrop");

  toggleBtn?.addEventListener("click", () => {
    const sidebar = document.getElementById("app-sidebar");
    const isOpen = sidebar?.classList.toggle("open");
    backdrop?.classList.toggle("open", Boolean(isOpen));
  });

  backdrop?.addEventListener("click", closeMobileSidebar);

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeMobileSidebar();
  });

  const nameEl = document.getElementById("user-display-name");
  if (nameEl) {
    new MutationObserver(() => syncUserAvatar(nameEl.textContent)).observe(nameEl, {
      childList: true,
      characterData: true,
      subtree: true
    });
  }
}

let shownView = null;

function switchView(targetId) {
  const isTeacherSection = targetId.startsWith("teacher-");
  const isStudentSection = targetId.startsWith("student-");

  if (store.role === "teacher" && isStudentSection) {
    targetId = "teacher-roster";
  } else if (store.role !== "teacher" && isTeacherSection) {
    targetId = "student-dashboard";
  }

  let target = document.getElementById(targetId);
  if (!target) {
    targetId = store.role === "teacher" ? "teacher-roster" : "student-dashboard";
    target = document.getElementById(targetId);
  }

  document.querySelectorAll(".view-section").forEach((sec) => sec.classList.add("hidden"));
  if (target) target.classList.remove("hidden");

  if (targetId !== "student-daily-speaking") {
    stopDailySpeakingTimers();
  }

  document.querySelectorAll(".nav-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.target === targetId);
  });

  const meta = PAGE_META[targetId];
  const titleEl = document.getElementById("page-title");
  const subEl = document.getElementById("page-subtitle");
  const isHome = targetId === "student-dashboard";
  const fullName = store.currentStudentProfile?.fullName;
  // The page itself fades in through CSS; its heading is shared, so it is faded here
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (targetId !== shownView && !reduceMotion) {
    titleEl?.parentElement.animate([{ opacity: 0.15 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
  }
  shownView = targetId;
  if (meta && titleEl) titleEl.textContent = isHome && fullName ? `Welcome back, ${fullName}` : meta.title;
  document.getElementById("page-streak-pill")?.classList.toggle("hidden", !isHome);
  document.querySelector(".page-header")?.classList.toggle("is-home", isHome);
  if (meta && subEl) subEl.textContent = meta.subtitle;

  closeMobileSidebar();
}

initSounds();
initSidebarDrawer();
initHeaderDatePill();

// ==========================================
// LOGIN, LOGOUT & PASSWORD MANAGEMENT
// ==========================================
const loginForm = document.getElementById("login-form");
const loginError = document.getElementById("login-error");
// True only after the form is sent, so a page refresh does not replay the snowfall
let signingIn = false;

loginForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginError.textContent = "";
  const rawId = document.getElementById("login-id").value;
  const password = document.getElementById("login-password").value;
  const btn = document.getElementById("login-btn");

  clearLoginTimer();
  store.loginTimeoutId = setTimeout(() => {
    btn.disabled = false;
    btn.textContent = "Sign In";
    loginError.textContent = "Connection timed out. Please check your network.";
  }, 10000);

  signingIn = true;
  try {
    await withLoading(btn, "Signing in...", async () => {
      await signInWithEmailAndPassword(auth, formatLoginEmail(rawId), password);
    });
  } catch {
    signingIn = false;
    loginError.textContent = "Invalid Student ID or password. Please try again.";
  } finally {
    clearLoginTimer();
  }
});

document.getElementById("logout-btn")?.addEventListener("click", () => {
  clearLoginTimer();
  stopActiveRecordingCleanup();
  stopDailySpeakingTimers();
  closeMobileSidebar();
  signOut(auth);
});

document.getElementById("change-password-btn")?.addEventListener("click", () => {
  closeMobileSidebar();
  const { overlay, close } = openModal({
    title: "Change password",
    bodyHtml: `
      <form id="change-password-form">
        <div class="form-group">
          <label for="new-pass-input">New password (min 6 characters)</label>
          <input type="password" id="new-pass-input" minlength="6" required autocomplete="new-password" />
        </div>
        <button type="submit" id="change-pass-btn" class="btn btn-primary btn-full">Update password</button>
        <p id="change-pass-msg" class="error-msg" role="alert"></p>
      </form>`
  });
  overlay.querySelector("#new-pass-input").focus();

  overlay.querySelector("#change-password-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const newPass = overlay.querySelector("#new-pass-input").value;
    const btn = overlay.querySelector("#change-pass-btn");
    const msg = overlay.querySelector("#change-pass-msg");
    msg.textContent = "";

    await withLoading(btn, "Updating...", async () => {
      try {
        const user = auth.currentUser;
        if (!user) throw new Error("No user logged in.");
        await updatePassword(user, newPass);
        notify("Password updated!", "success");
        close();
      } catch (err) {
        msg.textContent =
          err.code === "auth/requires-recent-login"
            ? "Security check: Please log out and log back in, then try changing your password again."
            : err.message;
      }
    });
  });
});

// ==========================================
// NAVIGATION & AUTH STATE ROUTER
// ==========================================
document.querySelectorAll(".nav-tab").forEach((tab) => {
  tab.addEventListener("click", async () => {
    const targetId = tab.dataset.target;
    switchView(targetId);

    if (targetId === "student-homework") showHomeworkListView();
    else if (targetId === "student-punishments") renderStudentPunishmentsList();
    else if (targetId === "student-daily-speaking") renderDailySpeakingPage();
    else if (targetId === "student-stats") await renderStatisticsPage();
    else if (targetId === "teacher-mocks") await ensureTeacherMocksLoaded();
    else if (targetId === "teacher-attendance") await renderTeacherAttendanceManager();
    else if (targetId === "teacher-daily-tracker") renderTeacherDailyTracker();
    else if (targetId === "teacher-resources") await renderTeacherResourcesPage();
  });
});

onAuthStateChanged(auth, async (user) => {
  clearLoginTimer();
  if (!user) {
    document.getElementById("login-view")?.classList.remove("hidden");
    document.getElementById("app-shell")?.classList.add("hidden");
    store.currentStudentId = null;
    store.currentStudentProfile = null;
    store.role = null;
    stopDailySpeakingTimers();
    return;
  }

  const rolePromise = resolveUserRole(user);
  let clearSnow = () => {};
  if (signingIn) {
    signingIn = false;
    clearSnow = await coverWithSnow();
  }

  document.getElementById("login-view")?.classList.add("hidden");
  document.getElementById("app-shell")?.classList.remove("hidden");
  window.scrollTo(0, 0);
  initHeaderDatePill();

  const role = await rolePromise;
  if (!role) {
    await signOut(auth);
    clearSnow();
    loginError.textContent = "This account is not on the class roster. Please contact your teacher.";
    return;
  }
  store.role = role;

  if (role === "teacher") {
    store.currentStudentId = null;
    document.getElementById("role-badge").textContent = "Teacher Admin";
    document.getElementById("user-display-name").textContent = "Zhamil";
    syncUserAvatar("Zhamil");
    document.getElementById("teacher-nav")?.classList.remove("hidden");
    document.getElementById("student-nav")?.classList.add("hidden");
    document.getElementById("change-password-btn")?.classList.add("hidden");

    const mockDateEl = document.getElementById("mock-date-input");
    const hwDueEl = document.getElementById("hw-duedate");
    const punDueEl = document.getElementById("pun-duedate");
    if (mockDateEl) mockDateEl.value = getTodayStr();
    if (hwDueEl) hwDueEl.value = `${getTodayStr()}T23:59`;
    if (punDueEl) punDueEl.value = `${getTodayStr()}T23:59`;

    switchView("teacher-roster");
    clearSnow();
    initTeacherModule();
  } else {
    store.currentStudentId = user.email.split("@")[0].toUpperCase();
    document.getElementById("role-badge").textContent = store.currentStudentId;
    syncUserAvatar(store.currentStudentId);
    document.getElementById("student-nav")?.classList.remove("hidden");
    document.getElementById("change-password-btn")?.classList.remove("hidden");
    document.getElementById("teacher-nav")?.classList.add("hidden");

    switchView("student-dashboard");
    clearSnow();
    await initStudentModule();
  }
});
