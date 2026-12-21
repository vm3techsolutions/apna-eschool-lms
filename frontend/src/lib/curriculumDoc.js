// Helpers for the course draft document used by the Admin builder and the shared course player.
export const tmpId = (p = "tmp") => `${p}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;

// Stable JSON for "unsaved changes" detection (key order independent).
export function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}

export const emptyResource = (type = "VIDEO") => ({ id: tmpId("res"), type, title: "", source: "UPLOAD", url: null, assetId: null, embedUrl: "", durationSec: null, downloadable: false, quiz: null });
export const emptyTopic = (title = "") => ({ id: tmpId("top"), title, isFreePreview: false, resources: [], subtopics: [] });
export const emptyChapter = (title = "") => ({ id: tmpId("ch"), title, objectives: "", topics: [] });
export const emptySubject = (name = "") => ({ id: tmpId("sub"), name, chapters: [] });

export function move(arr, i, dir) {
  const j = i + dir;
  if (j < 0 || j >= arr.length) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
}

// Curriculum order: Subject -> Chapter -> Topic (resources, then subtopics depth-first) -> Resource.
export function flattenLessons(course) {
  const out = [];
  const subjects = course.subjects?.length ? course.subjects : [{ id: "all", name: course.subject, chapters: course.chapters || [] }];
  subjects.forEach((s) => s.chapters.forEach((ch) => {
    const walk = (t, path) => {
      t.resources.forEach((r) => out.push({ ...r, locked: t.locked, topicId: t.id, topic: t.title, chapterId: ch.id, chapter: ch.title, subjectId: s.id, subject: s.name, path }));
      (t.subtopics || []).forEach((st) => walk(st, `${path} · ${st.title}`));
    };
    ch.topics.forEach((t) => walk(t, t.title));
  }));
  return out;
}

export const STATUS_LABEL = { NOT_STARTED: "Not started", IN_PROGRESS: "In progress", COMPLETED: "Completed" };
export const fmtTime = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const x = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
