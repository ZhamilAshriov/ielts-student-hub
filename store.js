import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db, LOGIN_DOMAIN, TEACHER_EMAIL } from "./firebase.js";

export const store = {
  role: null, // "teacher" | "student"
  currentStudentId: null,
  currentStudentProfile: null,
  ankiProgressMap: {},
  studentSubmissionsMap: {},
  studentMocksList: [],
  groupStats: null,
  cachedAnnouncements: [],
  cachedStudentPunishments: [],
  cachedStudents: [],
  cachedSubmissions: [],
  cachedMocks: [],
  cachedTeacherHw: [],
  cachedTeacherPunishments: [],
  resources: [],
  activeDynamicTask: null,
  activeDynamicCollection: null,
  loginTimeoutId: null
};

export function clearLoginTimer() {
  if (store.loginTimeoutId) {
    clearTimeout(store.loginTimeoutId);
    store.loginTimeoutId = null;
  }
}

// Returns "teacher", "student", or null for an account the teacher did not create.
// Must match isTeacher() / isStudent() in firestore.rules.
export async function resolveUserRole(user) {
  const tokenResult = await user.getIdTokenResult();
  const email = (user.email || "").toLowerCase();
  if (tokenResult.claims?.role === "teacher" || email === TEACHER_EMAIL) return "teacher";
  if (!email.endsWith(LOGIN_DOMAIN)) return null;

  try {
    const profileSnap = await getDoc(doc(db, "users", email.split("@")[0].toUpperCase()));
    return profileSnap.exists() ? "student" : null;
  } catch (err) {
    if (err.code === "permission-denied") return null;
    throw err;
  }
}
