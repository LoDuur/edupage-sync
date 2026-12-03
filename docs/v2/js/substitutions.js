const REST_START = / - (?=Aizvietošana:|Skolot[āa]js:|Added\b|\(|\+)/;
const GROUP_PREFIX = /^(\d+\.\s*grupa):\s*/i;

const after = (text, pattern) => (text.match(pattern)?.[1] || "").trim();
const compact = text => String(text || "").replace(/\s+/g, "").toLowerCase();
const periodsOf = event => (String(event.periods).match(/\d+/g) || []).map(Number);
const padClock = clock => clock.trim().padStart(5, "0");
const groupNumber = text => String(text).match(/(\d+)\.\s*grupa|group\s*(\d+)/i)?.slice(1).find(Boolean) || "";
const isNamed = (event, name) => { const a = compact(event.summary), b = compact(name); return !!b && (a.startsWith(b) || b.startsWith(a)); };
const sameLesson = (a, b) => a.summary === b.summary && a.location === b.location && a.teachers.join() === b.teachers.join();

export function parseSubstitution(sub) {
  const numbers = (String(sub.period || "").match(/\d+/g) || []).map(Number);
  const text = String(sub.text || "").trim();
  const split = text.search(REST_START);
  const head = split === -1 ? text : text.slice(0, split);
  const rest = split === -1 ? "" : text.slice(split + 3);
  const subject = head.replace(GROUP_PREFIX, "").trim();
  return {
    date: sub.date,
    from: numbers[0] || 0,
    to: numbers[numbers.length - 1] || 0,
    group: after(head, GROUP_PREFIX),
    subject: subject.split("➔").pop().trim(),
    previousSubject: subject.includes("➔") ? after(subject, /^\((.*)\)\s*➔/) : subject,
    isSubjectChange: subject.includes("➔"),
    teacher: after(rest, /Aizvietošana:\s*(?:\([^)]*\)\s*➔\s*)?([^,]+)/) || after(rest, /Skolot[āa]js:\s*([^,]+)/) || after(rest, /^\+([^,]+)/),
    room: after(rest, /Mainīt kabinetu:\s*(?:\([^)]*\)\s*➔\s*)?([^,]+)/) || after(rest, /Kabinets:\s*([^,]+)/) || after(rest, /,\s*\+([^,]+)/),
    isCancelled: /nenotiek|atcelt/i.test(rest),
    isAdded: sub.kind === "add" || /^Added\b/.test(rest),
    text,
  };
}

function lessonsHit(events, sub) {
  const hits = events.filter(e => {
    if (e.date !== sub.date || e.subKind === "add") return false;
    const numbers = periodsOf(e);
    return numbers.length && numbers[0] <= sub.to && numbers[numbers.length - 1] >= sub.from;
  });
  const named = hits.filter(e => isNamed(e, sub.previousSubject));
  const candidates = named.length ? named : hits;
  if (!sub.group || candidates.length < 2) return candidates;
  const sameGroup = candidates.filter(e => groupNumber([e.summary, ...(e.groups || [])].join(" ")) === groupNumber(sub.group));
  return sameGroup.length ? sameGroup : candidates;
}

function addedLesson(events, sub, bells) {
  const sameDay = events.find(e => e.date === sub.date);
  const dayType = sameDay?.dayType || "midweek";
  const table = bells[dayType] || bells.midweek || [];
  if (!table[sub.from - 1] || !table[sub.to - 1]) return null;
  const offset = (sameDay || events[0])?.start.slice(19) || "";
  const start = padClock(table[sub.from - 1].split("-")[0]);
  const end = padClock(table[sub.to - 1].split("-")[1]);
  return {
    date: sub.date, dayType, groups: [], slots: null,
    periods: sub.from === sub.to ? `${sub.from}.` : `${sub.from}.–${sub.to}.`,
    summary: sub.subject || "Aizvietošana", location: sub.room, teachers: sub.teacher ? [sub.teacher] : [],
    start: `${sub.date}T${start}:00${offset}`, end: `${sub.date}T${end}:00${offset}`,
    subKind: sub.isCancelled ? "cancel" : "add", subNote: sub.text,
  };
}

export function applySubstitutions(events, subs, bells = {}) {
  const out = events.map(e => ({ ...e }));
  for (const sub of subs.map(parseSubstitution).filter(s => s.date && s.from)) {
    const hits = sub.isAdded ? [] : lessonsHit(out, sub);
    if (!hits.length) {
      const lesson = addedLesson(out, sub, bells);
      if (lesson) out.push(lesson);
      continue;
    }
    for (const event of hits) {
      const original = event.original || { summary: event.summary, location: event.location, teachers: event.teachers || [] };
      if (sub.isCancelled) { Object.assign(event, { original, subKind: "cancel", subNote: sub.text }); continue; }
      const changed = {
        summary: sub.isSubjectChange && sub.subject ? sub.subject : event.summary,
        location: sub.room || event.location,
        teachers: sub.teacher ? [sub.teacher] : event.teachers || [],
      };
      if (sameLesson(changed, original)) continue;
      Object.assign(event, changed, { original, subKind: "change", subNote: sub.text });
    }
  }
  return out;
}
