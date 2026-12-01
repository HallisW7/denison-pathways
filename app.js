let data;
let scheduleData = null;
const schedulesByTerm = new Map();
let scheduleLimit = 30;
let visibleLimit = 30;
let recommendedDraft = [];
let recommendationCleared = false;
let labScheduleCandidates = new Set();
let labSchedulesLoading = null;
const STORAGE_KEY = 'denisonPathwaysPlanV1';
let plan = { majors: [], minors: [], courses: [], otherCredits: 0, gpa: '', startYear: 2026 };
const SEMESTERS = [
  { id: 'y1-fall', year: 'First Year', season: 'Fall' },
  { id: 'y1-spring', year: 'First Year', season: 'Spring' },
  { id: 'y2-fall', year: 'Second Year', season: 'Fall' },
  { id: 'y2-spring', year: 'Second Year', season: 'Spring' },
  { id: 'y3-fall', year: 'Third Year', season: 'Fall' },
  { id: 'y3-spring', year: 'Third Year', season: 'Spring' },
  { id: 'y4-fall', year: 'Fourth Year', season: 'Fall' },
  { id: 'y4-spring', year: 'Fourth Year', season: 'Spring' }
];
const STUDY_ABROAD_GUIDANCE = {
  university: { label: 'University or direct enrollment', targets: ['Major/minor electives with preapproval', 'General education', 'Open graduation credit'] },
  language: { label: 'Language & cultural immersion', targets: ['Foreign Language', 'Humanities', 'Writing Intensive', 'Regional studies or electives'] },
  internship: { label: 'Internship or professional experience', targets: ['Experiential learning', 'Oral Communication', 'Interdivisional or open electives'] },
  research: { label: 'Field research or experiential study', targets: ['Science or Quantitative Reasoning', 'Methods courses', 'Major elective with preapproval'] },
  stem: { label: 'STEM, computing & data', targets: ['Sciences', 'Quantitative Reasoning', 'Computing, math, or data elective with preapproval'] },
  arts: { label: 'Arts & humanities', targets: ['Fine Arts', 'Humanities', 'Writing Intensive', 'Open electives'] }
};
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];

function escapeHtml(value = '') {
  return String(value).replace(/[&<>'"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[character]));
}

function loadPlan() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Array.isArray(saved.courses)) plan = normalizePlanShape({
      ...saved,
      courses: saved.courses.map(item => ({ ...item, term: normalizeTerm(item.term), status: ['completed', 'current', 'planned'].includes(item.status) ? item.status : 'planned' })),
      otherCredits: Math.max(0, Number(saved.otherCredits) || 0),
      gpa: saved.gpa === '' || saved.gpa == null ? '' : Number(saved.gpa)
    });
  } catch (_) { /* Ignore damaged browser-local state. */ }
}

function normalizePlanShape(value = {}) {
  return {
    majors: [...new Set(Array.isArray(value.majors) ? value.majors.filter(Boolean) : value.major ? [value.major] : [])],
    minors: [...new Set(Array.isArray(value.minors) ? value.minors.filter(Boolean) : value.minor ? [value.minor] : [])],
    courses: Array.isArray(value.courses) ? value.courses : [],
    startYear: Number.isInteger(Number(value.startYear)) && Number(value.startYear) >= 2000 && Number(value.startYear) <= 2100 ? Number(value.startYear) : 2026,
    termDates: value.termDates && typeof value.termDates === 'object' ? value.termDates : {},
    removalNotices: Array.isArray(value.removalNotices) ? value.removalNotices : [],
    otherCredits: Math.max(0, Number(value.otherCredits) || 0),
    gpa: value.gpa === '' || value.gpa == null ? '' : Number(value.gpa)
  };
}

function savePlan() { recommendedDraft = []; localStorage.setItem(STORAGE_KEY, JSON.stringify(plan)); }

function normalizeTerm(term) {
  return SEMESTERS.some(semester => semester.id === term) ? term : SEMESTERS[0].id;
}

function semesterOptions(selected) {
  return SEMESTERS.map(semester => `<option value="${semester.id}" ${semester.id === selected ? 'selected' : ''}>${semester.year} · ${semester.season} (${semesterLabel(semester.id)})</option>`).join('');
}

function semesterCode(term) { const i = SEMESTERS.findIndex(s => s.id === term); if (i < 0) return ''; const saved = plan.termDates?.[term]; return /^20\d{2}(20|40)$/.test(saved || '') ? saved : `${plan.startYear + Math.floor((i + 1) / 2)}${i % 2 ? '20' : '40'}`; }
function semesterLabel(term) { const code = semesterCode(term); return code ? `${code.endsWith('20') ? 'Spring' : 'Fall'} ${code.slice(0, 4)}` : term; }
function academicYearForTerms(fallCode, springCode) {
  if (!/^20\d{2}40$/.test(fallCode) || !/^20\d{2}20$/.test(springCode)) return null;
  const fallYear = Number(fallCode.slice(0, 4));
  return Number(springCode.slice(0, 4)) === fallYear + 1 ? fallYear : null;
}
function calendarTermOptions(selected) { let options = /^20\d{2}(20|40)$/.test(selected || '') && selected < '202020' ? `<option value="${selected}" selected hidden>${selected.endsWith('20') ? 'Spring' : 'Fall'} ${selected.slice(0, 4)} (previously saved)</option>` : ''; for (let year = 2020; year <= 2040; year++) for (const [suffix, season] of [['20', 'Spring'], ['40', 'Fall']]) { const code = `${year}${suffix}`; options += `<option value="${code}" ${code === selected ? 'selected' : ''}>${season} ${year}</option>`; } return options; }

async function init() {
  const response = await fetch('data/denison-2026-2027.json?v=20261130-cinema');
  data = await response.json();
  for (const course of data.courses) {
    if (/\blab science course that fulfills the y ge\b/i.test(course.description) && !/\bnon[- ]lab science\b/i.test(course.description)) {
      if (!course.ge.some(tag => tag.id === 'SCI' && tag.confidence === 'explicit')) course.ge.push({ id: 'SCI', label: 'Science', evidence: 'Explicit catalog description', confidence: 'explicit' });
      if (!course.ge.some(tag => tag.id === 'LAB')) course.ge.push({ id: 'LAB', label: 'Science laboratory', evidence: 'Explicit catalog description', confidence: 'explicit' });
    }
  }
  loadPlan();
  $('#courseCount').textContent = data.stats.courses.toLocaleString();
  $('#majorCount').textContent = data.stats.majors;
  $('#minorCount').textContent = data.stats.minors;
  $('#programCount').textContent = data.stats.programs;
  $('#searchHint').textContent = `${data.stats.courses.toLocaleString()} courses and ${data.stats.programs} areas of study indexed.`;
  $('#retrievedDate').textContent = `Catalog retrieved ${new Date(data.meta.retrievedAt).toLocaleDateString()}.`;
  fillFilters();
  bindEvents();
  switchView('planner');
  renderCourses();
  renderGe();
  renderElectives();
  renderProgram(data.programs.find(program => program.kinds.includes('major'))?.slug || data.programs[0].slug);
  renderPlanner();
  renderMajorComparison();
  loadSchedule();
  loadTermSchedules();
  loadScheduleIndex();
}

async function loadScheduleIndex() {
  try {
    const response = await fetch('data/schedule-index.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error('Schedule index unavailable');
    const terms = await response.json();
    if (!Array.isArray(terms) || !terms.every(item => /^20\d{2}(20|40)$/.test(item.code))) throw new Error('Invalid schedule index');
    $('#courseSemester').innerHTML = '<option value="">All catalog courses</option>' + terms.map(item => `<option value="${escapeHtml(item.code)}">${escapeHtml(item.label)}</option>`).join('');
    $('#courseSemesterStatus').textContent = 'Semester results include catalog and schedule-only courses. Check Banner for section-specific attributes.';
    if ($('#geFilter').value === 'LAB' && !$('#courseSemester').value) loadLabScheduleCandidates();
  } catch (_) { $('#courseSemesterStatus').textContent = 'Semester list unavailable. Please try again later.'; }
}

function courseMatchesSchedule(course, code, schedule) {
  return !code || Boolean(schedule && schedule.termCode === code && schedule.sections.some(section => section.code === course.code));
}

async function loadTermSchedules() {
  await Promise.all(SEMESTERS.map(async semester => {
    const code = semesterCode(semester.id);
    await loadScheduleForCode(code);
  }));
  reconcileTentativeCourses();
  renderPlanner();
}

function reconcileTentativeCourses() {
  const removed = [];
  let changed = false;
  plan.courses = plan.courses.filter(item => {
    if (item.status !== 'planned' || !item.tentativeTermCode || item.tentativeTermCode !== semesterCode(item.term)) return true;
    const schedule = schedulesByTerm.get(item.tentativeTermCode);
    if (!schedule) return true;
    if (schedule.sections.some(section => section.code === item.code)) { delete item.tentativeTermCode; changed = true; return true; }
    removed.push({ code: item.code, semester: semesterLabel(item.term) });
    return false;
  });
  if (removed.length) plan.removalNotices = [...(plan.removalNotices || []), ...removed];
  if (removed.length || changed) savePlan();
}

// Banner can contain special-topic or newer courses absent from the catalog.
// Preserve unknown details instead of inventing credits or requirements.
function addScheduleOnlyCourses(schedule) {
  const known = new Set(data.courses.map(course => course.code));
  for (const section of schedule.sections) {
    if (known.has(section.code)) continue;
    const match = /^([A-Z]{2,6})\s+(\d{3}[A-Z]?)$/.exec(section.code);
    if (!match) continue;
    const [, subject, number] = match;
    const subjectName = data.courses.find(course => course.subject === subject)?.subjectName || subject;
    data.courses.push({ code: section.code, subject, number, title: section.title, credits: 'Credits not available', subjectName, description: 'Listed in the semester schedule. Course description, credits, prerequisites and program requirements have not been verified; check Banner.', details: '', prerequisites: '', corequisites: '', crosslistings: [], ge: [], programReferences: [], sourceUrl: 'https://banner.denison.edu/StudentRegistrationSsb/ssb/classSearch/classSearch', scheduleOnly: true });
    known.add(section.code);
  }
}

async function loadScheduleForCode(code) {
  if (schedulesByTerm.has(code)) return schedulesByTerm.get(code);
  try {
    const response = await fetch(`data/schedule-${code}.json`, { cache: 'no-cache' });
    if (!response.ok) return null;
    const result = await response.json();
    if (result.termCode === code && Array.isArray(result.sections) && result.sections.length === result.total && result.total >= 100) { schedulesByTerm.set(code, result); addScheduleOnlyCourses(result); return result; }
  } catch (_) { /* Term is not available yet. */ }
  return null;
}

function courseAvailability(code, term, schedule = schedulesByTerm.get(semesterCode(term))) {
  if (!schedule || schedule.termCode !== semesterCode(term)) return 'unavailable';
  return schedule.sections.some(section => section.code === code) ? 'offered' : 'not-offered';
}

function canPlaceCourse(code, term) {
  const availability = courseAvailability(code, term);
  if (availability === 'unavailable' && isTentativeCourse(code, term)) return true;
  if (availability === 'unavailable' || availability === 'not-offered') {
    const message = availability === 'unavailable' ? `The ${semesterLabel(term)} schedule is not available yet, so this course cannot be verified. Check Banner or choose a semester with a published schedule.` : `${code} is not listed for ${semesterLabel(term)}. Choose another semester or check Banner.`;
    $('#plannerEntryMessage').textContent = message;
    window.alert(message);
    return false;
  }
  return true;
}

function isTentativeCourse(code, term) {
  return Boolean(scheduleData && semesterCode(term) > scheduleData.termCode && scheduleData.sections.some(section => section.code === code));
}

async function loadSchedule() {
  try {
    const response = await fetch('data/schedule.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error('Schedule unavailable');
    scheduleData = await response.json();
    if (Array.isArray(scheduleData.sections) && scheduleData.sections.length === scheduleData.total && scheduleData.total >= 100) addScheduleOnlyCourses(scheduleData);
    $('#scheduleTitle').textContent = scheduleData.term;
    $('#scheduleUpdated').textContent = `Updated ${new Date(scheduleData.retrievedAt).toLocaleDateString()}`;
    renderSchedule();
    renderPlanner();
  } catch (_) {
    $('#scheduleCount').textContent = 'Schedule data is unavailable. Please use Denison’s class search.';
    $('#scheduleMore').hidden = true;
  }
}

function renderSchedule() {
  if (!scheduleData) return;
  const query = $('#scheduleSearch').value.trim().toLowerCase();
  const results = scheduleData.sections.filter(section => `${section.code} ${section.title} ${section.instructors.join(' ')} ${section.attributes.join(' ')}`.toLowerCase().includes(query));
  $('#scheduleCount').textContent = `${results.length.toLocaleString()} sections found`;
  const formatTime = value => value && /^\d{4}$/.test(value) ? `${Number(value.slice(0, 2)) % 12 || 12}:${value.slice(2)} ${Number(value.slice(0, 2)) < 12 ? 'a.m.' : 'p.m.'}` : 'Time to be announced';
  $('#scheduleResults').innerHTML = results.slice(0, scheduleLimit).map(section => `<article class="schedule-card"><div><strong>${escapeHtml(section.code)} · ${escapeHtml(section.section)} · CRN ${escapeHtml(section.crn)}</strong><h3>${escapeHtml(section.title)}</h3><p>${escapeHtml(section.instructors.join(', ') || 'Instructor to be announced')}</p>${section.meetings.map(meeting => `<p>${escapeHtml(meeting.days.map(day => day.slice(0, 3)).join(', ') || 'Days to be announced')} · ${escapeHtml(formatTime(meeting.start))}${meeting.end ? `–${escapeHtml(formatTime(meeting.end))}` : ''}${meeting.building ? ` · ${escapeHtml(meeting.building)} ${escapeHtml(meeting.room || '')}` : ''}</p>`).join('')}<div class="tag-row">${section.attributes.map(attribute => `<span class="tag">${escapeHtml(attribute)}</span>`).join('')}</div></div>${data.courses.some(course => course.code === section.code) ? `<button class="schedule-add secondary-button" data-code="${escapeHtml(section.code)}">Add to plan</button>` : ''}</article>`).join('') || '<p>No sections match your search.</p>';
  $('#scheduleMore').hidden = results.length <= scheduleLimit;
  $$('.schedule-add').forEach(button => button.addEventListener('click', () => { addCourseFromInput(button.dataset.code); button.textContent = plan.courses.some(item => item.code === button.dataset.code) ? 'In your plan' : 'Unable to add'; }));
}

function programOptions(kind) {
  return data.programs.filter(program => program.kinds.includes(kind)).map(program => `<option value="${program.slug}">${escapeHtml(program.name)}</option>`).join('');
}

function majorOptions() {
  return data.programs.filter(program => program.kinds.includes('major')).flatMap(program => {
    const tracks = program.majorTracks?.length ? program.majorTracks : [{ id: `${program.slug}::major`, label: 'Major', courses: program.referencedCourses }];
    return tracks.map(track => `<option value="${track.id}">${escapeHtml(track.label === 'Major' ? program.name : `${program.name} — ${track.label}`)}</option>`);
  }).join('');
}

function fillFilters() {
  const ge = [...data.generalEducation.summary, ...data.generalEducation.overlays, { id: 'LAB', label: 'Science laboratory' }];
  $('#geFilter').innerHTML += ge.map(requirement => `<option value="${requirement.id}">${requirement.label}</option>`).join('');
  const allPrograms = data.programs.filter(program => program.kinds.length).map(program => `<option value="${program.slug}">${escapeHtml(program.name)}</option>`).join('');
  $('#programFilter').innerHTML += allPrograms;
  $('#programSelect').innerHTML = allPrograms;
  $('#plannerMajor').innerHTML = '<option value="">Choose a major and degree</option>' + majorOptions();
  $('#compareMajorA').innerHTML = majorOptions();
  $('#compareMajorB').innerHTML = majorOptions();
  const comparisonOptions = $$('#compareMajorB option');
  if (comparisonOptions[1]) $('#compareMajorB').value = comparisonOptions[1].value;
  $('#plannerMinorOptions').innerHTML = data.programs.filter(program => program.kinds.includes('minor')).map(program => `<option value="${escapeHtml(program.name)}"></option>`).join('');
  $('#plannerCourseTerm').innerHTML = semesterOptions(SEMESTERS[0].id);
  $('#electiveTerm').innerHTML = semesterOptions(SEMESTERS[0].id);
  const subjects = [...new Map(data.courses.map(course => [course.subject, course.subjectName])).entries()].sort((a, b) => a[0].localeCompare(b[0]));
  $('#electiveSubject').innerHTML += subjects.map(([code, name]) => `<option value="${code}">${code} · ${escapeHtml(name)}</option>`).join('');
  plan.majors = plan.majors.map(value => value.includes('::') ? value : data.programs.find(program => program.slug === value)?.majorTracks?.[0]?.id).filter(Boolean);
  plan.minors = plan.minors.filter(slug => data.programs.some(program => program.slug === slug && program.kinds.includes('minor')));
  savePlan();
}

function availableCoursesForTerm(term, courses = data.courses, schedule = schedulesByTerm.get(semesterCode(term))) {
  if (!schedule || schedule.termCode !== semesterCode(term)) {
    if (!scheduleData || semesterCode(term) <= scheduleData.termCode) return [];
    const current = new Set(scheduleData.sections.map(section => section.code));
    return courses.filter(course => current.has(course.code));
  }
  const offered = new Set(schedule.sections.map(section => section.code));
  return courses.filter(course => offered.has(course.code));
}

function selectedCourseRecords() {
  return plan.courses.map(item => ({ ...item, course: data.courses.find(course => course.code === item.code) })).filter(item => item.course);
}

function divisionAssignment(courses) {
  const divisionRequirements = data.generalEducation.summary.filter(requirement => ['FA', 'SCI', 'SS', 'HU', 'I'].includes(requirement.id));
  const slots = divisionRequirements.flatMap(requirement => Array.from({ length: requirement.count }, (_, index) => ({ id: `${requirement.id}-${index}`, type: requirement.id })));
  const candidates = courses.filter(course => course.ge.some(tag => tag.confidence !== 'conditional' && ['FA', 'SCI', 'SS', 'HU', 'I'].includes(tag.id)));
  const matchBySlot = new Map();
  const usedSubjects = new Set();
  function tryAssign(course, visited) {
    const eligible = course.ge.filter(tag => tag.confidence !== 'conditional' && ['FA', 'SCI', 'SS', 'HU', 'I'].includes(tag.id)).map(tag => tag.id);
    for (const slot of slots.filter(item => eligible.includes(item.type))) {
      if (visited.has(slot.id)) continue;
      visited.add(slot.id);
      const prior = matchBySlot.get(slot.id);
      if (!prior || tryAssign(prior, visited)) { matchBySlot.set(slot.id, course); return true; }
    }
    return false;
  }
  for (const course of candidates) {
    if (usedSubjects.has(course.subject)) continue;
    if (tryAssign(course, new Set())) usedSubjects.add(course.subject);
  }
  return matchBySlot;
}

function geProgressFor(records) {
  const courses = records.map(item => {
    const course = item.course;
    const schedule = item.term && schedulesByTerm.get(semesterCode(item.term));
    const sections = schedule?.sections.filter(section => section.code === course.code) || [];
    // Plans currently save course codes, not section numbers. Count a lab
    // only when every offered section meets the schedule rule.
    if (!sections.length || !sections.every(section => possibleLabCourse(course, { sections: [section] }))) return course;
    const ge = [...course.ge];
    if (!ge.some(tag => tag.id === 'SCI')) ge.push({ id: 'SCI', label: 'Science', confidence: 'explicit', evidence: 'Semester schedule' });
    if (!ge.some(tag => tag.id === 'LAB')) ge.push({ id: 'LAB', label: 'Science laboratory', confidence: 'explicit', evidence: 'Semester schedule meeting rule' });
    return { ...course, ge };
  });
  const assignment = divisionAssignment(courses);
  return [...data.generalEducation.summary, ...data.generalEducation.overlays].map(requirement => {
    let matched;
    if (['FA', 'SCI', 'SS', 'HU', 'I'].includes(requirement.id)) {
      matched = [...assignment.entries()].filter(([slot]) => slot.startsWith(requirement.id + '-')).map(([, course]) => course);
    } else if (requirement.id === 'FL') {
      const languageCourses = courses.filter(course => course.ge.some(tag => tag.id === 'FL'));
      const subjects = [...new Set(languageCourses.map(course => course.subject))];
      const sequenceComplete = subjects.some(subject => {
        const numbers = new Set(languageCourses.filter(course => course.subject === subject).map(course => course.number));
        return numbers.has('211') || (numbers.has('111') && numbers.has('112'));
      });
      matched = sequenceComplete ? languageCourses : [];
    } else {
      matched = courses.filter(course => course.ge.some(tag => tag.id === requirement.id && tag.confidence !== 'conditional'));
    }
    const countMet = Math.min(requirement.count, matched.length);
    const needsLab = requirement.id === 'SCI' && countMet >= requirement.count && !courses.some(course => course.ge.some(tag => tag.id === 'LAB'));
    return { ...requirement, countMet, complete: countMet >= requirement.count && !needsLab, matched, needsLab };
  });
}

function geProgress() {
  const selected = selectedCourseRecords();
  const planned = geProgressFor(selected);
  const completed = geProgressFor(selected.filter(item => item.status === 'completed'));
  return planned.map(requirement => {
    const done = completed.find(item => item.id === requirement.id);
    return {
      ...requirement,
      planComplete: requirement.complete,
      complete: done.complete,
      completedCount: done.countMet,
      completedMatched: done.matched,
      completedNeedsLab: done.needsLab
    };
  });
}

function repeatedDivisionSubjects(records, requirement) {
  if (!['FA', 'SCI', 'SS', 'HU', 'I'].includes(requirement.id) || requirement.countMet >= requirement.count) return [];
  const groups = new Map();
  for (const { course } of records) {
    if (!course.ge.some(tag => tag.id === requirement.id && tag.confidence !== 'conditional')) continue;
    if (!groups.has(course.subject)) groups.set(course.subject, []);
    groups.get(course.subject).push(course.code);
  }
  return [...groups.values()].filter(codes => codes.length > 1);
}

function selectedMajors() {
  return plan.majors.map(id => {
    const program = data.programs.find(item => item.slug === id.split('::')[0]);
    const track = program?.majorTracks?.find(item => item.id === id) || program?.majorTracks?.[0];
    return program && track ? { id: track.id, program, track } : null;
  }).filter(Boolean);
}

function selectedMinors() {
  return plan.minors.map(slug => data.programs.find(program => program.slug === slug && program.kinds.includes('minor'))).filter(Boolean);
}

function programCourses(kind, program, track) {
  if (!program) return [];
  if (kind === 'major') return track?.courses || program.majorTracks?.[0]?.courses || program.referencedCourses;
  return program.minorCourses?.length ? program.minorCourses : program.referencedCourses;
}

function directProgramMatches(kind, program, track) {
  if (!program) return [];
  const selectedCodes = new Set(plan.courses.map(item => item.code));
  return programCourses(kind, program, track).filter(code => selectedCodes.has(code));
}

function requirementHighlights(text = '') {
  const lines = text.split(/\n+/).map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const courseLine = /^(?:[A-Z]{2,6}\s+\d{3}[A-Z-]*\b|Course List\b|Code\s+Title\b|Credits?\b)/i;
  const ruleWords = /\b(?:must|required|requires|requirement|complete|minimum|electives?|at least|no more than|one course|two courses|three courses|four courses|five courses|six courses|credit hours?)\b/i;
  const seen = new Set();
  const rules = lines.filter(line => !courseLine.test(line) && ruleWords.test(line)).map(line => line.length > 180 ? `${line.slice(0, 177)}…` : line).filter(line => {
    const key = line.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (rules.length) return rules.slice(0, 6);
  return lines.filter(line => !courseLine.test(line) && line.length > 25).slice(0, 4).map(line => line.length > 180 ? `${line.slice(0, 177)}…` : line);
}

function prerequisiteStatus(course, targetTerm) {
  if (!course.prerequisites) return { state: 'none', missing: [], codes: [] };
  const codes = [...new Set([...course.prerequisites.matchAll(/\b[A-Z]{2,6}\s+\d{3}[A-Z]?\b/g)].map(match => match[0]))];
  if (!codes.length) return { state: 'review', missing: [], codes: [] };
  const chosenTerm = targetTerm || (typeof document !== 'undefined' ? $('#plannerCourseTerm')?.value : '') || SEMESTERS[0].id;
  const targetIndex = SEMESTERS.findIndex(semester => semester.id === normalizeTerm(chosenTerm));
  const available = new Set(plan.courses.filter(item => item.status === 'completed' || SEMESTERS.findIndex(semester => semester.id === normalizeTerm(item.term)) < targetIndex).map(item => item.code));
  const isAlternative = /\bor\b/i.test(course.prerequisites);
  const met = isAlternative ? codes.some(code => available.has(code)) : codes.every(code => available.has(code));
  return { state: met ? 'met' : 'missing', missing: codes.filter(code => !available.has(code)), codes };
}

function supersededPrerequisiteCodes() {
  const courseByCode = new Map(data.courses.map(course => [course.code, course]));
  const superseded = new Set();
  const pending = plan.courses
    .filter(item => ['completed', 'current'].includes(item.status))
    .map(item => item.code);
  const visited = new Set(pending);
  while (pending.length) {
    const course = courseByCode.get(pending.pop());
    if (!course?.prerequisites) continue;
    const prerequisites = [...new Set([...course.prerequisites.matchAll(/\b[A-Z]{2,6}\s+\d{3}[A-Z]?\b/g)].map(match => match[0]))];
    prerequisites.forEach(code => {
      superseded.add(code);
      if (!visited.has(code)) { visited.add(code); pending.push(code); }
    });
  }
  return superseded;
}

function recommendationData() {
  const selectedCodes = new Set(plan.courses.map(item => item.code));
  const supersededCodes = supersededPrerequisiteCodes();
  const progress = geProgress();
  const unmet = new Set(progress.filter(requirement => !requirement.planComplete).map(requirement => requirement.id));
  if (progress.some(requirement => requirement.needsLab)) unmet.add('LAB');
  const majors = selectedMajors();
  const minors = selectedMinors();
  return data.courses.filter(course => !selectedCodes.has(course.code) && !supersededCodes.has(course.code)).map(course => {
    const reasons = [];
    let score = 0;
    for (const { program, track } of majors) {
      if (!programCourses('major', program, track).includes(course.code)) continue;
      const reference = course.programReferences.find(item => item.slug === program.slug);
      score += 20;
      reasons.push({ label: track.label === 'Major' ? program.name : `${program.name} — ${track.label}`, type: 'major', detail: reference?.section || track.label || 'Major requirements' });
    }
    for (const minor of minors) {
      if (!programCourses('minor', minor).includes(course.code)) continue;
      const reference = course.programReferences.find(item => item.slug === minor.slug);
      score += 16;
      reasons.push({ label: minor.name, type: 'minor', detail: reference?.section || 'Minor requirements' });
    }
    for (const tag of course.ge.filter(item => unmet.has(item.id))) {
      score += ['explicit', 'rule'].includes(tag.confidence) ? 5 : tag.confidence === 'conditional' ? 3 : 1;
      reasons.push({ label: tag.label, type: tag.confidence, detail: tag.evidence });
    }
    if (/\b4\b/.test(course.credits)) score += 0.25;
    const prerequisite = prerequisiteStatus(course);
    if (prerequisite.state === 'missing') score -= 6;
    return { course, reasons, score, prerequisite };
  }).filter(item => item.score > 2.5).sort((a, b) => b.score - a.score || b.reasons.length - a.reasons.length || a.course.code.localeCompare(b.course.code, undefined, { numeric: true }));
}

function courseCredits(course) {
  return Number.parseFloat(String(course?.credits || '').match(/\d+(?:\.\d+)?/)?.[0]) || 0;
}

const COUNT_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };

function inferredProgramCourseCount(text = '') {
  const pattern = /(?:total of|minimum of|consists of|requires?)\s+(?:a\s+)?(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\s+(?:four-credit\s+)?courses?/gi;
  const values = [...text.matchAll(pattern)].map(match => Number(match[1]) || COUNT_WORDS[match[1].toLowerCase()]).filter(value => value > 0 && value <= 20);
  return values.length ? Math.max(...values) : null;
}

function programCourseGroups(kind, program, track) {
  const pool = [...new Set(programCourses(kind, program, track))];
  const text = kind === 'major' ? track?.text || program.requirementsText || '' : program.minorText || program.requirementsText || '';
  const lowerText = text.toLowerCase();
  const parent = pool.map((_, index) => index);
  const find = index => parent[index] === index ? index : (parent[index] = find(parent[index]));
  const join = (a, b) => { const rootA = find(a), rootB = find(b); if (rootA !== rootB) parent[rootB] = rootA; };
  const positioned = pool.map((code, index) => ({ code, index, position: lowerText.indexOf(code.toLowerCase()) })).filter(item => item.position >= 0).sort((a, b) => a.position - b.position);
  for (let index = 1; index < positioned.length; index += 1) {
    const previous = positioned[index - 1], current = positioned[index];
    const between = text.slice(previous.position + previous.code.length, current.position);
    if (between.length < 170 && /\bor\b/i.test(between)) join(previous.index, current.index);
  }
  const groups = [];
  for (let index = 0; index < pool.length; index += 1) {
    const root = find(index);
    let group = groups.find(item => item.root === root);
    if (!group) { group = { root, codes: [] }; groups.push(group); }
    group.codes.push(pool[index]);
  }
  return groups.map(group => group.codes);
}

// Only group adjacent catalog table rows explicitly joined by "or".
// Prerequisite notes and elective pools are not single-course alternatives.
function explicitCatalogChoices(text = '', pool = []) {
  const allowed = new Set(pool), groups = [];
  let previous = '', active = null, preceding = '', multipleNeeded = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const alternative = line.match(/^or\s+([A-Z]{2,6}\s+\d{3}[A-Z-]*)\b/i);
    if (alternative && previous && !multipleNeeded && allowed.has(alternative[1].toUpperCase())) {
      if (!active) { active = [previous]; groups.push(active); }
      const code = alternative[1].toUpperCase();
      if (!active.includes(code)) active.push(code);
      previous = code;
      continue;
    }
    const row = line.match(/^([A-Z]{2,6}\s+\d{3}[A-Z-]*)(?=[A-Z\s]|$)/);
    previous = row && allowed.has(row[1]) ? row[1] : '';
    multipleNeeded = previous ? /\b(?:two|three|four|five|six|2|3|4|5|6)\b/i.test(preceding) : false;
    if (line && !row && !alternative) preceding = line;
    active = null;
  }
  return groups.filter(group => group.length > 1);
}

function auditCourseChoices(kind, program, track, selectedCourses = plan.courses) {
  const pool = programCourses(kind, program, track);
  const text = kind === 'major' ? track?.text || program.requirementsText || '' : program.minorText || program.requirementsText || '';
  const choices = explicitCatalogChoices(text, pool);
  const selected = new Map(selectedCourses.map(item => [item.code, item]));
  const superseded = new Set();
  // Prerequisites named only in explanatory notes are not extra minor requirements.
  if (kind === 'minor' && program.slug === 'machine-learning' && ['completed', 'current'].includes(selected.get('MATH 145')?.status)) {
    ['MATH 130', 'MATH 135'].forEach(code => { if (!selected.has(code)) superseded.add(code); });
  }
  return { choices, superseded };
}

function programTarget(kind, program, track, groupCount) {
  const explicit = kind === 'major' ? track?.requiredCourseCount : program.minorRequiredCourseCount;
  const text = kind === 'major' ? track?.text || program.requirementsText : program.minorText || program.requirementsText;
  const plausibleExplicit = explicit && explicit >= (kind === 'minor' ? 3 : 4) ? explicit : null;
  const inferred = plausibleExplicit || inferredProgramCourseCount(text || '');
  if (inferred) return inferred;
  return kind === 'minor' ? Math.min(6, groupCount) : Math.min(16, groupCount);
}

function courseLevel(course) {
  return Math.floor((Number.parseInt(course?.number, 10) || 100) / 100);
}

function progressCoverageScore(progress) {
  return progress.reduce((score, requirement) => score + requirement.countMet + (requirement.needsLab ? 0 : requirement.id === 'SCI' && requirement.countMet >= requirement.count ? 0.5 : 0), 0);
}

function listedPrerequisiteCodes(course) {
  return [...new Set([...(course?.prerequisites || '').matchAll(/\b[A-Z]{2,6}\s+\d{3}[A-Z]?\b/g)].map(match => match[0]))];
}

function buildRecommendedPlan(load = 4, options = {}) {
  const termLoad = Math.max(3, Math.min(5, Number(load) || 4));
  const targetTotal = termLoad * SEMESTERS.length;
  const studyAbroadTerm = SEMESTERS.some(semester => semester.id === options.studyAbroadTerm) ? options.studyAbroadTerm : '';
  const majors = selectedMajors();
  const minors = selectedMinors();
  if (!majors.length && !minors.length) return [];
  const entries = [];
  const scheduled = new Map();
  const termCounts = new Map(SEMESTERS.map(semester => [semester.id, 0]));
  const flexibleCounts = new Map(SEMESTERS.map(semester => [semester.id, 0]));
  const firstTwoYearTermIds = new Set(SEMESTERS.slice(0, 4).map(semester => semester.id));
  const addEntry = entry => {
    entries.push(entry);
    if (entry.course) scheduled.set(entry.course.code, entry.term);
    termCounts.set(entry.term, (termCounts.get(entry.term) || 0) + 1);
    if (entry.flexible) flexibleCounts.set(entry.term, (flexibleCounts.get(entry.term) || 0) + 1);
  };
  for (const item of selectedCourseRecords()) addEntry({ id: `existing-${item.code}`, course: item.course, term: normalizeTerm(item.term), type: 'existing', flexible: false, reason: item.status === 'completed' ? 'Completed' : item.status === 'current' ? 'In progress' : 'Already in My plan', alternatives: [] });
  const chooseTerm = (course, preferredIndex, placement = {}) => {
    const prereqCodes = listedPrerequisiteCodes(course);
    const prereqIndexes = prereqCodes.map(code => scheduled.has(code) ? SEMESTERS.findIndex(semester => semester.id === scheduled.get(code)) + 1 : 0);
    let start = Math.max(0, preferredIndex, ...prereqIndexes);
    let available = SEMESTERS.map((semester, index) => ({ semester, index, count: termCounts.get(semester.id) || 0 })).filter(item => item.index >= start && item.count < termLoad);
    if (placement.avoidStudyAbroad && studyAbroadTerm && available.some(item => item.semester.id !== studyAbroadTerm)) available = available.filter(item => item.semester.id !== studyAbroadTerm);
    if (placement.reserveFlexible) {
      const withFlexibleRoom = available.filter(item => item.count < termLoad - 1);
      if (withFlexibleRoom.length) available = withFlexibleRoom;
    }
    if (placement.reserveEarlyExploration) {
      const earlyProgramRoom = available.filter(item => {
        if (!firstTwoYearTermIds.has(item.semester.id)) return true;
        const explorationReserve = item.index < 3 ? Math.min(2, Math.max(1, termLoad - 2)) : 1;
        return item.count < termLoad - explorationReserve;
      });
      if (earlyProgramRoom.length) available = earlyProgramRoom;
    }
    if (placement.prioritizeFirstTwoYears) {
      const early = available.filter(item => firstTwoYearTermIds.has(item.semester.id));
      if (early.length) available = early;
    }
    if (placement.favorStudyAbroad && studyAbroadTerm && (flexibleCounts.get(studyAbroadTerm) || 0) < 2) {
      const abroad = available.find(item => item.semester.id === studyAbroadTerm);
      if (abroad) return abroad.semester.id;
    }
    const near = available.filter(item => item.index <= Math.min(SEMESTERS.length - 1, start + 1));
    const choices = placement.spreadFlexible ? available : near.length ? near : available;
    if (choices.length) return choices.sort((a, b) => placement.spreadFlexible ? (flexibleCounts.get(a.semester.id) || 0) - (flexibleCounts.get(b.semester.id) || 0) || Math.abs(a.index - preferredIndex) - Math.abs(b.index - preferredIndex) || a.count - b.count || a.index - b.index : a.count - b.count || a.index - b.index)[0].semester.id;
    const lightest = SEMESTERS.reduce((best, semester) => (termCounts.get(semester.id) || 0) < (termCounts.get(best.id) || 0) ? semester : best, SEMESTERS[0]);
    return lightest.id;
  };
  const candidateMap = new Map();
  const selections = [
    ...majors.map(({ program, track }) => ({ kind: 'major', program, track, label: track.label === 'Major' ? program.name : `${program.name} — ${track.label}` })),
    ...minors.map(program => ({ kind: 'minor', program, track: null, label: `${program.name} minor` }))
  ];
  for (const selection of selections) {
    const groups = programCourseGroups(selection.kind, selection.program, selection.track);
    const target = programTarget(selection.kind, selection.program, selection.track, groups.length);
    const chosenGroups = groups.slice(0, Math.min(target, groups.length));
    for (const alternatives of chosenGroups) {
      const representative = alternatives.find(code => scheduled.has(code)) || alternatives.find(code => data.courses.some(course => course.code === code));
      if (!representative) continue;
      const candidate = candidateMap.get(representative) || { code: representative, alternatives: [], labels: [], flexible: alternatives.length > 1 };
      candidate.alternatives = [...new Set([...candidate.alternatives, ...alternatives])];
      candidate.labels.push(selection.label);
      candidateMap.set(representative, candidate);
    }
    const missingSlots = Math.max(0, target - chosenGroups.length);
    if (missingSlots) {
      const poolSubjects = programCourses(selection.kind, selection.program, selection.track).map(code => code.split(' ')[0]);
      const primarySubject = [...new Set(poolSubjects)].sort((a, b) => poolSubjects.filter(item => item === b).length - poolSubjects.filter(item => item === a).length)[0];
      const supplements = data.courses.filter(course => course.subject === primarySubject && courseLevel(course) >= 3 && !candidateMap.has(course.code) && !scheduled.has(course.code)).slice(0, missingSlots);
      for (const course of supplements) candidateMap.set(course.code, { code: course.code, alternatives: supplements.map(item => item.code), labels: [`${selection.label} elective`], flexible: true });
    }
  }
  const rawProgramCandidates = [...candidateMap.values()].filter(candidate => !scheduled.has(candidate.code)).map(candidate => ({ ...candidate, course: data.courses.find(course => course.code === candidate.code) })).filter(candidate => candidate.course);
  // When a flexible pathway contains the listed prerequisite for another required
  // course, recommend that prerequisite instead of an easier alternative. This
  // keeps plans such as MATH 135 -> MATH 145 sequential while still allowing the
  // student to swap the flexible choice when placement makes that appropriate.
  const fixedProgramCandidates = rawProgramCandidates.filter(candidate => !candidate.flexible);
  const fixedProgramCodes = new Set(fixedProgramCandidates.map(candidate => candidate.code));
  const prerequisiteDemand = new Set(fixedProgramCandidates.flatMap(candidate => listedPrerequisiteCodes(candidate.course)));
  const allProgramCandidates = rawProgramCandidates.map(candidate => {
    if (!candidate.flexible) return candidate;
    const prerequisiteCode = candidate.alternatives.findLast(code => prerequisiteDemand.has(code) && !fixedProgramCodes.has(code));
    const prerequisiteCourse = prerequisiteCode && data.courses.find(course => course.code === prerequisiteCode);
    return prerequisiteCourse ? { ...candidate, code: prerequisiteCode, course: prerequisiteCourse } : candidate;
  });
  const programCapacity = Math.max(0, targetTotal - entries.length - 4);
  const programCandidates = allProgramCandidates.sort((a, b) => b.labels.length - a.labels.length || Number(/capstone|assessment|experiential/i.test(b.course.title)) - Number(/capstone|assessment|experiential/i.test(a.course.title)) || courseLevel(a.course) - courseLevel(b.course) || Number.parseInt(a.course.number, 10) - Number.parseInt(b.course.number, 10)).slice(0, programCapacity).sort((a, b) => Number(/capstone|assessment|experiential/i.test(a.course.title)) - Number(/capstone|assessment|experiential/i.test(b.course.title)) || courseLevel(a.course) - courseLevel(b.course) || Number.parseInt(a.course.number, 10) - Number.parseInt(b.course.number, 10));
  const omittedProgramCount = Math.max(0, allProgramCandidates.length - programCandidates.length);
  programCandidates.forEach((candidate, index) => {
    const capstone = /capstone|assessment|experiential/i.test(candidate.course.title);
    const levelFloor = Math.max(0, Math.min(5, (Math.max(1, courseLevel(candidate.course)) - 1) * 2));
    const distributed = Math.min(7, Math.floor(index * SEMESTERS.length / Math.max(1, programCandidates.length)));
    const preferred = capstone ? 6 : Math.max(levelFloor, distributed);
    addEntry({ id: `program-${candidate.course.code}`, course: candidate.course, term: chooseTerm(candidate.course, preferred, { avoidStudyAbroad: true, reserveFlexible: !candidate.flexible, reserveEarlyExploration: true, spreadFlexible: candidate.flexible }), type: candidate.flexible ? 'program-flexible' : 'program', flexible: candidate.flexible, reason: candidate.labels.join(' + '), alternatives: candidate.alternatives.map(code => data.courses.find(course => course.code === code)).filter(Boolean) });
  });
  let plannedRecords = entries.filter(entry => entry.course).map(entry => ({ course: entry.course }));
  let guard = 0;
  while (entries.length < targetTotal && geProgressFor(plannedRecords).some(requirement => !requirement.complete) && guard < 18) {
    guard += 1;
    const baseProgress = geProgressFor(plannedRecords);
    const baseById = new Map(baseProgress.map(requirement => [requirement.id, requirement]));
    const before = progressCoverageScore(baseProgress);
    const used = new Set(entries.filter(entry => entry.course).map(entry => entry.course.code));
    const subjectUseCounts = entries.filter(entry => entry.course).reduce((counts, entry) => counts.set(entry.course.subject, (counts.get(entry.course.subject) || 0) + 1), new Map());
    const options = data.courses.filter(course => !used.has(course.code) && courseCredits(course) >= 3 && courseLevel(course) <= 3).map(course => {
      const trialProgress = geProgressFor([...plannedRecords, { course }]);
      const gained = trialProgress.filter(requirement => requirement.countMet > (baseById.get(requirement.id)?.countMet || 0) || (requirement.id === 'SCI' && !requirement.needsLab && baseById.get('SCI')?.needsLab)).map(requirement => requirement.label);
      return { course, improvement: progressCoverageScore(trialProgress) - before, gained };
    }).filter(option => option.improvement > 0).sort((a, b) => b.improvement - a.improvement || (subjectUseCounts.get(a.course.subject) || 0) - (subjectUseCounts.get(b.course.subject) || 0) || Boolean(a.course.prerequisites) - Boolean(b.course.prerequisites) || courseLevel(a.course) - courseLevel(b.course) || a.course.code.localeCompare(b.course.code, undefined, { numeric: true }));
    if (!options.length) break;
    const selected = options[0];
    const tagIds = selected.course.ge.map(tag => tag.id);
    const alternatives = data.courses.filter(course => !used.has(course.code) && course.code !== selected.course.code && courseCredits(course) >= 3 && course.ge.some(tag => tagIds.includes(tag.id))).slice(0, 10);
    addEntry({ id: `ge-${guard}-${selected.course.code}`, course: selected.course, term: chooseTerm(selected.course, (guard - 1) % 4, { favorStudyAbroad: true, prioritizeFirstTwoYears: true, spreadFlexible: true }), type: 'ge', flexible: true, reason: selected.gained.join(' + ') || 'General education', alternatives: [selected.course, ...alternatives] });
    plannedRecords = entries.filter(entry => entry.course).map(entry => ({ course: entry.course }));
  }
  const usedSubjects = new Set(entries.filter(entry => entry.course).map(entry => entry.course.subject));
  const electivePool = data.courses.filter(course => !scheduled.has(course.code) && !entries.some(entry => entry.course?.code === course.code) && courseCredits(course) >= 3 && courseLevel(course) <= 2 && !course.prerequisites).sort((a, b) => Number(usedSubjects.has(a.subject)) - Number(usedSubjects.has(b.subject)) || b.ge.length - a.ge.length || a.course?.code?.localeCompare?.(b.course?.code || '', undefined, { numeric: true }) || a.code.localeCompare(b.code, undefined, { numeric: true }));
  let electiveIndex = 0;
  const nextOpenTerm = () => {
    if (studyAbroadTerm && (termCounts.get(studyAbroadTerm) || 0) < termLoad && (flexibleCounts.get(studyAbroadTerm) || 0) < 2) return studyAbroadTerm;
    const open = SEMESTERS.filter(semester => (termCounts.get(semester.id) || 0) < termLoad);
    return open.sort((a, b) => (flexibleCounts.get(a.id) || 0) - (flexibleCounts.get(b.id) || 0) || (termCounts.get(a.id) || 0) - (termCounts.get(b.id) || 0) || SEMESTERS.indexOf(a) - SEMESTERS.indexOf(b))[0]?.id || '';
  };
  while (nextOpenTerm() && electiveIndex < electivePool.length) {
    const course = electivePool[electiveIndex++];
    if (entries.some(entry => entry.course?.code === course.code)) continue;
    const alternatives = electivePool.filter(option => option.code !== course.code && !entries.some(entry => entry.course?.code === option.code)).slice(0, 10);
    addEntry({ id: `elective-${entries.length}-${course.code}`, course, term: nextOpenTerm(), type: 'elective', flexible: true, reason: 'Open elective / graduation credit', alternatives: [course, ...alternatives] });
    usedSubjects.add(course.subject);
  }
  // A dense program can temporarily push an advanced course into an early gap.
  // Swap that course with a later flexible requirement so exploration stays in
  // the first two years and advanced work remains appropriately sequenced.
  const semesterIndex = term => SEMESTERS.findIndex(semester => semester.id === term);
  const swapTerms = (first, second) => {
    const firstTerm = first.term;
    first.term = second.term;
    second.term = firstTerm;
    scheduled.set(first.course.code, first.term);
    scheduled.set(second.course.code, second.term);
  };
  const lateFlexibleEntries = () => entries.filter(entry => entry.flexible && entry.type !== 'program-flexible' && semesterIndex(entry.term) >= 4 && (!studyAbroadTerm || entry.term !== studyAbroadTerm)).sort((a, b) => semesterIndex(a.term) - semesterIndex(b.term));
  const advancedEarly = entries.filter(entry => entry.course && entry.type !== 'existing' && semesterIndex(entry.term) < 4 && (courseLevel(entry.course) >= 4 || /capstone|assessment|experiential/i.test(entry.course.title)));
  for (const advanced of advancedEarly) {
    const prerequisites = listedPrerequisiteCodes(advanced.course);
    const scheduledPrerequisites = entries.filter(entry => prerequisites.includes(entry.course?.code)).sort((a, b) => semesterIndex(b.term) - semesterIndex(a.term));
    for (const prerequisite of scheduledPrerequisites) {
      const earlierFlexible = lateFlexibleEntries().find(entry => semesterIndex(entry.term) < semesterIndex(prerequisite.term));
      if (earlierFlexible) swapTerms(prerequisite, earlierFlexible);
    }
    const latestPrerequisiteIndex = Math.max(-1, ...scheduledPrerequisites.map(entry => semesterIndex(entry.term)));
    const laterFlexible = lateFlexibleEntries().find(entry => semesterIndex(entry.term) > latestPrerequisiteIndex);
    if (!laterFlexible) continue;
    swapTerms(advanced, laterFlexible);
  }
  entries.omittedProgramCount = omittedProgramCount;
  return entries.sort((a, b) => SEMESTERS.findIndex(semester => semester.id === a.term) - SEMESTERS.findIndex(semester => semester.id === b.term));
}

function recommendedStatus(entry) {
  if (entry.type === 'existing') return 'existing';
  if (entry.type === 'program-flexible') return 'program';
  return entry.flexible ? 'flexible' : 'program';
}

function studyAbroadGuidance(focus = 'university') {
  return STUDY_ABROAD_GUIDANCE[focus] || STUDY_ABROAD_GUIDANCE.university;
}

function renderStudyAbroadRecommendations() {
  const term = $('#studyAbroadDialogTerm').value;
  const semester = SEMESTERS.find(item => item.id === term) || SEMESTERS[4];
  const guidance = studyAbroadGuidance($('#studyAbroadFocus').value);
  const region = $('#studyAbroadRegion').value || 'any approved destination';
  const draft = recommendedDraft.length ? recommendedDraft : buildRecommendedPlan($('#recommendedLoad').value, { studyAbroadTerm: term });
  const termEntries = draft.filter(entry => entry.term === term && entry.course);
  const flexible = termEntries.filter(entry => entry.flexible && entry.type !== 'program-flexible');
  const fixed = termEntries.filter(entry => !entry.flexible || entry.type === 'program-flexible');
  const courseList = entries => entries.length ? `<ul>${entries.map(entry => `<li><button type="button" data-abroad-course="${entry.course.code}"><b>${entry.course.code}</b><span>${escapeHtml(entry.course.title)}</span></button></li>`).join('')}</ul>` : '<p class="compare-empty">No matching course is currently in this draft.</p>';
  $('#studyAbroadRecommendations').innerHTML = `<div class="study-abroad-choice-summary"><span>${semester.year} · ${semester.season}</span><strong>${escapeHtml(region)}</strong><small>${escapeHtml(guidance.label)}</small></div><section><h3>Good requirements to target</h3><div class="study-abroad-targets">${guidance.targets.map(target => `<span>${escapeHtml(target)}</span>`).join('')}</div></section><div class="study-abroad-course-columns"><section><h3>Flexible draft courses to match abroad</h3><p>Look for approved equivalents that can replace these flexible choices.</p>${courseList(flexible)}</section><section><h3>Program courses to review carefully</h3><p>Keep these at Denison unless the department approves a replacement.</p>${courseList(fixed)}</section></div>`;
  $$('[data-abroad-course]').forEach(button => button.addEventListener('click', () => openCourse(button.dataset.abroadCourse)));
}

function openStudyAbroadPlanner(term) {
  $('#studyAbroadDialogTerm').value = ['y3-fall', 'y3-spring'].includes(term) ? term : 'y3-fall';
  renderStudyAbroadRecommendations();
  $('#studyAbroadDialog').showModal();
}

function renderRecommendedPlan(force = false) {
  const programs = [...selectedMajors().map(({ program, track }) => track.label === 'Major' ? program.name : `${program.name} — ${track.label}`), ...selectedMinors().map(program => `${program.name} minor`)];
  $('#recommendedPrograms').textContent = programs.join(' · ') || 'Choose a major or minor in My plan first.';
  if (force) recommendationCleared = false;
  if (recommendationCleared) recommendedDraft = selectedCourseRecords().map(item => ({ id: `existing-${item.code}`, course: item.course, term: normalizeTerm(item.term), type: 'existing', flexible: false, reason: item.status === 'completed' ? 'Completed' : item.status === 'current' ? 'In progress' : 'Already in My plan', alternatives: [] }));
  if (force || (!recommendedDraft.length && !recommendationCleared)) recommendedDraft = buildRecommendedPlan($('#recommendedLoad').value, { studyAbroadTerm: $('#studyAbroadTerm').value });
  if (!recommendedDraft.length) {
    $('#recommendedPlan').innerHTML = recommendationCleared ? '<div class="empty-plan"><strong>Suggested classes cleared.</strong><span>Build a recommended plan to see new suggestions. Your saved My plan classes are unchanged.</span></div>' : '<div class="empty-plan"><strong>No program selected yet.</strong><span>Add at least one major or minor under My plan, then build a recommendation.</span></div>';
    $('#recommendedMessage').textContent = recommendationCleared ? 'Recommendation reset. Your saved My plan classes are unchanged.' : '';
    $('#applyRecommendedPlan').hidden = true;
    return;
  }
  const flexibleCount = recommendedDraft.filter(entry => entry.flexible && entry.type !== 'program-flexible').length;
  const requestedLoad = Math.max(3, Math.min(5, Number($('#recommendedLoad').value) || 4));
  const overfilledSavedTerms = SEMESTERS.filter(semester => recommendedDraft.filter(entry => entry.term === semester.id && entry.type === 'existing').length > requestedLoad);
  const savedCourseNote = overfilledSavedTerms.length ? ` · ${overfilledSavedTerms.map(semester => `${semester.year} ${semester.season}`).join(' and ')} exceeds ${requestedLoad} because all saved My Plan courses are preserved` : '';
  $('#recommendedMessage').textContent = `${recommendedDraft.length} courses across eight semesters · ${flexibleCount} flexible choices highlighted${recommendedDraft.omittedProgramCount ? ` · ${recommendedDraft.omittedProgramCount} additional program options do not fit this course load` : ''}${savedCourseNote}`;
  if (recommendationCleared) $('#recommendedMessage').textContent = 'Suggested classes cleared. Your saved My plan classes remain below.';
  $('#applyRecommendedPlan').hidden = recommendationCleared;
  $('#recommendedPlan').innerHTML = SEMESTERS.map(semester => {
    const semesterEntries = recommendedDraft.filter(entry => entry.term === semester.id);
    const isStudyAbroad = semester.id === $('#studyAbroadTerm').value;
    const juniorStudyButton = semester.year === 'Third Year' ? `<button class="study-abroad-trigger ${isStudyAbroad ? 'active' : ''}" type="button" data-study-abroad-term="${semester.id}">${isStudyAbroad ? 'Edit study abroad' : 'Study abroad'}</button>` : '';
    return `<article class="recommended-term ${isStudyAbroad ? 'study-abroad' : ''}"><header><div><span>${semester.year}</span><h3>${semester.season}</h3></div><div class="recommended-term-actions"><b>${isStudyAbroad ? 'Study abroad · ' : ''}${semesterEntries.length} classes</b>${juniorStudyButton}</div></header>${isStudyAbroad ? '<aside class="study-abroad-note"><strong>Good fits abroad</strong><span>Approved language, humanities, fine arts, interdivisional, GE, and open-elective equivalents. Confirm transfer and major/minor approval before enrolling.</span></aside>' : ''}<div>${semesterEntries.map(entry => `<div class="recommended-course ${recommendedStatus(entry)}"><div class="recommended-course-title"><span>${entry.flexible ? '↻' : entry.type === 'existing' ? '✓' : '◆'}</span><button data-recommended-course="${entry.course.code}"><b>${entry.course.code}</b><small>${escapeHtml(entry.course.title)}</small></button></div><p>${escapeHtml(isStudyAbroad && entry.flexible ? `Study abroad option · ${entry.reason}` : entry.reason)}</p>${entry.flexible && entry.alternatives.length > 1 ? `<label>Swap choice<select data-swap-recommended="${escapeHtml(entry.id)}">${entry.alternatives.map(course => `<option value="${course.code}" ${course.code === entry.course.code ? 'selected' : ''}>${course.code} · ${escapeHtml(course.title)}</option>`).join('')}</select></label>` : ''}</div>`).join('')}</div></article>`;
  }).join('');
  $$('[data-recommended-course]').forEach(button => button.addEventListener('click', () => openCourse(button.dataset.recommendedCourse)));
  $$('[data-study-abroad-term]').forEach(button => button.addEventListener('click', () => openStudyAbroadPlanner(button.dataset.studyAbroadTerm)));
  $$('[data-swap-recommended]').forEach(select => select.addEventListener('change', () => {
    const attemptedCode = select.value;
    const entry = recommendedDraft.find(item => item.id === select.dataset.swapRecommended);
    const replacement = data.courses.find(course => course.code === attemptedCode);
    if (entry && replacement && !recommendedDraft.some(item => item !== entry && item.course?.code === replacement.code)) { entry.course = replacement; renderRecommendedPlan(false); }
    else { select.value = entry?.course?.code || ''; $('#recommendedMessage').textContent = `${attemptedCode} is already elsewhere in this draft.`; }
  }));
}

function majorSelection(id) {
  const program = data.programs.find(item => item.slug === String(id).split('::')[0]);
  const track = program?.majorTracks?.find(item => item.id === id);
  return program && track ? { program, track, label: track.label === 'Major' ? program.name : `${program.name} — ${track.label}` } : null;
}

function compareMajorTracks(firstId, secondId) {
  const first = majorSelection(firstId), second = majorSelection(secondId);
  if (!first || !second) return null;
  const firstCodes = [...new Set(first.track.courses)], secondCodes = [...new Set(second.track.courses)];
  const sharedCodes = firstCodes.filter(code => secondCodes.includes(code));
  const toCourses = codes => codes.map(code => data.courses.find(course => course.code === code)).filter(Boolean);
  const firstGroups = programCourseGroups('major', first.program, first.track), secondGroups = programCourseGroups('major', second.program, second.track);
  const displayGroups = (groups, visibleCodes, includeAlternatives = false) => {
    const visible = new Set(visibleCodes);
    return groups.filter(group => group.some(code => visible.has(code))).map(group => {
      const codes = includeAlternatives ? group : group.filter(code => visible.has(code));
      return { courses: toCourses(codes), sharedCodes: codes.filter(code => sharedCodes.includes(code)) };
    }).filter(group => group.courses.length);
  };
  const firstOnlyCodes = firstCodes.filter(code => !sharedCodes.includes(code)), secondOnlyCodes = secondCodes.filter(code => !sharedCodes.includes(code));
  return {
    first: { ...first, target: programTarget('major', first.program, first.track, firstGroups.length) },
    second: { ...second, target: programTarget('major', second.program, second.track, secondGroups.length) },
    shared: toCourses(sharedCodes),
    firstOnly: toCourses(firstOnlyCodes),
    secondOnly: toCourses(secondOnlyCodes),
    sharedGroups: displayGroups(firstGroups, sharedCodes),
    firstOnlyGroups: displayGroups(firstGroups, firstOnlyCodes, true),
    secondOnlyGroups: displayGroups(secondGroups, secondOnlyCodes, true)
  };
}

function comparisonCourseList(groups, emptyText) {
  if (!groups.length) return `<p class="compare-empty">${emptyText}</p>`;
  return `<ul>${groups.map(group => {
    const alternatives = group.courses.length > 1;
    return `<li class="${alternatives ? 'compare-option-group' : ''}">${alternatives ? '<strong>Choose one option</strong><small>These courses fulfill the same catalog choice.</small>' : ''}<div>${group.courses.map(course => `<button data-compare-course="${course.code}"><b>${course.code}</b><span>${escapeHtml(course.title)}</span>${group.sharedCodes.includes(course.code) ? '<em>Also shared by both paths</em>' : ''}</button>`).join('')}</div></li>`;
  }).join('')}</ul>`;
}

function renderMajorComparison() {
  const comparison = compareMajorTracks($('#compareMajorA').value, $('#compareMajorB').value);
  if (!comparison) { $('#majorComparison').innerHTML = '<div class="empty-plan"><strong>Choose two majors to compare.</strong></div>'; return; }
  $('#majorComparison').innerHTML = `<div class="compare-summary"><article><span>Shared catalog options</span><strong>${comparison.shared.length}</strong><small>Courses available to both paths</small></article><article><span>${escapeHtml(comparison.first.label)}</span><strong>${comparison.first.target || '—'}</strong><small>Estimated required courses · ${comparison.first.track.courses.length} named catalog options</small></article><article><span>${escapeHtml(comparison.second.label)}</span><strong>${comparison.second.target || '—'}</strong><small>Estimated required courses · ${comparison.second.track.courses.length} named catalog options</small></article></div><p class="compare-note">Required-course totals are planning estimates from catalog rules—not the number of options shown below. Alternative courses that fulfill the same choice are grouped together.</p><section class="shared-courses"><h3>Courses in both paths</h3>${comparisonCourseList(comparison.sharedGroups, 'No named courses overlap.')}</section><div class="compare-columns"><section><h3>Only in ${escapeHtml(comparison.first.label)}</h3>${comparisonCourseList(comparison.firstOnlyGroups, 'No unique named courses.')}</section><section><h3>Only in ${escapeHtml(comparison.second.label)}</h3>${comparisonCourseList(comparison.secondOnlyGroups, 'No unique named courses.')}</section></div>`;
  $$('[data-compare-course]').forEach(button => button.addEventListener('click', () => openCourse(button.dataset.compareCourse)));
}

function renderPlanner() {
  const notices = plan.removalNotices || [];
  $('#scheduleRemovalNotices').innerHTML = notices.length ? `<strong>Courses removed after the semester schedule was published</strong><p>${notices.map(item => `${escapeHtml(item.code)} · ${escapeHtml(item.semester)}`).join('<br>')}</p><p>These tentative courses were not listed in the published schedule. Check Banner and choose alternatives.</p><button type="button" id="dismissScheduleNotices">Dismiss</button>` : '';
  $('#scheduleRemovalNotices').hidden = !notices.length;
  document.getElementById('dismissScheduleNotices')?.addEventListener('click', () => { plan.removalNotices = []; savePlan(); renderPlanner(); });
  const entryTerm = $('#plannerCourseTerm').value;
  $('#plannerCourseTerm').innerHTML = semesterOptions(entryTerm);
  $('#calendarTerm').innerHTML = calendarTermOptions(semesterCode($('#plannerCourseTerm').value));
  const selectedTerm = $('#plannerCourseTerm').value;
  const availableCourses = availableCoursesForTerm(selectedTerm);
  $('#courseOptions').innerHTML = availableCourses.map(course => `<option value="${course.code}">${escapeHtml(course.title)}</option>`).join('');
  $('#plannerCourseInput').placeholder = schedulesByTerm.has(semesterCode(selectedTerm)) ? `Search ${semesterLabel(selectedTerm)} courses` : availableCourses.length ? 'Search current offerings for a tentative plan' : `Schedule unavailable for ${semesterLabel(selectedTerm)}`;
  const electiveTerm = $('#electiveTerm').value;
  $('#electiveTerm').innerHTML = semesterOptions(electiveTerm);
  const majors = selectedMajors();
  const minors = selectedMinors();
  $('#plannerMajor').value = '';
  $('#plannerMinor').value = '';
  const printPrograms = [...majors.map(({ program, track }) => `${program.name}${track.label === 'Major' ? '' : ` — ${track.label}`}`), ...minors.map(program => `${program.name} minor`)];
  $('#printMeta').textContent = `${printPrograms.join(' · ') || 'No major or minor selected'} · Printed ${new Date().toLocaleDateString()}`;
  $('#selectedPrograms').innerHTML = printPrograms.length ? `${majors.map(({ program, track }) => `<span class="selected-program-chip"><b>Major</b>${escapeHtml(track.label === 'Major' ? program.name : `${program.name} — ${track.label}`)}<button data-remove-major="${escapeHtml(track.id)}" aria-label="Remove ${escapeHtml(program.name)} major">×</button></span>`).join('')}${minors.map(program => `<span class="selected-program-chip"><b>Minor</b>${escapeHtml(program.name)}<button data-remove-minor="${program.slug}" aria-label="Remove ${escapeHtml(program.name)} minor">×</button></span>`).join('')}` : '<p>Choose one or more majors and minors.</p>';
  const selected = selectedCourseRecords();
  const statusLabel = status => status === 'current' ? 'In progress' : status === 'completed' ? 'Completed' : 'Planned';
  const semesterCell = semester => {
    const termCourses = selected.filter(item => normalizeTerm(item.term) === semester.id);
    const credits = termCourses.reduce((total, item) => total + courseCredits(item.course), 0);
    const coursesHtml = termCourses.map(item => { const prerequisite = prerequisiteStatus(item.course, semester.id); return `<div class="semester-course" draggable="true" data-code="${item.code}">
        <div class="semester-course-top"><div><strong>${item.course.code}</strong><span>${escapeHtml(item.course.title)}</span></div><button class="remove-course" data-action="remove-course" data-code="${item.code}" aria-label="Remove ${item.code}">×</button></div>
        <div class="semester-course-controls"><button class="status-toggle ${item.status}" data-action="toggle-status" data-code="${item.code}">${statusLabel(item.status)}</button><label><span>Move to</span><select data-action="move-term" data-code="${item.code}" aria-label="Move ${item.code} to another semester">${semesterOptions(semester.id)}</select></label></div>
        ${courseAvailability(item.code, semester.id) === 'not-offered' ? `<p class="schedule-warning">Not listed in ${semesterLabel(semester.id)}; check Banner.</p>` : courseAvailability(item.code, semester.id) === 'unavailable' ? '<p class="schedule-warning">Semester schedule not available for verification.</p>' : ''}${prerequisite.state === 'missing' ? `<p class="schedule-warning">Check prerequisite timing: ${escapeHtml(prerequisite.missing.join(', '))}</p>` : prerequisite.state === 'review' ? '<p class="schedule-warning">Prerequisite needs manual review.</p>' : ''}
      </div>`; }).join('');
    const paperSlots = Array.from({ length: Math.max(0, 6 - termCourses.length) }, () => '<div class="paper-slot"><span></span></div>').join('');
    return `<article class="semester-column">
      <header><h4>${semesterLabel(semester.id)}</h4><b>${termCourses.length} ${termCourses.length === 1 ? 'class' : 'classes'}${credits ? ` · ${credits} credits` : ''}</b></header>
      <div class="semester-dropzone ${termCourses.length ? '' : 'empty'}" data-term="${semester.id}">${coursesHtml || '<p>Drop or add classes here</p>'}${paperSlots}</div>
    </article>`;
  };
  const years = [...new Set(SEMESTERS.map(semester => semester.year))];
  $('#selectedCourses').innerHTML = `<div class="semester-table-head"><span>Academic year</span><b>Fall</b><b>Spring</b></div>${years.map(year => {
    const terms = SEMESTERS.filter(semester => semester.year === year);
    const fallYear = academicYearForTerms(semesterCode(terms[0].id), semesterCode(terms[1].id));
    const yearOptions = Array.from({ length: 20 }, (_, index) => 2020 + index).map(value => `<option value="${value}" ${value === fallYear ? 'selected' : ''}>${value}–${value + 1}</option>`).join('');
    const label = fallYear === null ? `${semesterLabel(terms[0].id)} / ${semesterLabel(terms[1].id)}` : `${fallYear}–${fallYear + 1}`;
    return `<div class="semester-table-row"><div class="semester-year"><span class="academic-year-print">${label}</span><label class="academic-year-picker">Academic year<select data-academic-year="${terms[0].id}" data-spring-term="${terms[1].id}" aria-label="Academic year for ${year}">${fallYear === null || fallYear < 2020 || fallYear > 2039 ? `<option value="" selected disabled>${escapeHtml(label)}</option>` : ''}${yearOptions}</select></label><small>Changing the year updates both semesters; saved classes remain.</small></div>${terms.map(semesterCell).join('')}</div>`;
  }).join('')}`;

  const progress = geProgress();
  const met = progress.reduce((sum, requirement) => sum + requirement.completedCount, 0);
  const plannedMet = progress.reduce((sum, requirement) => sum + requirement.countMet, 0);
  const total = progress.reduce((sum, requirement) => sum + requirement.count, 0);
  $('#coverageSummary').textContent = `${met} completed · ${plannedMet} in plan of ${total}`;
  $('#progressCards').innerHTML = progress.map(requirement => `<button type="button" class="progress-card ${requirement.complete ? 'complete' : requirement.planComplete ? 'planned-complete' : ''}" data-ge-id="${requirement.needsLab ? 'LAB' : requirement.id}" aria-label="Show classes that fulfill ${escapeHtml(requirement.label)}">
    <div class="progress-icon">${requirement.complete ? '✓' : `${requirement.countMet}/${requirement.count}`}</div>
    <div><strong>${escapeHtml(requirement.label)}</strong><small>${requirement.complete ? 'Completed' : requirement.planComplete ? `Covered in plan · ${requirement.completedCount} completed` : requirement.needsLab ? `Lab science still needed · ${requirement.completedCount} completed` : `${requirement.count - requirement.countMet} not yet planned · ${requirement.completedCount} completed`}${requirement.matched.length ? ` · ${requirement.matched.map(course => course.code).join(', ')}` : ''}</small>${repeatedDivisionSubjects(selected, requirement).map(codes => `<small>${escapeHtml(codes.join(' and '))} share a subject. Only one course per department can count toward divisional requirements.</small>`).join('')}<span class="progress-action">See matching classes →</span></div>
  </button>`).join('');

  const graduationRules = data.graduation.requirements;
  const completedCourseCredits = selected.filter(item => item.status === 'completed').reduce((totalCredits, item) => totalCredits + courseCredits(item.course), 0);
  const activeCourseCredits = selected.filter(item => item.status !== 'completed').reduce((totalCredits, item) => totalCredits + courseCredits(item.course), 0);
  const completedCredits = completedCourseCredits + (Number(plan.otherCredits) || 0);
  const planCredits = completedCredits + activeCourseCredits;
  const percent = Math.min(100, (planCredits / graduationRules.creditHours) * 100);
  $('#graduationSource').href = data.graduation.sourceUrl;
  $('#otherCredits').value = plan.otherCredits || '';
  $('#currentGpa').value = plan.gpa;
  $('#graduationProgress').innerHTML = `<div class="credit-meter"><div><strong>${completedCredits}</strong> completed + <strong>${activeCourseCredits}</strong> in progress/planned <span>of ${graduationRules.creditHours} credits</span></div><progress max="${graduationRules.creditHours}" value="${Math.min(graduationRules.creditHours, planCredits)}"></progress><small>${Math.round(percent)}% represented in this plan</small></div>
    <ul class="graduation-checks"><li class="${planCredits >= graduationRules.creditHours ? 'met' : ''}"><b>${graduationRules.creditHours} total credits</b><span>${planCredits >= graduationRules.creditHours ? 'Covered by plan' : `${graduationRules.creditHours - planCredits} credits still unplanned`}</span></li><li class="${plan.gpa !== '' && Number(plan.gpa) >= graduationRules.cumulativeGpa ? 'met' : plan.gpa !== '' ? 'warning' : ''}"><b>${graduationRules.cumulativeGpa.toFixed(1)} minimum cumulative GPA</b><span>${plan.gpa === '' ? 'Enter GPA to check' : `Current entry: ${Number(plan.gpa).toFixed(2)}`}</span></li><li><b>${graduationRules.majorGpa.toFixed(1)} minimum major GPA</b><span>Confirm with advisor/Registrar</span></li><li><b>${graduationRules.residenceCredits} credits in residence</b><span>Plus at least half of major and minor credits at Denison</span></li><li><b>Final ${graduationRules.seniorResidenceSemesters} semesters in residence</b><span>Exceptions require advance approval</span></li></ul>`;

  const programs = [
    ...majors.map(({ program, track }) => ({ kind: 'major', program, track, label: track.label === 'Major' ? program.name : `${program.name} — ${track.label}`, courses: programCourses('major', program, track) })),
    ...minors.map(program => ({ kind: 'minor', program, track: null, label: program.name, courses: programCourses('minor', program) }))
  ];
  $('#programProgress').innerHTML = programs.length ? programs.map(({ kind, program, track, label, courses }) => {
    const matches = directProgramMatches(kind, program, track);
    const selectedCodes = new Set(plan.courses.map(item => item.code));
    const requirementText = kind === 'major' ? track?.text : program.minorText;
    const requiredCount = kind === 'major' ? track?.requiredCourseCount : program.minorRequiredCourseCount;
    const courseTarget = programTarget(kind, program, track, programCourseGroups(kind, program, track).length);
    const statusCounts = { completed: 0, current: 0, planned: 0 };
    plan.courses.filter(item => courses.includes(item.code)).forEach(item => { statusCounts[item.status] += 1; });
    const highlights = requirementHighlights(requirementText || program.requirementsText);
    const checklist = highlights.map(rule => ({ rule, ...programAuditRule(rule, courses) }));
    const target = courseTarget || Math.max(1, courses.length);
    const coveredCount = statusCounts.completed + statusCounts.current + statusCounts.planned;
    const coveragePercent = Math.min(100, Math.round((coveredCount / target) * 100));
    const courseItems = courses.map(code => {
      const course = data.courses.find(item => item.code === code);
      const selectedItem = plan.courses.find(item => item.code === code);
      return `<li class="${selectedItem ? `covered ${selectedItem.status}` : ''}"><span>${selectedItem?.status === 'completed' ? '✓' : selectedItem ? '◐' : '○'}</span><b>${code}</b>${course ? `<small>${escapeHtml(course.title)}</small>` : ''}</li>`;
    }).join('');
    return `<article class="program-progress-card" role="button" tabindex="0" data-program="${program.slug}" data-kind="${kind}" data-track="${escapeHtml(kind === 'major' ? track?.id || '' : '')}" aria-label="Open personalized requirements for ${escapeHtml(label)}"><div><span class="program-chip">${kind}</span><strong>${escapeHtml(label)}</strong><span class="open-audit">Open audit →</span></div><p class="program-course-total"><b>${target} courses required</b><span>${requiredCount ? 'Catalog minimum' : 'Planning estimate'} · ${courses.length} named catalog options</span></p><p><b>${statusCounts.completed} completed</b> · ${statusCounts.current} in progress · ${statusCounts.planned} planned · ${Math.max(0, target - coveredCount)} not yet planned.</p><div class="mini-progress" aria-label="${coveragePercent}% of course target represented in plan"><span style="width:${coveragePercent}%"></span></div>
      <div class="compact-requirements"><h4>Quick checklist</h4>${checklist.length ? `<ul class="mini-checklist">${checklist.map(item => `<li class="${item.state}"><span>${item.state === 'met' ? '✓' : item.state === 'scheduled' ? '◐' : item.state === 'needed' ? '○' : '?'}</span><b>${escapeHtml(item.rule)}</b></li>`).join('')}</ul>` : '<p class="no-rules">See the complete catalog wording for category and elective rules.</p>'}
      <details><summary>All named courses and options (${courses.length})</summary><ul class="named-course-list">${courseItems || '<li>No specific course codes are named.</li>'}</ul></details></div>
      ${program.catalogOnlyReferences?.length ? `<p class="catalog-only"><b>Catalog-only or legacy references:</b> ${escapeHtml(program.catalogOnlyReferences.join(', '))}. These are not recommended as current courses.</p>` : ''}<small>Course totals are planning coverage, not an official completion decision. Alternatives, grades, residency, and approvals still require advisor review.</small><button class="view-program-button" data-program="${program.slug}">View full requirements</button></article>`;
  }).join('') : '<div class="program-empty">Choose a preferred major or minor to add program-specific recommendations.</div>';

  const availableCodes = new Set(availableCourses.map(course => course.code));
  const recommendations = recommendationData().filter(item => availableCodes.has(item.course.code));
  $('#recommendationCount').textContent = schedulesByTerm.has(semesterCode(selectedTerm)) ? `${recommendations.length} options for ${semesterLabel(selectedTerm)}` : `${semesterLabel(selectedTerm)} schedule unavailable`;
  $('#recommendations').innerHTML = recommendations.slice(0, 18).map(({ course, reasons, prerequisite }) => `<article class="recommendation-card" data-code="${course.code}" role="button" tabindex="0" aria-label="View ${course.code} ${escapeHtml(course.title)}">
    <div class="recommendation-top"><div><span>${course.code}</span><h4>${escapeHtml(course.title)}</h4></div><button class="quick-add" data-add-code="${course.code}">+ Add</button></div>
    <div class="tag-row">${reasons.slice(0, 5).map(reason => `<span class="tag ${reason.type}" title="${escapeHtml(reason.detail)}">${escapeHtml(reason.label)}</span>`).join('')}</div>
    ${course.prerequisites ? `<p class="prereq-note ${prerequisite.state}"><strong>${prerequisite.state === 'missing' ? 'Prerequisites not yet scheduled:' : 'Prerequisites:'}</strong> ${escapeHtml(course.prerequisites.slice(0, 150))}${course.prerequisites.length > 150 ? '…' : ''}</p>` : ''}
    <p class="offering-note">Verify the course is offered in your intended term.</p>
  </article>`).join('') || '<div class="empty-plan"><strong>Add a program or more completed classes.</strong><span>Recommendations appear when the planner can identify unmet requirements.</span></div>';
  bindPlannerResultEvents();
  if ($('#electiveResults')) renderElectives();
}

function addCourseFromInput(codeOverride, termOverride) {
  const input = $('#plannerCourseInput');
  const raw = codeOverride || input.value.trim();
  const normalized = raw.toUpperCase().match(/^[A-Z]{1,6}\s*\d{3}[A-Z-]*$/)?.[0].replace(/([A-Z])(?=\d)/, '$1 ').replace(/\s+/, ' ');
  const course = data.courses.find(item => item.code === normalized) || data.courses.find(item => `${item.code} — ${item.title}`.toLowerCase() === raw.toLowerCase());
  if (!course) { $('#plannerEntryMessage').textContent = 'Choose a course code from the catalog list.'; return; }
  if (plan.courses.some(item => item.code === course.code)) { $('#plannerEntryMessage').textContent = `${course.code} is already in your plan.`; return; }
  const term = normalizeTerm(termOverride || $('#plannerCourseTerm').value);
  if (!canPlaceCourse(course.code, term)) return;
  const status = codeOverride ? 'planned' : $('#plannerCourseStatus').value;
  if (courseAvailability(course.code, term) === 'unavailable' && status !== 'planned') { $('#plannerEntryMessage').textContent = 'Future offerings can only be added as planned.'; return; }
  plan.courses.push({ code: course.code, status, term, ...(courseAvailability(course.code, term) === 'unavailable' ? { tentativeTermCode: semesterCode(term) } : {}) });
  input.value = '';
  $('#plannerEntryMessage').textContent = `${course.code} added.${courseAvailability(course.code, term) === 'unavailable' ? ' This future offering is tentative until the schedule is published.' : ''}`;
  savePlan();
  renderPlanner();
}

function bindPlannerResultEvents() {
  $$('[data-academic-year]').forEach(select => select.addEventListener('change', () => {
    const year = Number(select.value);
    if (!Number.isInteger(year) || year < 2020 || year > 2039) return;
    plan.termDates = { ...plan.termDates, [select.dataset.academicYear]: `${year}40`, [select.dataset.springTerm]: `${year + 1}20` };
    savePlan(); renderPlanner(); loadTermSchedules();
  }));
  $$('[data-remove-major]').forEach(button => button.addEventListener('click', () => { plan.majors = plan.majors.filter(id => id !== button.dataset.removeMajor); savePlan(); renderPlanner(); }));
  $$('[data-remove-minor]').forEach(button => button.addEventListener('click', () => { plan.minors = plan.minors.filter(slug => slug !== button.dataset.removeMinor); savePlan(); renderPlanner(); }));
  $$('[data-action="remove-course"]').forEach(button => button.addEventListener('click', () => {
    plan.courses = plan.courses.filter(item => item.code !== button.dataset.code); savePlan(); renderPlanner();
  }));
  $$('[data-action="toggle-status"]').forEach(button => button.addEventListener('click', () => {
    const item = plan.courses.find(course => course.code === button.dataset.code);
    item.status = item.status === 'completed' ? 'current' : item.status === 'current' ? 'planned' : 'completed'; savePlan(); renderPlanner();
  }));
  $$('[data-action="move-term"]').forEach(select => select.addEventListener('change', () => {
    const item = plan.courses.find(course => course.code === select.dataset.code);
    if (item) { const term = normalizeTerm(select.value); if (canPlaceCourse(item.code, term)) { if (courseAvailability(item.code, term) === 'unavailable' && item.status !== 'planned') { $('#plannerEntryMessage').textContent = 'Only planned courses can be moved to an unpublished semester.'; } else { item.term = term; if (courseAvailability(item.code, term) === 'unavailable') item.tentativeTermCode = semesterCode(term); else delete item.tentativeTermCode; savePlan(); } } renderPlanner(); }
  }));
  $$('.semester-course').forEach(card => card.addEventListener('dragstart', event => {
    event.dataTransfer.setData('text/plain', card.dataset.code);
    event.dataTransfer.effectAllowed = 'move';
  }));
  $$('.semester-dropzone').forEach(zone => {
    zone.addEventListener('dragover', event => { event.preventDefault(); zone.classList.add('drag-over'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
    zone.addEventListener('drop', event => {
      event.preventDefault();
      const item = plan.courses.find(course => course.code === event.dataTransfer.getData('text/plain'));
      if (item) { const term = normalizeTerm(zone.dataset.term); if (canPlaceCourse(item.code, term)) { if (courseAvailability(item.code, term) === 'unavailable' && item.status !== 'planned') { $('#plannerEntryMessage').textContent = 'Only planned courses can be moved to an unpublished semester.'; } else { item.term = term; if (courseAvailability(item.code, term) === 'unavailable') item.tentativeTermCode = semesterCode(term); else delete item.tentativeTermCode; savePlan(); } } renderPlanner(); }
    });
  });
  $$('.quick-add').forEach(button => button.addEventListener('click', event => { event.stopPropagation(); addCourseFromInput(button.dataset.addCode); }));
  $$('.recommendation-card').forEach(card => {
    card.addEventListener('click', () => openCourse(card.dataset.code));
    card.addEventListener('keydown', event => { if (event.target === card && ['Enter', ' '].includes(event.key)) { event.preventDefault(); openCourse(card.dataset.code); } });
  });
  $$('.progress-card').forEach(card => card.addEventListener('click', () => {
    $('#globalSearch').value = '';
    $('#courseSearch').value = '';
    $('#geFilter').value = card.dataset.geId;
    $('#programFilter').value = '';
    $('#explicitOnly').checked = false;
    visibleLimit = 30;
    renderCourses();
    switchView('courses');
    document.querySelector('#coursesView .results')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
  const openProgramAudit = card => { switchView('programs'); renderProgram(card.dataset.program, card.dataset.kind, card.dataset.track); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  $$('.program-progress-card').forEach(card => {
    card.addEventListener('click', event => { if (!event.target.closest('button, summary, a')) openProgramAudit(card); });
    card.addEventListener('keydown', event => { if (event.target === card && ['Enter', ' '].includes(event.key)) { event.preventDefault(); openProgramAudit(card); } });
  });
  $$('.view-program-button').forEach(button => button.addEventListener('click', () => openProgramAudit(button.closest('.program-progress-card'))));
}

// A laboratory mentioned in a science course is a useful lead, but does not
// by itself prove that a particular section satisfies the lab GE requirement.
function possibleLabCourse(course, schedule) {
  const mentionsLab = /\b(?:lab|laboratory|laboratories)\b/i.test(course.description) && !/\bnon[- ]lab science\b/i.test(course.description);
  if (!schedule) return labScheduleCandidates.has(course.code) || (course.ge.some(tag => tag.id === 'SCI') && mentionsLab);
  return schedule.sections.some(section => {
    if (section.code !== course.code || !section.attributes.includes('Science Divisional GE') || section.attributes.some(attribute => /non[- ]lab science/i.test(attribute))) return false;
    const meetings = new Set((section.meetings || []).filter(meeting => meeting.start && meeting.end && meeting.days?.length).map(meeting => JSON.stringify([meeting.days, meeting.start, meeting.end])));
    return meetings.size > 1;
  });
}

async function loadLabScheduleCandidates() {
  if (labSchedulesLoading) return labSchedulesLoading;
  const codes = [...$('#courseSemester').options].map(option => option.value).filter(Boolean);
  if (!codes.length) return;
  labSchedulesLoading = (async () => {
    const schedules = await Promise.all(codes.map(loadScheduleForCode));
    const byCode = new Map(data.courses.map(course => [course.code, course]));
    for (const schedule of schedules.filter(Boolean)) {
      for (const section of schedule.sections) {
        const course = byCode.get(section.code);
        if (course && !labScheduleCandidates.has(course.code) && possibleLabCourse(course, { sections: [section] })) labScheduleCandidates.add(course.code);
      }
    }
    if ($('#geFilter').value === 'LAB' && !$('#courseSemester').value) renderCourses();
    if (schedules.some(schedule => !schedule)) labSchedulesLoading = null;
  })();
  return labSchedulesLoading;
}

// Banner designations belong to sections in a particular term, not to every
// offering of the course. Keep these separate from catalog-level estimates.
const BANNER_GE = { FA: 'Fine Arts Divisional GE', SCI: 'Science Divisional GE', SS: 'Social Science Divisional GE', HU: 'Humanities Divisional GE', I: 'Interdivisional GE', FL: 'Foreign Language GE', P: 'Power and Justice GE', Q: 'Quantitative Reasoning GE', R: 'Oral Communication GE', W: 'Writing Competency GE', W101: 'Writing Workshop/GE' };
function bannerCourseAttributes(course, schedule) {
  if (!schedule) return [];
  return [...new Set(schedule.sections.filter(section => section.code === course.code).flatMap(section => section.attributes))];
}

function filteredCourses() {
  const query = ($('#courseSearch').value || $('#globalSearch').value).trim().toLowerCase(), ge = $('#geFilter').value, program = $('#programFilter').value, explicit = $('#explicitOnly').checked;
  const semester = $('#courseSemester').value;
  const schedule = schedulesByTerm.get(semester);
  return data.courses.filter(course => {
    const haystack = `${course.code} ${course.title} ${course.description} ${course.subjectName}`.toLowerCase();
    const queryMatch = !query || haystack.includes(query) || course.programReferences.some(reference => `${reference.program} ${reference.section}`.toLowerCase().includes(query));
    const catalogMatch = semester && BANNER_GE[ge] ? bannerCourseAttributes(course, schedule).includes(BANNER_GE[ge]) : course.ge.some(tag => tag.id === ge && (!explicit || ['explicit', 'conditional'].includes(tag.confidence)));
    const eligibleLabSection = !semester || (schedule && possibleLabCourse(course, schedule));
    const geMatch = !ge || (catalogMatch && (ge !== 'LAB' || eligibleLabSection)) || (ge === 'LAB' && !explicit && (!semester || schedule) && possibleLabCourse(course, schedule));
    const programMatch = !program || course.programReferences.some(reference => reference.slug === program);
    const evidenceMatch = !explicit || Boolean(ge) || course.ge.some(tag => ['explicit', 'conditional'].includes(tag.confidence)) || Boolean(program);
    return queryMatch && geMatch && programMatch && evidenceMatch && courseMatchesSchedule(course, semester, schedule);
  });
}

function renderCourses() {
  const courses = filteredCourses();
  const labFilter = $('#geFilter').value === 'LAB';
  const schedule = schedulesByTerm.get($('#courseSemester').value);
  $('#resultCount').textContent = `${courses.length.toLocaleString()} matches`;
  const labNote = labFilter ? '<p>For a selected semester, possible labs have Science Divisional GE and at least two distinct meeting times, without a Non-lab Science GE designation. Catalog-confirmed labs are explicitly identified in the catalog. Check your section in Banner.</p>' : schedule ? '<p>Semester GE filters use Banner section attributes. A designation may apply to only some sections; check Banner before registering.</p>' : '';
  $('#courseResults').innerHTML = labNote + (courses.slice(0, visibleLimit).map(course => `<article class="course-card" data-code="${course.code}" role="button" tabindex="0" aria-label="View ${course.code} ${escapeHtml(course.title)}">
    <div class="course-code">${course.code}</div><div><h3>${escapeHtml(course.title)}</h3><p>${escapeHtml(course.description.slice(0, 180))}${course.description.length > 180 ? '…' : ''}</p>
    <div class="tag-row">${labFilter && course.ge.some(tag => tag.id === 'LAB' && tag.confidence === 'explicit') ? '<span class="tag explicit">Lab GE confirmed in catalog · check section</span>' : labFilter && possibleLabCourse(course, schedule) ? (schedule ? '<span class="tag inferred">Science lab · check section</span>' : '<span class="tag inferred">Possible science lab · select a semester</span>') : ''}${schedule ? bannerCourseAttributes(course, schedule).filter(attribute => Object.values(BANNER_GE).includes(attribute) || attribute === 'Non-lab Science GE').map(attribute => `<span class="tag explicit">${escapeHtml(attribute)} · some sections</span>`).join('') : course.ge.slice(0, 5).map(tag => `<span class="tag ${tag.confidence}">${escapeHtml(tag.label)}</span>`).join('')}${course.programReferences.length ? `<span class="tag">${course.programReferences.length} program ${course.programReferences.length === 1 ? 'match' : 'matches'}</span>` : ''}</div></div>
    <span class="credits">${escapeHtml(course.credits)}</span></article>`).join('') || ($('#courseSemester').value && !schedulesByTerm.has($('#courseSemester').value) ? '<p>The selected semester schedule is loading or unavailable.</p>' : '<p>No courses match those filters.</p>'));
  $('#showMore').hidden = courses.length <= visibleLimit;
  $$('.course-card').forEach(card => {
    card.addEventListener('click', () => openCourse(card.dataset.code));
    card.addEventListener('keydown', event => { if (['Enter', ' '].includes(event.key)) { event.preventDefault(); openCourse(card.dataset.code); } });
  });
}

function openCourse(code) {
  const course = data.courses.find(item => item.code === code); if (!course) return;
  const alreadyAdded = plan.courses.some(item => item.code === course.code);
  $('#courseDialogBody').innerHTML = `<span class="dialog-code">${course.code} · ${escapeHtml(course.credits)}</span><h2 class="dialog-title">${escapeHtml(course.title)}</h2><p class="dialog-copy">${escapeHtml(course.description)}</p>
  ${course.details ? `<p class="dialog-copy"><strong>Catalog details</strong><br>${escapeHtml(course.details).replace(/\n/g, '<br>')}</p>` : ''}
  <h3>What it may fulfill</h3><div class="fulfillment-list">${course.ge.length ? course.ge.map(tag => `<div class="fulfillment"><strong>${escapeHtml(tag.label)}</strong><small>${escapeHtml(tag.evidence)} · ${tag.confidence}</small></div>`).join('') : '<p>No GE mapping was found in the catalog text.</p>'}</div>
  <h3>Referenced by program requirements</h3>${course.programReferences.length ? `<ul class="program-links">${course.programReferences.map(reference => `<li><strong>${escapeHtml(reference.program)}</strong><br>${escapeHtml(reference.section)}</li>`).join('')}</ul>` : '<p>No direct program reference was found. Broad elective rules may still apply.</p>'}
  <div class="dialog-actions"><button id="dialogAddCourse" class="primary-button" ${alreadyAdded ? 'disabled' : ''}>${alreadyAdded ? 'Already in plan' : 'Add to my plan'}</button><a href="${course.sourceUrl}" target="_blank" rel="noreferrer">${course.scheduleOnly ? 'Open Banner class search' : 'Open official catalog page'} ↗</a></div>`;
  $('#courseDialog').showModal();
  $('#dialogAddCourse').addEventListener('click', () => { addCourseFromInput(course.code); $('#courseDialog').close(); });
}

function programAuditRule(rule, pool) {
  if (/\bprerequisites?\b/i.test(rule)) return { state: 'review', detail: 'Prerequisite guidance; check placement and course history.' };
  const selected = new Map(plan.courses.map(item => [item.code, item]));
  const statusFor = codes => {
    const items = codes.map(code => selected.get(code)).filter(Boolean);
    if (!items.length) return 'needed';
    if (items.every(item => item.status === 'completed')) return 'met';
    return 'scheduled';
  };
  const codes = [...new Set([...rule.matchAll(/\b[A-Z]{2,6}\s+\d{3}[A-Z]?\b/g)].map(match => match[0]).filter(code => pool.includes(code)))];
  if (codes.length) {
    const alternatives = /\b(?:or|either|one of|selected from)\b/i.test(rule);
    const chosen = codes.filter(code => selected.has(code));
    const satisfied = alternatives ? chosen.length > 0 : chosen.length === codes.length;
    return { state: satisfied ? statusFor(chosen) : chosen.length ? 'scheduled' : 'needed', detail: `${chosen.length} of ${alternatives ? 1 : codes.length} named ${alternatives ? 'option' : 'course(s)'} in plan` };
  }
  const numberLookup = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const levelMatch = rule.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b[^.]{0,55}?\b([1-4])00[- ]level/i);
  if (levelMatch) {
    const needed = Number(levelMatch[1]) || numberLookup[levelMatch[1].toLowerCase()];
    const eligible = pool.filter(code => code.split(' ')[1]?.startsWith(levelMatch[2]));
    const chosen = eligible.filter(code => selected.has(code));
    const completed = chosen.filter(code => selected.get(code).status === 'completed').length;
    const state = completed >= needed ? 'met' : chosen.length >= needed ? 'scheduled' : 'needed';
    return { state, detail: `${completed} completed · ${chosen.length - completed} scheduled · ${Math.max(0, needed - chosen.length)} still needed` };
  }
  return { state: 'review', detail: 'Requires catalog/advisor review' };
}

function programAuditContext(program, preferredKind, trackId) {
  const selectedMajor = selectedMajors().find(item => item.program.slug === program.slug);
  const selectedMinor = selectedMinors().find(item => item.slug === program.slug);
  let kind = preferredKind;
  if (!kind) kind = selectedMajor ? 'major' : selectedMinor ? 'minor' : program.kinds.includes('major') ? 'major' : 'minor';
  let track = null;
  if (kind === 'major') track = program.majorTracks.find(item => item.id === trackId) || selectedMajor?.track || program.majorTracks[0];
  const pool = kind === 'major' ? track?.courses || [] : program.minorCourses || [];
  const text = kind === 'major' ? track?.text || program.requirementsText : program.minorText || program.requirementsText;
  const requiredCount = kind === 'major' ? track?.requiredCourseCount : program.minorRequiredCourseCount;
  const courseTarget = programTarget(kind, program, track, programCourseGroups(kind, program, track).length);
  return { kind, track, pool, text, requiredCount, courseTarget };
}

function renderProgram(slug, preferredKind, trackId) {
  const program = data.programs.find(item => item.slug === slug); if (!program) return;
  const context = programAuditContext(program, preferredKind, trackId);
  $('#programSelect').value = slug;
  const modes = [
    ...program.majorTracks.map(track => ({ kind: 'major', id: track.id, label: track.label === 'Major' ? 'Major' : track.label })),
    ...(program.kinds.includes('minor') ? [{ kind: 'minor', id: '', label: 'Minor' }] : [])
  ];
  $('#programSummary').innerHTML = `<div>${program.kinds.map(kind => `<span class="program-chip">${kind}</span>`).join('')}</div><p class="program-meta">Choose a program version to see how your saved plan maps to its current catalog rules.</p><div class="program-mode-list">${modes.map(mode => `<button class="program-mode ${context.kind === mode.kind && (mode.kind === 'minor' || context.track?.id === mode.id) ? 'active' : ''}" data-program-mode="${mode.kind}" data-track-id="${escapeHtml(mode.id)}">${escapeHtml(mode.label)}</button>`).join('')}</div>${program.catalogOnlyReferences?.length ? `<p class="program-meta"><b>Not in the current course index:</b> ${escapeHtml(program.catalogOnlyReferences.join(', '))}</p>` : ''}`;

  const selectedItems = plan.courses.filter(item => context.pool.includes(item.code)).map(item => ({ ...item, course: data.courses.find(course => course.code === item.code) })).filter(item => item.course);
  const counts = { completed: 0, current: 0, planned: 0 };
  selectedItems.forEach(item => { counts[item.status] += 1; });
  const remainingCount = Math.max(0, context.courseTarget - selectedItems.length);
  const rules = requirementHighlights(context.text).map(rule => ({ rule, ...programAuditRule(rule, context.pool) }));
  const ruleList = rules.length ? rules.map(item => `<li class="audit-rule ${item.state}"><span>${item.state === 'met' ? '✓' : item.state === 'scheduled' ? '◐' : item.state === 'needed' ? '○' : '?'}</span><div><b>${escapeHtml(item.rule)}</b><small>${escapeHtml(item.detail)}</small></div></li>`).join('') : '<li class="audit-rule review"><span>?</span><div><b>No machine-readable rule summary was available.</b><small>Use the official wording below and confirm with your advisor.</small></div></li>';
  const checklistOrder = { completed: 0, current: 1, planned: 2, unplanned: 3 };
  const { choices, superseded } = auditCourseChoices(context.kind, program, context.track);
  const choiceByCode = new Map(choices.flatMap(group => group.map(code => [code, group])));
  const courseChecklist = context.pool.filter(code => !superseded.has(code)).map(code => {
    const course = data.courses.find(item => item.code === code);
    if (!course) return null;
    const selectedItem = plan.courses.find(item => item.code === code);
    const state = selectedItem?.status || 'unplanned';
    const icon = state === 'completed' ? '✓' : state === 'current' ? '◐' : state === 'planned' ? '◆' : '□';
    const prerequisiteOnly = context.kind === 'minor' && program.slug === 'machine-learning' && ['MATH 130', 'MATH 135'].includes(code);
    const label = state === 'completed' ? 'Completed' : state === 'current' ? 'In progress' : state === 'planned' ? 'Planned' : prerequisiteOnly ? 'Possible prerequisite' : 'Not scheduled';
    return { course, state, icon, label };
  }).filter(Boolean).sort((a, b) => checklistOrder[a.state] - checklistOrder[b.state] || a.course.code.localeCompare(b.course.code, undefined, { numeric: true }));
  const renderAuditItem = item => `<li class="program-course-item ${item.state}"><span class="course-check-icon">${item.icon}</span><button data-audit-course="${item.course.code}"><b>${item.course.code}</b><span>${escapeHtml(item.course.title)}</span></button><small>${item.label}</small>${item.state === 'unplanned' ? `<button class="audit-add" data-add-code="${item.course.code}">+ Add</button>` : ''}</li>`;
  const renderedChoices = new Set();
  const checklistHtml = courseChecklist.map(item => {
    const group = choiceByCode.get(item.course.code);
    if (!group) return renderAuditItem(item);
    const key = group.join('|');
    if (renderedChoices.has(key)) return '';
    renderedChoices.add(key);
    const options = courseChecklist.filter(option => group.includes(option.course.code));
    const selectedOption = options.find(option => option.state !== 'unplanned');
    return `<li class="audit-choice-group"><strong>Catalog alternatives</strong><small>${selectedOption ? `${escapeHtml(selectedOption.course.code)} is ${escapeHtml(selectedOption.label.toLowerCase())}; review the catalog for any additional category rules.` : 'Review these alternatives and their catalog rules.'}</small><ul>${options.map(renderAuditItem).join('')}</ul></li>`;
  }).join('');
  const checklistTarget = context.courseTarget || context.pool.length || 1;
  const checklistPercent = Math.min(100, Math.round((selectedItems.length / checklistTarget) * 100));
  const title = context.kind === 'major' && context.track?.label !== 'Major' ? `${program.name} — ${context.track.label}` : `${program.name} ${context.kind}`;
  $('#programDetail').innerHTML = `<div class="audit-heading"><p class="eyebrow">Personalized program audit</p><h2>${escapeHtml(title)}</h2><div class="audit-course-total"><strong>${context.courseTarget}</strong><span>${context.requiredCount ? 'catalog-required courses' : 'estimated required courses'}</span></div><p><b>${counts.completed} completed</b> · ${counts.current} in progress · ${counts.planned} planned · ${remainingCount} course slot${remainingCount === 1 ? '' : 's'} not yet planned</p></div>
    <section class="audit-section"><h3>Requirement checklist</h3><ul class="audit-rules">${ruleList}</ul></section>
    <section class="audit-section program-course-checklist"><div class="course-checklist-heading"><div><h3>Course checklist</h3><p>Every current course named or included by a catalog rule is shown here. Some entries are alternatives, electives, or prerequisite pathways—not classes every student must take.</p></div><b>${checklistPercent}% planned</b></div><div class="mini-progress"><span style="width:${checklistPercent}%"></span></div><div class="checklist-legend"><span class="completed">✓ Completed</span><span class="current">◐ In progress</span><span class="planned">◆ Planned</span><span class="unplanned">□ Not scheduled</span></div><ul>${checklistHtml || '<li class="empty-audit">No current course codes were identified for this program.</li>'}</ul></section>
    <details class="official-requirements"><summary>Read complete catalog wording</summary><pre>${escapeHtml(context.text || 'No dedicated requirements text was published on this catalog page.')}</pre></details><a href="${program.sourceUrl}" target="_blank" rel="noreferrer">Open official requirements ↗</a>`;
  $$('.program-mode').forEach(button => button.addEventListener('click', () => renderProgram(program.slug, button.dataset.programMode, button.dataset.trackId)));
  $$('[data-audit-course]').forEach(button => button.addEventListener('click', () => openCourse(button.dataset.auditCourse)));
  $$('.audit-add').forEach(button => button.addEventListener('click', event => { event.stopPropagation(); addCourseFromInput(button.dataset.addCode); renderProgram(program.slug, context.kind, context.track?.id); }));
}

function renderGe() {
  const cards = items => items.map(requirement => `<article class="requirement"><strong>${requirement.count}</strong><div><span>${escapeHtml(requirement.label)}</span>${requirement.note ? `<small>${escapeHtml(requirement.note)}</small>` : ''}</div></article>`).join('');
  $('#geSummary').innerHTML = cards(data.generalEducation.summary); $('#geOverlays').innerHTML = cards(data.generalEducation.overlays);
  $('#geRules').innerHTML = data.generalEducation.rules.map(rule => `<li>${escapeHtml(rule)}</li>`).join(''); $('#geSource').href = data.generalEducation.sourceUrl;
}

function electiveData(filters = {}) {
  const term = filters.term || (typeof document !== 'undefined' ? $('#electiveTerm')?.value : '') || SEMESTERS[0].id;
  const subject = filters.subject ?? (typeof document !== 'undefined' ? $('#electiveSubject')?.value : '');
  const level = filters.level ?? (typeof document !== 'undefined' ? $('#electiveLevel')?.value : '');
  const readyOnly = filters.readyOnly ?? (typeof document !== 'undefined' ? Boolean($('#electiveReady')?.checked) : true);
  const selectedCodes = new Set(plan.courses.map(item => item.code));
  const majors = selectedMajors();
  const minors = selectedMinors();
  const unmetGe = new Set(geProgress().filter(requirement => !requirement.planComplete).map(requirement => requirement.id));
  return data.courses.filter(course => !selectedCodes.has(course.code) && (!subject || course.subject === subject) && (!level || course.number.startsWith(level))).map(course => {
    const prerequisite = prerequisiteStatus(course, term);
    if (readyOnly && !['none', 'met'].includes(prerequisite.state)) return null;
    const benefits = [];
    for (const { program, track } of majors) if (programCourses('major', program, track).includes(course.code)) benefits.push({ label: track.label === 'Major' ? program.name : `${program.name} — ${track.label}`, type: 'major' });
    for (const minor of minors) if (programCourses('minor', minor).includes(course.code)) benefits.push({ label: minor.name, type: 'minor' });
    for (const tag of course.ge.filter(item => unmetGe.has(item.id))) benefits.push({ label: tag.label, type: tag.confidence });
    const readinessScore = prerequisite.state === 'none' ? 2 : prerequisite.state === 'met' ? 1 : 0;
    return { course, prerequisite, benefits, score: benefits.filter(item => ['major', 'minor'].includes(item.type)).length * 20 + benefits.length * 4 + readinessScore };
  }).filter(Boolean).sort((a, b) => b.score - a.score || a.course.code.localeCompare(b.course.code, undefined, { numeric: true }));
}

function renderElectives() {
  if (!data || !$('#electiveResults')) return;
  const electives = electiveData();
  const term = $('#electiveTerm').value || SEMESTERS[0].id;
  $('#electiveCount').textContent = `${electives.length.toLocaleString()} options`;
  $('#electiveResults').innerHTML = electives.slice(0, 120).map(({ course, prerequisite, benefits }) => `<article class="elective-card" data-code="${course.code}" role="button" tabindex="0" aria-label="View ${course.code} ${escapeHtml(course.title)}">
    <div class="elective-card-top"><div><span>${course.code}</span><h3>${escapeHtml(course.title)}</h3></div><button class="elective-add" data-add-code="${course.code}">+ Add</button></div>
    <p>${escapeHtml(course.description.slice(0, 155))}${course.description.length > 155 ? '…' : ''}</p>
    <div class="tag-row">${benefits.slice(0, 5).map(item => `<span class="tag ${item.type}">${escapeHtml(item.label)}</span>`).join('') || '<span class="tag inferred">Open elective</span>'}</div>
    <small class="elective-readiness ${prerequisite.state}">${prerequisite.state === 'none' ? 'No prerequisite listed' : prerequisite.state === 'met' ? 'Listed prerequisite appears planned beforehand' : prerequisite.state === 'missing' ? `Potential prerequisite gap: ${escapeHtml(prerequisite.missing.join(', '))}` : 'Permission, placement, or prerequisite needs review'}</small>
  </article>`).join('') || '<div class="empty-plan"><strong>No electives match these filters.</strong><span>Try another subject, level, or turn off the prerequisite-ready filter.</span></div>';
  $$('.elective-card').forEach(card => {
    card.addEventListener('click', event => { if (!event.target.closest('button')) openCourse(card.dataset.code); });
    card.addEventListener('keydown', event => { if (event.target === card && ['Enter', ' '].includes(event.key)) { event.preventDefault(); openCourse(card.dataset.code); } });
  });
  $$('.elective-add').forEach(button => button.addEventListener('click', event => { event.stopPropagation(); addCourseFromInput(button.dataset.addCode, term); }));
}

function switchView(view) {
  $$('.tab').forEach(tab => {
    const active = tab.dataset.view === view;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  });
  $$('.view').forEach(section => {
    const active = section.id === `${view}View`;
    section.classList.toggle('active', active);
    section.setAttribute('aria-hidden', String(!active));
  });
}

function feedbackIssueUrl(type, message) {
  const cleanType = String(type || 'Other feedback').trim();
  const cleanMessage = String(message || '').trim();
  const shortMessage = cleanMessage.length > 72 ? `${cleanMessage.slice(0, 69)}…` : cleanMessage;
  const params = new URLSearchParams({
    title: `[Feedback] ${cleanType}${shortMessage ? `: ${shortMessage}` : ''}`,
    body: `### Feedback type\n${cleanType}\n\n### Message\n${cleanMessage}\n\n### Catalog\n2026–2027\n\n---\nSubmitted from Denison Pathways.`
  });
  return `https://github.com/HallisW7/denison-pathways/issues/new?${params.toString()}`;
}

function bindEvents() {
  $('#plannerCourseTerm').addEventListener('change', () => { renderPlanner(); });
  $('#calendarTerm').addEventListener('change', async event => {
    const term = $('#plannerCourseTerm').value;
    const code = event.target.value;
    const schedule = await loadScheduleForCode(code);
    if ($('#plannerCourseTerm').value !== term || $('#calendarTerm').value !== code) return;
    const existing = plan.courses.filter(item => item.term === term);
    if (!schedule && existing.length) {
      window.alert('Cannot change this slot while its courses cannot be verified for the selected semester. Move or remove those courses first.');
      renderPlanner(); return;
    }
    const incompatible = schedule && existing.filter(item => !schedule.sections.some(section => section.code === item.code));
    if (incompatible && incompatible.length) {
      window.alert(`Cannot change this slot: ${incompatible.map(item => item.code).join(', ')} ${incompatible.length === 1 ? 'is' : 'are'} not listed in that semester. Move or remove those courses first.`);
      renderPlanner(); return;
    }
    plan.termDates = { ...plan.termDates, [term]: code };
    savePlan(); renderPlanner(); loadTermSchedules();
  });
  $('#scheduleSearch').addEventListener('input', () => { scheduleLimit = 30; renderSchedule(); });
  $('#scheduleMore').addEventListener('click', () => { scheduleLimit += 30; renderSchedule(); });
  $$('.tab').forEach(tab => tab.addEventListener('click', () => {
    switchView(tab.dataset.view);
    if (tab.dataset.view === 'electives') renderElectives();
    if (tab.dataset.view === 'recommended') renderRecommendedPlan(false);
    if (tab.dataset.view === 'compare') renderMajorComparison();
  }));
  $$('.tabs').forEach(tablist => tablist.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const tabs = $$('.tab');
    const current = tabs.indexOf(document.activeElement);
    if (current < 0) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    tabs[next].focus(); tabs[next].click();
  }));
  $('#globalSearch').addEventListener('input', () => { $('#courseSearch').value = $('#globalSearch').value; visibleLimit = 30; renderCourses(); if ($('#globalSearch').value.trim()) switchView('courses'); });
  $('#courseSearch').addEventListener('input', () => { $('#globalSearch').value = $('#courseSearch').value; visibleLimit = 30; renderCourses(); });
  $('#courseSemester').addEventListener('change', async event => {
    const code = event.target.value;
    visibleLimit = 30;
    if (!code) { $('#courseSemesterStatus').textContent = 'Showing all current catalog courses.'; renderCourses(); if ($('#geFilter').value === 'LAB') loadLabScheduleCandidates(); return; }
    $('#courseSemesterStatus').textContent = 'Loading semester schedule…';
    renderCourses();
    const schedule = await loadScheduleForCode(code);
    if ($('#courseSemester').value !== code) return;
    $('#courseSemesterStatus').textContent = schedule ? `Showing courses offered in ${schedule.term.replace(/\s*\(View Only\)/i, '')}, including schedule-only courses. Check Banner for section-specific attributes.` : 'Schedule could not be loaded. Please try again later.';
    renderCourses();
  });
  ['geFilter', 'programFilter', 'explicitOnly'].forEach(id => $('#' + id).addEventListener('change', () => { visibleLimit = 30; renderCourses(); if ($('#geFilter').value === 'LAB' && !$('#courseSemester').value) loadLabScheduleCandidates(); }));
  $('#programSelect').addEventListener('change', event => renderProgram(event.target.value));
  $('#clearFilters').addEventListener('click', () => { $('#globalSearch').value = ''; $('#courseSearch').value = ''; $('#courseSemester').value = ''; $('#courseSemesterStatus').textContent = 'Showing all current catalog courses.'; $('#geFilter').value = ''; $('#programFilter').value = ''; $('#explicitOnly').checked = false; visibleLimit = 30; renderCourses(); });
  $('#showMore').addEventListener('click', () => { visibleLimit += 30; renderCourses(); });
  ['electiveTerm', 'electiveSubject', 'electiveLevel', 'electiveReady'].forEach(id => $('#' + id).addEventListener('change', renderElectives));
  $('#generateRecommendedPlan').addEventListener('click', () => renderRecommendedPlan(true));
  $('#resetRecommendedPlan').addEventListener('click', () => {
    $('#recommendedLoad').value = '4';
    $('#studyAbroadTerm').value = '';
    recommendedDraft = recommendedDraft.filter(entry => entry.type === 'existing');
    recommendationCleared = true;
    renderRecommendedPlan();
  });
  $('#recommendedLoad').addEventListener('change', () => renderRecommendedPlan(true));
  $('#studyAbroadTerm').addEventListener('change', () => renderRecommendedPlan(true));
  ['studyAbroadDialogTerm', 'studyAbroadRegion', 'studyAbroadFocus'].forEach(id => $('#' + id).addEventListener('change', renderStudyAbroadRecommendations));
  $('#applyStudyAbroadChoice').addEventListener('click', () => {
    $('#studyAbroadTerm').value = $('#studyAbroadDialogTerm').value;
    renderRecommendedPlan(true);
    $('#studyAbroadDialog').close();
    document.querySelector(`[data-study-abroad-term="${$('#studyAbroadTerm').value}"]`)?.focus();
  });
  $('#closeStudyAbroadDialog').addEventListener('click', () => $('#studyAbroadDialog').close());
  $('#studyAbroadDialog').addEventListener('click', event => { if (event.target === $('#studyAbroadDialog')) $('#studyAbroadDialog').close(); });
  $('#applyRecommendedPlan').addEventListener('click', () => {
    const additions = recommendedDraft.filter(entry => entry.course && !plan.courses.some(item => item.code === entry.course.code)).map(entry => ({ code: entry.course.code, status: 'planned', term: entry.term }));
    const invalid = additions.find(item => courseAvailability(item.code, item.term) !== 'offered');
    if (invalid) { canPlaceCourse(invalid.code, invalid.term); $('#recommendedMessage').textContent = 'This draft contains courses whose semester offerings are not verified. Add verified courses individually in My plan.'; return; }
    plan.courses.push(...additions);
    savePlan();
    $('#plannerEntryMessage').textContent = `${additions.length} recommended course${additions.length === 1 ? '' : 's'} added to your plan.`;
    renderPlanner();
    switchView('planner');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  ['compareMajorA', 'compareMajorB'].forEach(id => $('#' + id).addEventListener('change', renderMajorComparison));
  const addMajor = () => {
    const id = $('#plannerMajor').value;
    if (!id) return;
    const slug = id.split('::')[0];
    plan.majors = [...plan.majors.filter(existing => existing.split('::')[0] !== slug), id];
    savePlan(); renderPlanner();
  };
  const addMinor = () => {
    const input = $('#plannerMinor');
    const value = input.value.trim();
    const match = data.programs.find(program => program.kinds.includes('minor') && program.name.toLowerCase() === value.toLowerCase());
    input.setCustomValidity(value && !match ? 'Choose a minor from the catalog suggestions.' : '');
    if (!match) { input.reportValidity(); return; }
    if (!plan.minors.includes(match.slug)) plan.minors.push(match.slug);
    savePlan(); renderPlanner();
  };
  $('#addMajor').addEventListener('click', addMajor);
  $('#plannerMajor').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); addMajor(); } });
  $('#plannerMinor').addEventListener('input', event => {
    const value = event.target.value.trim();
    const match = data.programs.find(program => program.kinds.includes('minor') && program.name.toLowerCase() === value.toLowerCase());
    event.target.setCustomValidity(value && !match ? 'Choose a minor from the catalog suggestions.' : '');
  });
  $('#addMinor').addEventListener('click', addMinor);
  $('#plannerMinor').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); addMinor(); } });
  $('#otherCredits').addEventListener('change', event => { plan.otherCredits = Math.max(0, Math.min(126, Number(event.target.value) || 0)); savePlan(); renderPlanner(); });
  $('#currentGpa').addEventListener('change', event => { const value = event.target.value; plan.gpa = value === '' ? '' : Math.max(0, Math.min(4, Number(value) || 0)); savePlan(); renderPlanner(); });
  $('#addPlannerCourse').addEventListener('click', () => addCourseFromInput());
  $('#printPlan').addEventListener('click', () => window.print());
  $('#plannerCourseInput').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); addCourseFromInput(); } });
  $('#resetPlan').addEventListener('click', () => { plan = { majors: [], minors: [], courses: [], otherCredits: 0, gpa: '', startYear: 2026 }; savePlan(); $('#plannerEntryMessage').textContent = 'Plan cleared.'; renderPlanner(); loadTermSchedules(); });
  $('#feedbackForm').addEventListener('submit', event => {
    event.preventDefault();
    const message = $('#feedbackMessage').value.trim();
    if (!message) {
      $('#feedbackStatus').textContent = 'Please enter a message before continuing.';
      $('#feedbackMessage').focus();
      return;
    }
    window.open(feedbackIssueUrl($('#feedbackType').value, message), '_blank', 'noopener,noreferrer');
    $('#feedbackStatus').textContent = 'Your GitHub feedback draft opened in a new tab. Review it, then choose “Submit new issue” to send it.';
  });
  $('.dialog-close').addEventListener('click', () => $('#courseDialog').close());
  $('#courseDialog').addEventListener('click', event => { if (event.target === $('#courseDialog')) $('#courseDialog').close(); });
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  init().catch(error => { $('#searchHint').textContent = 'Could not load catalog data.'; console.error(error); });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    setTestState(nextData, nextPlan) { data = nextData; plan = normalizePlanShape(nextPlan); },
    courseAvailability,
    courseMatchesSchedule,
    academicYearForTerms,
    explicitCatalogChoices,
    auditCourseChoices,
    availableCoursesForTerm,
    geProgress,
    recommendationData,
    prerequisiteStatus,
    supersededPrerequisiteCodes,
    courseCredits,
    programAuditRule,
    electiveData,
    inferredProgramCourseCount,
    programCourseGroups,
    buildRecommendedPlan,
    compareMajorTracks,
    studyAbroadGuidance,
    divisionAssignment,
    requirementHighlights,
    feedbackIssueUrl,
    normalizeTerm,
    SEMESTERS
  };
}
