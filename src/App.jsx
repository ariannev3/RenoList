import { useState, useEffect, useLayoutEffect, useRef, createContext, useContext } from "react";
import { createPortal, flushSync } from "react-dom";
import { supabase, isConfigured } from "./supabaseClient";
import { eq, merge3, planHeight, planLayout, parseRoute, routeHash } from "./board";
import {
  DndContext, DragOverlay, closestCenter, pointerWithin, rectIntersection,
  MouseSensor, TouchSensor, KeyboardSensor, useSensor, useSensors, useDroppable, useDraggable,
} from "@dnd-kit/core";
import {
  SortableContext, verticalListSortingStrategy, arrayMove, useSortable, sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

/* ------------------------------------------------------------------ */
/*  Renovation board — tasks & materials per room, shared via Supabase */
/* ------------------------------------------------------------------ */

const BOARD_ID = "main"; // the single shared board everyone reads/writes
const uid = () => Math.random().toString(36).slice(2, 9);

// One paint colour per room, from two families (mist blue and linen) in four
// strengths plus white to black, so any number of rooms still reads as one set.
// A room stores its index in this list: only ever add at the end. The values
// live in index.css (--mist-paint etc.) so each theme can mix its own shade:
//   paint = the room's surface            ink   = text on paint
//   bar   = finished work on paint        solid = ticks, bars and buttons on a board
const ROOM_COLORS = [
  "mist-mid", "linen-light", "mist-deep", "mist", "linen", "linen-mid",
  "grey", "white", "black", "mist-light", "slate", "linen-deep",
].map((key) => ({
  key, paint: `var(--${key}-paint)`, ink: `var(--${key}-ink)`, bar: `var(--${key}-bar)`, solid: `var(--${key}-solid)`,
}));
const colorAt = (i) => ROOM_COLORS[i % ROOM_COLORS.length];
// The first colour no room uses yet, so two rooms only share one after all of them are taken.
const freeColor = (rooms) => {
  const used = new Set(rooms.map((r, i) => (r.ci ?? i) % ROOM_COLORS.length));
  const free = ROOM_COLORS.findIndex((_, i) => !used.has(i));
  return free === -1 ? rooms.length % ROOM_COLORS.length : free;
};

/* ------------------------------ i18n -------------------------------- */
const LANG_KEY = "reno-lang";
const NAME_KEY = "reno-commenter-name";
const SIDEBAR_KEY = "reno-sidebar-width";
const SIDEBAR_MIN = 220;
const SIDEBAR_MAX = 420;
const SIDEBAR_DEFAULT = 280;
const TRANSLATIONS = {
  en: {
    dashboard: "Dashboard", settings: "Settings", rooms: "Rooms", newRoom: "New room",
    roomNamePlaceholder: "Room name…", wholeProject: "Whole project",
    overview: "Overview", wholeProjectTasks: "of all tasks complete",
    roomsCount: (n) => `${n} room${n === 1 ? "" : "s"} in this renovation`,
    tasksWord: "tasks", materialsWord: "materials", doneWord: "done", boughtWord: "bought",
    tasksColTitle: "Tasks", materialsColTitle: "Materials",
    addTaskPh: "Add a task…", addMaterialPh: "Add a material…", amount: "Amount", material: "Material",
    noTasksYet: "No tasks yet. Add the first job for this room.",
    noMaterialsYet: "Nothing on the shopping list yet.",
    subtaskBtn: "Subtask", addSubtaskPh: "Add a subtask…",
    tasksDone: "Tasks done", stillToDo: (n) => `${n} still to do`,
    materialsBought: "Materials bought", leftToBuy: (n) => `${n} left to buy`,
    taskProgress: "Task progress", ofRoomsTasks: "of this room's tasks",
    roomProgress: "Room progress",
    tasksLeft: (n) => n === 0 ? "All tasks done" : `${n} task${n === 1 ? "" : "s"} to do`,
    materialsLeft: (n) => n === 0 ? "Everything bought" : `${n} material${n === 1 ? "" : "s"} to buy`,
    noRoomsTitle: "No rooms yet", noRoomsBody: "Add a room to start tracking its tasks and materials.",
    addFirstRoom: "Add your first room",
    connecting: "Connecting…", live: "Live · shared board", offline: "Offline, not saving",
    settingsTitle: "Settings", settingsSubtitle: "Preferences for this device",
    languageLbl: "Language", languageSub: "Changes the text shown throughout the board on this device.",
    english: "English", dutch: "Nederlands",
    statusLbl: "Board status", statusSub: "Whether changes are syncing to the shared database.",
    planner: "Planner",
    bucketUnscheduled: "Unscheduled", bucketToday: "Today", bucketTomorrow: "Tomorrow", bucketLater: "Later",
    overdue: "Overdue", plannedFor: "Planned for", clearDate: "Clear", fixedAppt: "Fixed appointment", toLabel: "to", locale: "en-GB",
    loadFailedTitle: "Couldn't load your board", loadFailedBody: "Your rooms are safe, but they can't be reached right now. Check your connection and try again.", retry: "Try again",
    plannerEmptyPool: "All open tasks land here until you plan them.",
    plannerEmptyBucket: "Drag tasks here",
    statusTodo: "To do", statusInProgress: "In progress", statusOnHold: "On hold", statusDone: "Done",
    subtasksComplete: "Subtasks complete", commentsLbl: "Comments",
    addCommentPh: "Add a comment…", noComments: "No comments yet.",
    yourNameLbl: "Your name", yourNameSub: "Shown on comments you leave on tasks.",
    yourNamePh: "e.g. Alex", defaultCommenter: "You", subtasksLbl: "Subtasks",
    themeLbl: "Theme", themeAuto: "Auto", themeLight: "Light", themeDark: "Dark",
    themeSub: "Auto follows the light/dark setting of this device.",
    calendar: "Calendar", calMore: (n) => `+${n} more`, calTrayHint: "Drag a task onto a day.",
    calPhoneHint: "Tap a task to see it or change its date.", calEmpty: "Nothing planned this month.",
    upcoming: "Upcoming", openCalendar: "Open calendar", prevMonth: "Previous month", nextMonth: "Next month",
    openMenu: "Open menu", closeMenu: "Close menu",
    tasksEmpty: "No tasks yet", materialsEmpty: "No materials yet",
    undo: "Undo", deleted: (n) => `${n} deleted`, taskDone: (n) => `${n} is done`, taskAdded: (n) => `${n} added`, open: "Open",
    unsaved: "Not saved yet. Trying again.", retryNow: "Try now",
    shopping: "Shopping", toBuy: (n) => n === 0 ? "Everything bought" : `${n} left to buy`, boughtList: (n) => `Bought (${n})`,
    shoppingEmpty: "Materials you add to a room show up here.", inRoom: "Room",
    addTask: "Task", addTaskTitle: "New task", addTaskHint: "What needs doing?", add: "Add", cancel: "Cancel", when: "When",
    whenNone: "Not planned", weekend: "Weekend", nextWeek: "Next week", pickDay: "Which day?", otherDay: "Other day",
    dayOf: (n, m) => `Day ${n} of ${m}`, forToday: "Nothing planned for today.",
    roomMenu: "Room options", rename: "Rename", remove: "Delete", removeTask: "Delete task",
    removeRoomTitle: (n) => `Delete ${n}?`, removeRoomBody: (t, m) => `Its ${t} task${t === 1 ? "" : "s"} and ${m} material${m === 1 ? "" : "s"} go with it.`, removeRoom: "Delete room",
    askName: "What's your name? It shows with your comments.", saveName: "Save and post",
    markDone: "Mark as done", markOpen: "Mark as not done", editHint: "Click to edit", reorder: "Drag to reorder", close: "Close", send: "Post comment",
    changeColor: "Change room colour", skip: "Skip to content", resize: "Resize sidebar",
    colors: { "mist-mid": "Mid mist", "linen-light": "Light linen", "mist-deep": "Deep mist", mist: "Mist", linen: "Linen", "linen-mid": "Mid linen", grey: "Grey", white: "White", black: "Black", "mist-light": "Light mist", slate: "Slate", "linen-deep": "Deep linen" },
    ago: { now: "just now", m: "min", h: "h", d: "d" },
  },
  nl: {
    dashboard: "Dashboard", settings: "Instellingen", rooms: "Kamers", newRoom: "Nieuwe kamer",
    roomNamePlaceholder: "Kamernaam…", wholeProject: "Hele project",
    overview: "Overzicht", wholeProjectTasks: "van alle taken klaar",
    roomsCount: (n) => `${n} kamer${n === 1 ? "" : "s"} in deze verbouwing`,
    tasksWord: "taken", materialsWord: "materialen", doneWord: "klaar", boughtWord: "gekocht",
    tasksColTitle: "Taken", materialsColTitle: "Materialen",
    addTaskPh: "Taak toevoegen…", addMaterialPh: "Materiaal toevoegen…", amount: "Aantal", material: "Materiaal",
    noTasksYet: "Nog geen taken. Voeg de eerste klus voor deze kamer toe.",
    noMaterialsYet: "Nog niets op het boodschappenlijstje.",
    subtaskBtn: "Subtaak", addSubtaskPh: "Subtaak toevoegen…",
    tasksDone: "Taken klaar", stillToDo: (n) => `${n} nog te doen`,
    materialsBought: "Materialen gekocht", leftToBuy: (n) => `${n} nog te kopen`,
    taskProgress: "Taakvoortgang", ofRoomsTasks: "van de taken in deze kamer",
    roomProgress: "Voortgang kamer",
    tasksLeft: (n) => n === 0 ? "Alle taken klaar" : `${n} ${n === 1 ? "taak" : "taken"} te doen`,
    materialsLeft: (n) => n === 0 ? "Alles gekocht" : `${n} ${n === 1 ? "materiaal" : "materialen"} te kopen`,
    noRoomsTitle: "Nog geen kamers", noRoomsBody: "Voeg een kamer toe om taken en materialen bij te houden.",
    addFirstRoom: "Voeg je eerste kamer toe",
    connecting: "Verbinden…", live: "Live · gedeeld bord", offline: "Offline, wordt niet opgeslagen",
    settingsTitle: "Instellingen", settingsSubtitle: "Voorkeuren voor dit apparaat",
    languageLbl: "Taal", languageSub: "Wijzigt de tekst die op het bord wordt getoond op dit apparaat.",
    english: "English", dutch: "Nederlands",
    statusLbl: "Bordstatus", statusSub: "Of wijzigingen worden gesynchroniseerd met de gedeelde database.",
    planner: "Planning",
    bucketUnscheduled: "Nog niet gepland", bucketToday: "Vandaag", bucketTomorrow: "Morgen", bucketLater: "Later",
    overdue: "Te laat", plannedFor: "Gepland op", clearDate: "Wissen", fixedAppt: "Vaste afspraak", toLabel: "tot", locale: "nl-NL",
    loadFailedTitle: "Het bord kon niet worden geladen", loadFailedBody: "Je kamers zijn veilig, maar zijn nu niet bereikbaar. Controleer je verbinding en probeer het opnieuw.", retry: "Opnieuw proberen",
    plannerEmptyPool: "Alle openstaande taken komen hier terecht totdat je ze inplant.",
    plannerEmptyBucket: "Sleep taken hierheen",
    statusTodo: "Te doen", statusInProgress: "Bezig", statusOnHold: "Gepauzeerd", statusDone: "Klaar",
    subtasksComplete: "Subtaken voltooid", commentsLbl: "Reacties",
    addCommentPh: "Voeg een reactie toe…", noComments: "Nog geen reacties.",
    yourNameLbl: "Jouw naam", yourNameSub: "Zichtbaar bij reacties die je op taken achterlaat.",
    yourNamePh: "bijv. Alex", defaultCommenter: "Jij", subtasksLbl: "Subtaken",
    themeLbl: "Thema", themeAuto: "Auto", themeLight: "Licht", themeDark: "Donker",
    themeSub: "Auto volgt de licht/donker-instelling van dit apparaat.",
    calendar: "Agenda", calMore: (n) => `+${n} meer`, calTrayHint: "Sleep een taak naar een dag.",
    calPhoneHint: "Tik op een taak om hem te bekijken of de datum te wijzigen.", calEmpty: "Niets gepland deze maand.",
    upcoming: "Binnenkort", openCalendar: "Open agenda", prevMonth: "Vorige maand", nextMonth: "Volgende maand",
    openMenu: "Menu openen", closeMenu: "Menu sluiten",
    tasksEmpty: "Nog geen taken", materialsEmpty: "Nog geen materialen",
    undo: "Ongedaan maken", deleted: (n) => `${n} verwijderd`, taskDone: (n) => `${n} is klaar`, taskAdded: (n) => `${n} toegevoegd`, open: "Openen",
    unsaved: "Nog niet opgeslagen. We proberen het opnieuw.", retryNow: "Nu proberen",
    shopping: "Boodschappen", toBuy: (n) => n === 0 ? "Alles gekocht" : `Nog ${n} te kopen`, boughtList: (n) => `Gekocht (${n})`,
    shoppingEmpty: "Materialen die je bij een kamer zet, komen hier samen.", inRoom: "Kamer",
    addTask: "Taak", addTaskTitle: "Nieuwe taak", addTaskHint: "Wat moet er gebeuren?", add: "Toevoegen", cancel: "Annuleren", when: "Wanneer",
    whenNone: "Niet gepland", weekend: "Weekend", nextWeek: "Volgende week", pickDay: "Welke dag?", otherDay: "Andere dag",
    dayOf: (n, m) => `Dag ${n} van ${m}`, forToday: "Niets gepland voor vandaag.",
    roomMenu: "Kameropties", rename: "Hernoemen", remove: "Verwijderen", removeTask: "Taak verwijderen",
    removeRoomTitle: (n) => `${n} verwijderen?`, removeRoomBody: (t, m) => `Ook ${t} ${t === 1 ? "taak" : "taken"} en ${m} ${m === 1 ? "materiaal" : "materialen"} gaan weg.`, removeRoom: "Kamer verwijderen",
    askName: "Hoe heet je? Je naam komt bij je reacties te staan.", saveName: "Opslaan en plaatsen",
    markDone: "Markeer als klaar", markOpen: "Markeer als niet klaar", editHint: "Klik om te wijzigen", reorder: "Sleep om te ordenen", close: "Sluiten", send: "Reactie plaatsen",
    changeColor: "Kleur van kamer wijzigen", skip: "Naar de inhoud", resize: "Zijbalk breder of smaller maken",
    colors: { "mist-mid": "Mist vol", "linen-light": "Linnen licht", "mist-deep": "Mist diep", mist: "Mist", linen: "Linnen", "linen-mid": "Linnen vol", grey: "Grijs", white: "Wit", black: "Zwart", "mist-light": "Mist licht", slate: "Leisteen", "linen-deep": "Linnen diep" },
    ago: { now: "zojuist", m: "min", h: "uur", d: "d" },
  },
};

// Lets small shared controls (checkboxes, editable text) use the current language.
const Tr = createContext(TRANSLATIONS.en);
const useTr = () => useContext(Tr);

const seed = () => [
  {
    id: uid(), name: "Kitchen", ci: 0,
    tasks: [
      { id: uid(), text: "Remove old cabinets", done: true },
      { id: uid(), text: "Install new countertop", done: false },
      { id: uid(), text: "Tile the backsplash", done: false },
      { id: uid(), text: "Paint the walls", done: false },
    ],
    materials: [
      { id: uid(), text: "Quartz countertop", amount: "3 m²", done: true },
      { id: uid(), text: "Cabinet handles", amount: "12", done: false },
      { id: uid(), text: "Backsplash tiles", amount: "4 m²", done: false },
      { id: uid(), text: "White wall paint", amount: "5 L", done: false },
    ],
  },
  {
    id: uid(), name: "Bathroom", ci: 2,
    tasks: [
      { id: uid(), text: "Replace floor tiles", done: false },
      { id: uid(), text: "Install new sink", done: false },
      { id: uid(), text: "Reseal the bathtub", done: true },
    ],
    materials: [
      { id: uid(), text: "Floor tiles", amount: "6 m²", done: false },
      { id: uid(), text: "Sink unit", amount: "1", done: false },
      { id: uid(), text: "Silicone sealant", amount: "2", done: true },
    ],
  },
  {
    id: uid(), name: "Living room", ci: 1,
    tasks: [
      { id: uid(), text: "Sand the floor", done: false },
      { id: uid(), text: "Paint the ceiling", done: false },
    ],
    materials: [
      { id: uid(), text: "Floor varnish", amount: "2.5 L", done: false },
      { id: uid(), text: "Ceiling paint", amount: "10 L", done: false },
    ],
  },
];

/* ---- Supabase persistence: the whole board is one JSON record ---- */
async function loadBoard() {
  const { data, error } = await supabase
    .from("board")
    .select("data")
    .eq("id", BOARD_ID)
    .maybeSingle();
  if (error) throw error;
  return data ? data.data : null;
}
async function saveBoard(rooms) {
  const { error } = await supabase
    .from("board")
    .upsert({ id: BOARD_ID, data: rooms, updated_at: new Date().toISOString() });
  if (error) throw error;
}

/* ------------------------------ icons ------------------------------ */
const Icon = {
  brandMark: (p) => (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" {...p}>
      <path d="M4 4h16v16h-5M10 20H4V4M4 12h5M13 12h7M13 12V9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
    </svg>
  ),
  home: (p) => (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" {...p}>
      <path d="M4 4h16v16H4zM4 13h7M11 4v5M11 13v7M15 13h5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  settings: (p) => (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" {...p}>
      <path d="M4 8h9M17 8h3M4 16h3M11 16h9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="15" cy="8" r="2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="9" cy="16" r="2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  check: (p) => (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" {...p}>
      <path pathLength="1" d="M5 12.5l4.5 4.5L19 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  plus: (p) => (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" {...p}>
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  ),
  calendar: (p) => (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" {...p}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" stroke="currentColor" strokeWidth="1.4" />
      <path d="M3.5 10h17M8 3v4M16 3v4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  ),
  chevL: (p) => (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" {...p}>
      <path d="M15 5l-7 7 7 7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  chevR: (p) => (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" {...p}>
      <path d="M9 5l7 7-7 7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  x: (p) => (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" {...p}>
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  ),
  send: (p) => (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" {...p}>
      <path d="M12 19V5M6 11l6-6 6 6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  comment: (p) => (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" {...p}>
      <path d="M4 5.5h16v10H9.5L5 19.5v-4H4v-10z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  ),
  pencil: (p) => (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" {...p}>
      <path d="M4 20h4L18.5 9.5a2 2 0 000-2.8l-1.2-1.2a2 2 0 00-2.8 0L4 16v4z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  ),
  pin: (p) => (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" {...p}>
      <path d="M9 4h6l-1 6 3 3v2H7v-2l3-3-1-6z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M12 15v5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  ),
  tasks: (p) => (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" {...p}>
      <path d="M4 6h10M4 12h10M4 18h10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M18 6l1.5 1.5L22 5M18 12l1.5 1.5L22 11" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  cart: (p) => (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" {...p}>
      <path d="M3 4h2l2 12h11l2-8H7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="9" cy="20" r="1.4" fill="currentColor" />
      <circle cx="18" cy="20" r="1.4" fill="currentColor" />
    </svg>
  ),
  more: (p) => (
    <svg viewBox="0 0 24 24" width="20" height="20" {...p}>
      {[5, 12, 19].map((x) => <circle key={x} cx={x} cy="12" r="1.5" fill="currentColor" />)}
    </svg>
  ),
  arrow: (p) => (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" {...p}>
      <path d="M7 17L17 7M9 7h8v8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  caret: (p) => (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" {...p}>
      <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  grip: (p) => (
    <svg viewBox="0 0 24 24" width="18" height="18" {...p}>
      <circle cx="9" cy="5" r="1.3" fill="currentColor" />
      <circle cx="15" cy="5" r="1.3" fill="currentColor" />
      <circle cx="9" cy="12" r="1.3" fill="currentColor" />
      <circle cx="15" cy="12" r="1.3" fill="currentColor" />
      <circle cx="9" cy="19" r="1.3" fill="currentColor" />
      <circle cx="15" cy="19" r="1.3" fill="currentColor" />
    </svg>
  ),
};

/* ------------------------------ motion ------------------------------ */
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// A figure that counts to its value: from 0 when it appears, and from the old
// value when it changes. Screen readers only get the real number.
function Count({ to }) {
  const ref = useRef(null);
  const shown = useRef(0);
  useLayoutEffect(() => {
    const from = shown.current;
    const show = (v) => { shown.current = v; ref.current.textContent = v; };
    if (from === to || calm()) { show(to); return; }
    show(from);
    const start = performance.now();
    let frame;
    const step = (now) => {
      const p = Math.min(Math.max(now - start, 0) / 1300, 1);
      show(Math.round(from + (to - from) * (1 - Math.pow(1 - p, 4))));
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [to]);
  return <><span className="sr-only">{to}</span><span ref={ref} aria-hidden="true" /></>;
}

// The background of the current choice. It slides to whichever child matches
// `to`, so you see where you came from. Goes first inside a positioned parent.
function Glide({ to }) {
  const ref = useRef(null);
  const place = () => {
    const el = ref.current;
    if (!el) return;
    const box = el.parentElement;
    const target = box.querySelector(to);
    if (!target) { el.style.opacity = 0; el.classList.remove("ready"); return; }
    let x = 0, y = 0;
    for (let n = target; n && n !== box; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    el.style.cssText = `width:${target.offsetWidth}px;height:${target.offsetHeight}px;transform:translate(${x}px,${y}px)`;
    // no slide for the very first placement
    requestAnimationFrame(() => el.classList.add("ready"));
  };
  useLayoutEffect(place);
  useEffect(() => {
    const ro = new ResizeObserver(place);
    ro.observe(ref.current.parentElement);
    if (document.fonts) document.fonts.ready.then(place);
    return () => ro.disconnect();
  }, []);
  return <span ref={ref} className="glide" aria-hidden="true" />;
}

/* ----------------------------- task bars ---------------------------- */
// One bar per task, in list order: painted when done, painted as far as its
// subtasks are when under way, and only hatched when nothing is done yet.
const taskShare = (t) => {
  const subs = t.subtasks || [];
  return t.done ? 1 : subs.length ? subs.filter((x) => x.done).length / subs.length : 0;
};
function TaskBars({ tasks, at, barsRef }) {
  return (
    <span className="bars" ref={barsRef} aria-hidden="true" style={{ "--n": tasks.length, "--at": at ?? 0 }}>
      <b className={"scan" + (at === null ? "" : " on")} />
      {tasks.map((t, i) => <i key={t.id} style={{ "--v": taskShare(t), "--d": `${Math.min(i * 45, 700)}ms` }} />)}
    </span>
  );
}
// Which bar the mouse is over. Spread `scan` on the area that should respond.
function useScan(count) {
  const barsRef = useRef(null);
  const [at, setAt] = useState(null);
  const scan = {
    onPointerMove: (e) => {
      if (e.pointerType !== "mouse" || !count) return;
      const box = barsRef.current.getBoundingClientRect();
      const i = Math.floor(((e.clientX - box.left) / box.width) * count);
      setAt(Math.min(Math.max(i, 0), count - 1));
    },
    onPointerLeave: () => setAt(null),
  };
  return { barsRef, scan, at: at !== null && at < count ? at : null };
}

/* ---------------------------- project bar --------------------------- */
// The whole project as one strip: a segment per room, as wide as its share of
// the tasks, filled as far as the room is done (dark is always done).
function ProjectBar({ rooms }) {
  return (
    <div className="project-bar" aria-hidden="true">
      {rooms.map((r, i) => {
        const total = r.tasks.length;
        if (!total) return null;
        const c = colorAt(r.ci ?? i);
        return (
          <span key={r.id} style={{ flexGrow: total }}>
            <i style={{ background: c.solid, transform: `scaleX(${r.tasks.filter(taskComplete).length / total})` }} />
          </span>
        );
      })}
    </div>
  );
}

/* ------------------------- checkbox -------------------------------- */
// A task is complete when its own checkbox is ticked (you sign it off yourself).
const taskComplete = (t) => !!t.done;

// Colour roles: the ROOM colour says which room something belongs to, so
// status must not look like a room. Status is shown as a neutral pill with a
// small coloured dot ("mark") in clear status hues; "To do" is a hollow ring.
const STATUS_COLORS = {
  todo: { mark: null },
  in_progress: { mark: "#4C8DE0" },
  on_hold: { mark: "#E0A030" },
  done: { mark: "#4FA06A" },
};
function StatusDot({ statusKey }) {
  const mark = STATUS_COLORS[statusKey].mark;
  return (
    <span className={"status-dot" + (mark ? "" : " hollow")} style={mark ? { background: mark } : undefined} aria-hidden="true" />
  );
}
// A task only counts as "in progress" once it's explicitly been set that way;
// otherwise it's still "to do" — not started, not paused, not finished.
const taskStatusKey = (t) => {
  if (t.done) return "done";
  if (t.status === "on_hold" || t.status === "in_progress") return t.status;
  return "todo";
};

function StatusPill({ statusKey, tr }) {
  const labels = { todo: tr.statusTodo, in_progress: tr.statusInProgress, on_hold: tr.statusOnHold, done: tr.statusDone };
  return (
    <span className="status-pill">
      <StatusDot statusKey={statusKey} />
      {labels[statusKey]}
    </span>
  );
}

function Check({ done, color, onClick, small, disabled }) {
  const tr = useTr();
  return (
    <button
      type="button"
      className={"box" + (done ? " on" : "") + (small ? " sub" : "") + (disabled ? " disabled" : "")}
      style={{ "--c-solid": color.solid }}
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      aria-pressed={done}
      aria-label={done ? tr.markOpen : tr.markDone}
    >
      <Icon.check />
    </button>
  );
}

/* --------------------- click-to-edit text -------------------------- */
function EditableText({ value, onSave, className }) {
  const tr = useTr();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);
  const ref = useRef(null);
  useEffect(() => {
    if (editing && ref.current) { ref.current.focus(); ref.current.select(); }
  }, [editing]);
  const start = () => { setText(value); setEditing(true); };
  const commit = () => {
    const t = text.trim();
    if (t && t !== value) onSave(t);
    setEditing(false);
  };
  if (editing) {
    return (
      <input
        ref={ref}
        className="edit-input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          else if (e.key === "Escape") setEditing(false);
        }}
        onBlur={commit}
      />
    );
  }
  return (
    <span className={className} onClick={start} title={tr.editHint}><span className="ink">{value}</span></span>
  );
}

/* --------------------------- drag list ----------------------------- */
// Wraps a list so its items can be reordered by dragging their handle.
// Works with mouse and touch (long-press) and keyboard.
function DragList({ items, onReorder, children }) {
  const ids = items.map((i) => i.id);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const handleEnd = ({ active, over }) => {
    if (over && active.id !== over.id) {
      const from = ids.indexOf(active.id);
      const to = ids.indexOf(over.id);
      if (from !== -1 && to !== -1) onReorder(arrayMove(items, from, to));
    }
  };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleEnd}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  );
}
const dragStyle = (transform, transition, isDragging) => ({
  transform: CSS.Transform.toString(transform),
  transition,
  opacity: isDragging ? 0.6 : 1,
  zIndex: isDragging ? 20 : undefined,
  position: isDragging ? "relative" : undefined,
});

// Shared by task cards in a room's list and in the planner: a subtask-count
// pill, a comment-count pill, and a completion bar. Always shown (even at 0)
// so every card has the same shape and is quick to scan.
// One-line card footer: subtask icon + "2/3" + progress bar, and the comment
// count on the right. Each part only appears when there's something to show.
function TaskCardFooter({ subsDone, subsTotal, commentsTotal, color, tr }) {
  if (!subsTotal && !commentsTotal) return null;
  const pct = subsTotal ? Math.round((subsDone / subsTotal) * 100) : 0;
  return (
    <div className="task-foot">
      {subsTotal > 0 && (
        <>
          <span className="task-foot-subs" title={tr.subtasksComplete}>
            <Icon.tasks width={15} height={15} aria-hidden="true" />
            <span className="sr-only">{tr.subtasksComplete}: </span>
            {subsDone}/{subsTotal}
          </span>
          <div className="bar task-card-bar task-foot-bar" aria-hidden="true">
            <i style={{ transform: `scaleX(${pct / 100})`, background: color.solid }} />
          </div>
        </>
      )}
      {commentsTotal > 0 && (
        <span className="task-foot-comments" title={tr.commentsLbl}>
          <Icon.comment width={15} height={15} aria-hidden="true" />
          <span className="sr-only">{tr.commentsLbl}: </span>
          {commentsTotal}
        </span>
      )}
    </div>
  );
}

/* ------------------------------ planner ------------------------------ */
const PLAN_BUCKETS = ["unscheduled", "today", "tomorrow", "later"];

// Planning is stored as a real calendar date ("YYYY-MM-DD", local time) in
// task.planDate. The column a task appears in is worked out from that date on
// every render, so "Tomorrow" becomes "Today" on its own and missed dates show
// up as overdue. (Older boards stored a fixed label in task.plan; see
// migratePlans below.)
const pad2 = (n) => String(n).padStart(2, "0");
const dateKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const todayKey = () => dateKey(new Date());
const addDays = (key, n) => {
  const [y, m, d] = key.split("-").map(Number);
  return dateKey(new Date(y, m - 1, d + n));
};
const dayDiff = (a, b) => Math.round((new Date(b + "T00:00") - new Date(a + "T00:00")) / 86400000);
// The next given weekday after today (0 = Sunday).
const nextWeekday = (today, wd) => addDays(today, ((wd - new Date(today + "T00:00").getDay() + 6) % 7) + 1);
const lastDay = (t) => (t.planEndDate && t.planEndDate > t.planDate ? t.planEndDate : t.planDate);
const isOverdue = (t, today) => !!t.planDate && !t.done && lastDay(t) < today;
// Gives a task a new start day. A task that spans several days keeps its length.
function movePlan(t, date) {
  const { plan, ...rest } = t;
  if (!date) return { ...rest, planDate: null, planEndDate: null };
  const end = t.planDate && t.planEndDate ? addDays(t.planEndDate, dayDiff(t.planDate, date)) : null;
  return { ...rest, planDate: date, planEndDate: end };
}

function planBucket(planDate, today) {
  if (!planDate) return "unscheduled";
  if (planDate <= today) return "today";          // overdue tasks surface in Today
  if (planDate === addDays(today, 1)) return "tomorrow";
  return "later";
}

// Formats a plan date for display, e.g. "Mon 5 Oct" / "ma 5 okt".
function formatPlanDate(planDate, locale) {
  const [y, m, d] = planDate.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" });
}

// One-time conversion of the old label-based plans to dates, counted from the
// day this runs. It only ADDS planDate and leaves the old label alone, so a
// device still on the previous version keeps showing the same columns during
// the switch-over. Once a task has a planDate, the date wins. Returns the same
// array when nothing needed converting.
const LEGACY_PLAN_OFFSET = { today: 0, tomorrow: 1, nextWeek: 7 };
const needsPlanDate = (t) => !t.planDate && t.plan != null && t.plan in LEGACY_PLAN_OFFSET;
function migratePlans(rooms, today) {
  if (!rooms.some((r) => (r.tasks || []).some(needsPlanDate))) return rooms;
  return rooms.map((r) => ({
    ...r,
    tasks: (r.tasks || []).map((t) =>
      needsPlanDate(t) ? { ...t, planDate: addDays(today, LEGACY_PLAN_OFFSET[t.plan]) } : t
    ),
  }));
}

// True while the given media query matches (e.g. the phone layout).
function useMediaQuery(query) {
  const get = () => typeof window !== "undefined" && window.matchMedia(query).matches;
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return matches;
}

// Keeps a "today" date key that updates when the day changes (checked every
// minute and whenever the tab comes back into view).
function useToday() {
  const [today, setToday] = useState(todayKey);
  useEffect(() => {
    const tick = () => setToday(todayKey());
    const id = setInterval(tick, 60000);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
    };
  }, []);
  return today;
}

// Display order inside a column: dated columns go by date first (so overdue
// tasks lead Today), then by the order you dragged them into.
function sortBucketItems(items) {
  return [...items].sort((a, b) =>
    (a.planDate || "").localeCompare(b.planDate || "") || a.order - b.order
  );
}

// closestCenter alone compares the pointer to every card on the whole board,
// so it can "snap" toward a neighbouring column even while the pointer is
// still inside the current one. Requiring the pointer to literally be inside
// a droppable first keeps each column "sticky" while you're hovering it.
function plannerCollisionDetection(args) {
  const pointerHits = pointerWithin(args);
  if (pointerHits.length > 0) return pointerHits;
  return rectIntersection(args);
}

// Flattens every open (not-done) task across every room into one list,
// each tagged with its room's colour/name, its subtasks, and its planner bucket.
// `keep` holds ids of tasks that were ticked a moment ago and stay visible briefly.
function flattenOpenTasks(rooms, today, keep) {
  const flat = [];
  rooms.forEach((r, ri) => {
    const color = colorAt(r.ci ?? ri);
    (r.tasks || []).forEach((t) => {
      const id = `${r.id}::${t.id}`;
      if (taskComplete(t) && !(keep && keep.has(id))) return;
      flat.push({
        id, done: taskComplete(t),
        roomId: r.id, taskId: t.id, roomName: r.name, color,
        text: t.text, subtasks: t.subtasks || [], comments: t.comments || [], status: t.status,
        planDate: t.planDate || null, planEndDate: t.planEndDate || null, bucket: planBucket(t.planDate, today),
        order: t.planOrder ?? 0, pinned: !!t.pinned,
      });
    });
  });
  return flat;
}

// When a task is planned, in as few words as possible: "Overdue · Mon 5 Oct",
// "Day 2 of 5", "Tomorrow" or "Fri 9 Oct". The pin marks a fixed appointment.
function DateTag({ item, today, tr, quiet }) {
  if (!item.planDate || item.done) return null;
  const overdue = isOverdue(item, today);
  const end = lastDay(item);
  const days = dayDiff(item.planDate, end) + 1;
  const running = !overdue && days > 1 && item.planDate <= today;
  const label = overdue ? `${tr.overdue} · ${formatPlanDate(end, tr.locale)}`
    : running ? tr.dayOf(dayDiff(item.planDate, today) + 1, days)
    : item.planDate === today ? tr.bucketToday
    : item.planDate === addDays(today, 1) ? tr.bucketTomorrow
    : formatPlanDate(item.planDate, tr.locale);
  // In a "Today" or "Tomorrow" column the plain day adds nothing.
  const redundant = quiet && !overdue && !running;
  if (redundant && !item.pinned) return null;
  return (
    <span className={"date-tag" + (overdue ? " overdue" : "")}>
      {item.pinned && <Icon.pin aria-label={tr.fixedAppt} role="img" />}
      {redundant ? tr.fixedAppt : label}
    </span>
  );
}

function PlannerDropZone({ bucket }) {
  const { setNodeRef, isOver } = useDroppable({ id: "col:" + bucket });
  return <div ref={setNodeRef} className={"planner-dropzone" + (isOver ? " over" : "")} />;
}

function PlannerCardBody({ item, today, tr, check, title }) {
  const subs = item.subtasks || [];
  return (
    <>
      <div className="planner-card-row">{check}{title}</div>
      <div className="planner-card-sub">
        <span className="planner-card-room">
          <span className="planner-card-dot" style={{ background: item.color.paint }} />
          {item.roomName}
        </span>
        {item.status === "in_progress" || item.status === "on_hold" ? <StatusPill statusKey={item.status} tr={tr} /> : null}
        <DateTag item={item} today={today} tr={tr} quiet />
      </div>
      <TaskCardFooter subsDone={subs.filter((s) => s.done).length} subsTotal={subs.length}
        commentsTotal={(item.comments || []).length} color={item.color} tr={tr} />
    </>
  );
}

function PlannerCard({ item, today, tr, onToggle, onOpenDetail }) {
  // A fixed appointment can't be dragged to another day by accident.
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id, disabled: item.pinned || item.done });
  return (
    <div
      ref={setNodeRef}
      style={{ ...chipVars(item.color), ...dragStyle(transform, transition, isDragging) }}
      className={"planner-card" + (item.pinned ? " pinned" : "") + (item.done ? " done" : "")}
      {...listeners}
      onKeyDown={undefined}
    >
      <PlannerCardBody item={item} today={today} tr={tr}
        check={<Check done={item.done} color={item.color} onClick={() => onToggle(item.roomId, item.taskId)} />}
        title={(
          <button type="button" className="planner-card-text task-title-btn" onClick={() => onOpenDetail(item.roomId, item.taskId)}>
            <span className="ink">{item.text}</span>
          </button>
        )}
      />
    </div>
  );
}

// A plain, non-interactive visual copy of a card used only inside DragOverlay.
// DragOverlay portals this to the document body and moves it with the pointer,
// so it stays visible and correctly positioned no matter which column it's
// dragged over — unlike the real card, which only shifts within its own list.
function PlannerCardPreview({ item, today, tr }) {
  return (
    <div className="planner-card planner-card-preview">
      <PlannerCardBody item={item} today={today} tr={tr}
        check={<span className="box" />}
        title={<span className="planner-card-text">{item.text}</span>}
      />
    </div>
  );
}

// The unscheduled pool grouped by room, collapsed by default — click a room
// to reveal its open tasks (and drag them out to plan them).
function PlannerRoomGroup({ room, items, today, tr, expanded, onToggleExpand, onToggleTask, onOpenDetail }) {
  return (
    <div className="planner-room-group">
      <button type="button" className="planner-room-head" aria-expanded={expanded} onClick={onToggleExpand}>
        <span className="planner-room-dot" style={{ background: room.color.paint }} />
        <span className="planner-room-name">{room.name}</span>
        <span className="planner-room-count">{items.length}</span>
        <Icon.caret className={"planner-room-caret" + (expanded ? " open" : "")} />
      </button>
      {expanded && (
        <div className="planner-room-tasks">
          {items.map((item) => (
            <PlannerCard key={item.id} item={item} today={today} tr={tr} onToggle={onToggleTask} onOpenDetail={onOpenDetail} />
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ calendar ----------------------------- */
// Weeks (Monday–Sunday) covering a month, as arrays of "YYYY-MM-DD" keys.
function monthWeeks(year, month) {
  const offset = (new Date(year, month, 1).getDay() + 6) % 7; // Monday = 0
  const weeks = [];
  for (let w = 0; w < 6; w++) {
    const week = [];
    for (let d = 0; d < 7; d++) week.push(dateKey(new Date(year, month, 1 - offset + w * 7 + d)));
    weeks.push(week);
    const next = new Date(year, month, 1 - offset + (w + 1) * 7);
    if (w >= 3 && (next.getMonth() !== month)) break;
  }
  return weeks;
}
const ymOf = (key) => ({ y: +key.slice(0, 4), m: +key.slice(5, 7) - 1 });
const shiftYm = ({ y, m }, n) => { const d = new Date(y, m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; };
const dayNum = (key) => +key.slice(8, 10);

// Every task that has a date (open and done), tagged with its room.
function datedTasks(rooms) {
  const out = [];
  rooms.forEach((r, ri) => {
    const color = colorAt(r.ci ?? ri);
    (r.tasks || []).forEach((t) => {
      if (!t.planDate) return;
      out.push({ id: `${r.id}::${t.id}`, roomId: r.id, taskId: t.id, roomName: r.name, color,
        text: t.text, planDate: t.planDate, planEndDate: t.planEndDate || null, done: taskComplete(t), order: t.planOrder ?? 0, pinned: !!t.pinned });
    });
  });
  return out;
}
const groupByDay = (items) => {
  const by = {};
  items.forEach((x) => { (by[x.planDate] = by[x.planDate] || []).push(x); });
  Object.values(by).forEach((l) => l.sort((a, b) => (a.done - b.done) || (a.order - b.order)));
  return by;
};
// A task that spans several days, once per day.
const eachDay = (it) =>
  Array.from({ length: dayDiff(it.planDate, lastDay(it)) + 1 }, (_, i) => ({ ...it, planDate: addDays(it.planDate, i) }));
const chipVars = (color) => ({ "--c-paint": color.paint, "--c-ink": color.ink, "--c-bar": color.bar });

// A one-line task chip in the room colour, Google-Calendar style. Click opens
// the full task window; drag moves it to another day.
function CalChip({ item, today, onOpen, showRoom }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: "cal:" + item.id, data: { item }, disabled: item.pinned });
  const overdue = isOverdue(item, today);
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      className={"cal-chip" + (item.done ? " done" : "") + (overdue ? " overdue" : "") + (item.pinned ? " pinned" : "") + (isDragging ? " dragging" : "")}
      style={chipVars(item.color)}
      title={`${item.text} · ${item.roomName}`}
      onClick={() => onOpen(item.roomId, item.taskId)}
    >
      {item.pinned && <Icon.pin className="cal-chip-pin" />}
      <span className="cal-chip-text">{item.text}</span>
      {showRoom && <span className="cal-chip-room">{item.roomName}</span>}
    </button>
  );
}

function CalDay({ dayKey, inMonth, today, items, tr, onOpen }) {
  const { setNodeRef, isOver } = useDroppable({ id: "day:" + dayKey });
  const [expanded, setExpanded] = useState(false);
  const MAX = 3;
  const shown = expanded || items.length <= MAX ? items : items.slice(0, MAX - 1);
  const hidden = items.length - shown.length;
  const wd = new Date(dayKey + "T00:00").getDay();
  const isWeekend = wd === 0 || wd === 6;
  return (
    <div
      ref={setNodeRef}
      className={"cal-day" + (inMonth ? "" : " out") + (isWeekend ? " weekend" : "") +
        (dayKey === today ? " today" : "") +
        (dayKey < today ? " past" : "") + (isOver ? " over" : "")}
    >
      <span className="cal-day-num">{dayNum(dayKey)}</span>
      <div className="cal-day-items">
        {shown.map((it) => <CalChip key={it.id} item={it} today={today} onOpen={onOpen} />)}
        {hidden > 0 && (
          <button type="button" className="cal-more" onClick={() => setExpanded(true)}>{tr.calMore(hidden)}</button>
        )}
      </div>
    </div>
  );
}

function CalTray({ items, today, tr, onOpen }) {
  const { setNodeRef, isOver } = useDroppable({ id: "cal-tray" });
  return (
    <aside ref={setNodeRef} className={"cal-tray" + (isOver ? " over" : "")}>
      <div className="cal-tray-intro">
        <div className="cal-tray-head">{tr.bucketUnscheduled} <span className="planner-count">{items.length}</span></div>
        <p className="cal-tray-hint">{tr.calTrayHint}</p>
      </div>
      <div className="cal-tray-list">
        {items.map((it) => <CalChip key={it.id} item={it} today={today} onOpen={onOpen} showRoom />)}
        {items.length === 0 && <p className="planner-empty">{tr.plannerEmptyPool}</p>}
      </div>
    </aside>
  );
}

function CalendarView({ rooms, today, tr, isPhone, onOpenDetail, onSetDate }) {
  const [ym, setYm] = useState(() => ymOf(today));
  const weeks = monthWeeks(ym.y, ym.m);
  const BAR_H = 24, BAR_GAP = 3, BAR_TOP = 40;
  const allDated = datedTasks(rooms);
  const isRanged = (it) => it.planEndDate && it.planEndDate > it.planDate;
  const singleItems = allDated.filter((it) => !isRanged(it));
  const rangedItems = allDated.filter(isRanged);
  const byDay = groupByDay(singleItems);
  const weekSegments = (week) => {
    const w0 = week[0], w6 = week[6], segs = [];
    rangedItems.forEach((it) => {
      if (it.planEndDate < w0 || it.planDate > w6) return;
      const segS = it.planDate < w0 ? w0 : it.planDate;
      const segE = it.planEndDate > w6 ? w6 : it.planEndDate;
      const startCol = dayDiff(w0, segS);
      segs.push({ it, startCol, span: dayDiff(w0, segE) - startCol + 1, roundL: segS === it.planDate, roundR: segE === it.planEndDate });
    });
    segs.sort((a, b) => a.startCol - b.startCol || b.span - a.span);
    const laneEnds = [];
    segs.forEach((seg) => {
      const end = seg.startCol + seg.span - 1;
      let lane = laneEnds.findIndex((e) => e < seg.startCol);
      if (lane === -1) { lane = laneEnds.length; laneEnds.push(end); } else laneEnds[lane] = end;
      seg.lane = lane;
    });
    return { segs, laneCount: laneEnds.length };
  };
  const unscheduled = flattenOpenTasks(rooms, today).filter((x) => !x.planDate);
  const monthLabel = new Date(ym.y, ym.m, 1).toLocaleDateString(tr.locale, { month: "long", year: "numeric" });
  const weekdayLabels = weeks[0].map((k) => {
    const [y, m, d] = k.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(tr.locale, { weekday: "short" });
  });

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } })
  );
  const [dragItem, setDragItem] = useState(null);
  const onDragStart = ({ active }) => setDragItem(active.data.current.item);
  const onDragEnd = ({ active, over }) => {
    setDragItem(null);
    if (!over) return;
    const it = active.data.current.item;
    if (over.id === "cal-tray") onSetDate(it.roomId, it.taskId, null);
    else if (String(over.id).startsWith("day:")) onSetDate(it.roomId, it.taskId, String(over.id).slice(4));
  };

  const header = (
    <div className="cal-head">
      <h1 className="title cal-month"><span className="sr-only">{tr.calendar}: </span><span>{monthLabel}</span></h1>
      <div className="cal-nav">
        <button type="button" className="cal-today-btn" onClick={() => setYm((v) => {
          const t = ymOf(today);
          return { ...t, dir: v.y * 12 + v.m < t.y * 12 + t.m ? "fwd" : "back" };
        })}>{tr.bucketToday}</button>
        <button type="button" className="cal-arrow" aria-label={tr.prevMonth} onClick={() => setYm((v) => ({ ...shiftYm(v, -1), dir: "back" }))}><Icon.chevL /></button>
        <button type="button" className="cal-arrow" aria-label={tr.nextMonth} onClick={() => setYm((v) => ({ ...shiftYm(v, 1), dir: "fwd" }))}><Icon.chevR /></button>
      </div>
    </div>
  );

  // Phones: a scrolling list of the days that have tasks, instead of a cramped grid.
  if (isPhone) {
    const monthPrefix = `${ym.y}-${pad2(ym.m + 1)}`;
    const byDayPhone = groupByDay(allDated.flatMap(eachDay));
    const days = Object.keys(byDayPhone).filter((k) => k.startsWith(monthPrefix)).sort();
    return (
      <main className="main cal-main" id="main" tabIndex={-1}>
        {header}
        <p className="cal-phone-hint">{tr.calPhoneHint}</p>
        <DndContext sensors={sensors}>
          <div className="cal-agenda">
            {days.length === 0 && <p className="planner-empty">{tr.calEmpty}</p>}
            {days.map((k) => (
              <section key={k} className={"cal-agenda-day" + (k === today ? " today" : "") + (k < today ? " past" : "")}>
                <h3>
                  <span className="cal-agenda-num">{dayNum(k)}</span>
                  {formatPlanDate(k, tr.locale)}
                  {k === today && <span className="cal-agenda-today">{tr.bucketToday}</span>}
                </h3>
                <div className="cal-agenda-items">
                  {byDayPhone[k].map((it) => <CalChip key={it.id} item={it} today={today} onOpen={onOpenDetail} showRoom />)}
                </div>
              </section>
            ))}
          </div>
        </DndContext>
      </main>
    );
  }

  return (
    <main className="main cal-main" id="main" tabIndex={-1}>
      {header}
      <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragItem(null)}>
        <div className="cal-layout">
          <CalTray items={unscheduled} today={today} tr={tr} onOpen={onOpenDetail} />
          <div className="cal-grid">
            <div className="cal-weekdays">{weekdayLabels.map((w) => <span key={w}>{w}</span>)}</div>
            <div className={"cal-weeks " + (ym.dir || "")} key={`${ym.y}-${ym.m}`}>
            {weeks.map((week) => {
              const { segs, laneCount } = weekSegments(week);
              return (
                <div className="cal-week" key={week[0]} style={{ position: "relative", "--bars-h": laneCount * (BAR_H + BAR_GAP) + "px" }}>
                  {segs.map((seg, i) => (
                    <button
                      key={seg.it.id + ":" + i}
                      type="button"
                      className={"cal-bar" + (seg.it.done ? " done" : "") + (isOverdue(seg.it, today) ? " overdue" : "") + (seg.roundL ? "" : " cont-l") + (seg.roundR ? "" : " cont-r")}
                      style={{
                        top: `calc(${BAR_TOP}px + ${seg.lane} * (${BAR_H}px + ${BAR_GAP}px))`,
                        left: `calc(${seg.startCol} / 7 * 100% + 3px)`,
                        width: `calc(${seg.span} / 7 * 100% - 6px)`,
                        height: BAR_H + "px",
                        ...chipVars(seg.it.color),
                      }}
                      title={`${seg.it.text} \u00b7 ${seg.it.roomName}`}
                      onClick={() => onOpenDetail(seg.it.roomId, seg.it.taskId)}
                    >
                      <span className="cal-bar-text">{seg.it.text}</span>
                    </button>
                  ))}
                  {week.map((k) => (
                    <CalDay key={k} dayKey={k} inMonth={ymOf(k).m === ym.m} today={today}
                      items={byDay[k] || []} tr={tr} onOpen={onOpenDetail} />
                  ))}
                </div>
              );
            })}
            </div>
          </div>
        </div>
        {createPortal(
          <DragOverlay dropAnimation={null}>
            {dragItem ? (
              <div className="cal-chip cal-chip-overlay" style={chipVars(dragItem.color)}>
                <span className="cal-chip-text">{dragItem.text}</span>
              </div>
            ) : null}
          </DragOverlay>,
          document.body
        )}
      </DndContext>
    </main>
  );
}

/* ---- planner "Later" column: mini month + upcoming list ---- */
function MiniCalDay({ dayKey, inMonth, today, items }) {
  const isPast = dayKey < today;
  const { setNodeRef, isOver } = useDroppable({ id: "day:" + dayKey, disabled: isPast });
  return (
    <div ref={setNodeRef}
      className={"mini-day" + (inMonth ? "" : " out") + (dayKey === today ? " today" : "") + (isPast ? " past" : "") + (isOver ? " over" : "")}>
      <span className="mini-day-num">{dayNum(dayKey)}</span>
      <span className="mini-dots">
        {items.slice(0, 3).map((x) => <i key={x.id} style={{ background: x.color.paint }} />)}
      </span>
    </div>
  );
}

function PlannerChip({ item, tr, onOpenDetail }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id, disabled: item.pinned });
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      className="cal-chip planner-chip"
      style={{ ...chipVars(item.color), ...dragStyle(transform, transition, isDragging) }}
      title={`${item.text} · ${item.roomName}`}
      onClick={() => onOpenDetail(item.roomId, item.taskId)}
    >
      {item.pinned && <Icon.pin className="cal-chip-pin" />}
      <span className="planner-chip-date">{formatPlanDate(item.planDate, tr.locale)}</span>
      <span className="cal-chip-text">{item.text}</span>
    </button>
  );
}

function MiniCalendar({ rooms, today, tr, laterItems, onOpenDetail, onOpenCalendar }) {
  const [ym, setYm] = useState(() => ymOf(today));
  const weeks = monthWeeks(ym.y, ym.m);
  const byDay = groupByDay(datedTasks(rooms).filter((x) => !x.done).flatMap(eachDay));
  const label = new Date(ym.y, ym.m, 1).toLocaleDateString(tr.locale, { month: "long", year: "numeric" });
  const letters = weeks[0].map((k) => {
    const [y, m, d] = k.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(tr.locale, { weekday: "narrow" });
  });
  const UPCOMING = 4;
  return (
    <div className="mini-cal">
      <div className="mini-cal-head">
        <button type="button" className="cal-arrow sm" aria-label={tr.prevMonth} onClick={() => setYm((v) => ({ ...shiftYm(v, -1), dir: "back" }))}><Icon.chevL /></button>
        <span>{label}</span>
        <button type="button" className="cal-arrow sm" aria-label={tr.nextMonth} onClick={() => setYm((v) => ({ ...shiftYm(v, 1), dir: "fwd" }))}><Icon.chevR /></button>
      </div>
      <div className={"mini-cal-grid " + (ym.dir || "")} key={`${ym.y}-${ym.m}`}>
        {letters.map((l, i) => <span key={i} className="mini-wd">{l}</span>)}
        {weeks.flat().map((k) => (
          <MiniCalDay key={k} dayKey={k} inMonth={ymOf(k).m === ym.m} today={today} items={byDay[k] || []} />
        ))}
      </div>
      {laterItems.length > 0 && <div className="planner-upcoming-lbl">{tr.upcoming}</div>}
      <div className="planner-upcoming">
        {laterItems.slice(0, UPCOMING).map((it) => <PlannerChip key={it.id} item={it} tr={tr} onOpenDetail={onOpenDetail} />)}
        {laterItems.length > UPCOMING && <span className="cal-more">{tr.calMore(laterItems.length - UPCOMING)}</span>}
      </div>
      <button type="button" className="btn mini-cal-open" onClick={onOpenCalendar}>
        {tr.openCalendar}<Icon.arrow aria-hidden="true" />
      </button>
    </div>
  );
}

/* ----------------------------- subtask row ------------------------- */
function SubtaskRow({ sub, taskId, color, onToggle, onDelete, onRename }) {
  const tr = useTr();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: sub.id });
  return (
    <li ref={setNodeRef} style={dragStyle(transform, transition, isDragging)}
        className={"subitem" + (sub.done ? " done" : "")}>
      <button className="grip grip-sm" {...attributes} {...listeners} aria-label={tr.reorder}>
        <Icon.grip />
      </button>
      <Check small done={sub.done} color={color} onClick={() => onToggle(taskId, sub.id)} />
      <EditableText className="item-text" value={sub.text} onSave={(t) => onRename(taskId, sub.id, t)} />
      <button className="del" onClick={() => onDelete(taskId, sub.id)} aria-label={`${tr.remove}: ${sub.text}`}>
        <Icon.x />
      </button>
    </li>
  );
}

/* ----------------------------- task row ---------------------------- */
function TaskRow({ task, today, color, tr, onToggle, onDelete, onOpenDetail }) {
  const subs = task.subtasks || [];
  const subsDone = subs.filter((s) => s.done).length;
  const commentsTotal = (task.comments || []).length;
  const complete = taskComplete(task);
  const statusKey = taskStatusKey(task);
  // The card itself is the keyboard drag handle; keys pressed on the buttons inside it are left alone.
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: task.id, attributes: { role: "group" } });

  return (
    <li ref={setNodeRef} style={dragStyle(transform, transition, isDragging)} className="task-wrap">
      <div
        ref={setActivatorNodeRef}
        className={"task-card" + (complete ? " done" : "")}
        {...attributes}
        {...listeners}
      >
        {/* Status + delete sit on the title row when the card is wide enough,
            and on their own row above the title on narrow cards (phones), so
            long titles don't get squeezed. CSS container queries pick one. */}
        <div className="task-card-head card-narrow-only">
          <span className="card-tags"><StatusPill statusKey={statusKey} tr={tr} /><DateTag item={task} today={today} tr={tr} /></span>
          <button className="del" onClick={() => onDelete(task.id)} aria-label={`${tr.remove}: ${task.text}`}>
            <Icon.x />
          </button>
        </div>
        <div className="task-card-top">
          <Check done={complete} color={color} onClick={() => onToggle(task.id)} />
          <button type="button" className="item-text task-title-btn task-title-grow" onClick={() => onOpenDetail(task.id)}>
            <span className="ink">{task.text}</span>
          </button>
          <span className="card-wide-only card-tags"><DateTag item={task} today={today} tr={tr} /><StatusPill statusKey={statusKey} tr={tr} /></span>
          <button className="del card-wide-only" onClick={() => onDelete(task.id)} aria-label={`${tr.remove}: ${task.text}`}>
            <Icon.x />
          </button>
        </div>
        <TaskCardFooter subsDone={subsDone} subsTotal={subs.length} commentsTotal={commentsTotal} color={color} tr={tr} />
      </div>
    </li>
  );
}

/* ---------------------------- material row ------------------------- */
function MaterialRow({ item, color, onToggle, onDelete, onRename, onAmount }) {
  const tr = useTr();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  return (
    <li ref={setNodeRef} style={dragStyle(transform, transition, isDragging)}
        className={"item" + (item.done ? " done" : "")}>
      <button className="grip" {...attributes} {...listeners} aria-label={tr.reorder}>
        <Icon.grip />
      </button>
      <Check done={item.done} color={color} onClick={() => onToggle(item.id)} />
      <EditableText className="item-text" value={item.text} onSave={(t) => onRename(item.id, t)} />
      <span className="amt-cell">
        <input
          className="amt-input"
          value={item.amount || ""}
          onChange={(e) => onAmount(item.id, e.target.value)}
          placeholder="—"
          aria-label={`${tr.amount}: ${item.text}`}
        />
      </span>
      <button className="del" onClick={() => onDelete(item.id)} aria-label={`${tr.remove}: ${item.text}`}>
        <Icon.x />
      </button>
    </li>
  );
}

/* ----------------------------- room row ---------------------------- */
function RoomRow({ room, ci, active, onSelect, onPickColor, tasksDone, tasksTotal }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: room.id, attributes: { role: "group" } });
  const ref = (el) => { setNodeRef(el); setActivatorNodeRef(el); };
  return (
    <div ref={ref} style={dragStyle(transform, transition, isDragging)}
         className={"room-btn" + (active ? " active" : "")}
         onClick={onSelect}
         {...attributes}
         tabIndex={-1}
         {...listeners}>
      <ColorPicker ci={ci} onPick={onPickColor} />
      <button type="button" className="room-name" aria-current={active ? "page" : undefined}>{room.name}</button>
      <span className="room-pill">{tasksDone}/{tasksTotal}</span>
    </div>
  );
}

/* --------------------------- colour picker -------------------------- */
function ColorSwatches({ ci, onPick }) {
  const tr = useTr();
  const current = colorAt(ci ?? 0);
  return ROOM_COLORS.map((col, i) => (
    <button
      key={col.key}
      type="button"
      className="color-swatch"
      style={{ background: col.paint, color: col.ink }}
      onClick={() => onPick(i)}
      aria-label={tr.colors[col.key]}
      aria-pressed={col === current}
    >
      {col === current && <Icon.check />}
    </button>
  ));
}

function ColorPicker({ ci, onPick }) {
  const tr = useTr();
  const [open, setOpen] = useState(false);
  return (
    <span className="color-picker">
      <button
        type="button"
        className="color-trigger"
        style={{ background: colorAt(ci ?? 0).paint }}
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
        aria-label={tr.changeColor}
        aria-expanded={open}
      />
      {open && (
        <>
          <div className="color-pop-backdrop" onClick={(e) => { e.stopPropagation(); setOpen(false); }} />
          <div className="color-pop" onClick={(e) => e.stopPropagation()}>
            <ColorSwatches ci={ci} onPick={(i) => { onPick(i); setOpen(false); }} />
          </div>
        </>
      )}
    </span>
  );
}

/* --------------------------- list column --------------------------- */
function ListColumn({
  kind, color, items, today, tr, onAdd, onToggle, onDelete, onAmount, onRename, onReorderList, onOpenDetail,
}) {
  const [val, setVal] = useState("");
  const [amt, setAmt] = useState("");
  const isTask = kind === "task";
  const hasAmount = kind === "material";
  const done = items.filter((i) => (isTask ? taskComplete(i) : i.done)).length;

  const submit = () => {
    const t = val.trim();
    if (!t) return;
    onAdd(t, amt.trim());
    setVal("");
    setAmt("");
  };

  return (
    <section className={"col col-" + kind}>
      <div className="col-core">
      <div className="col-head">
        <h2 className="col-title">{isTask ? tr.tasksColTitle : tr.materialsColTitle}</h2>
        <span className="col-badge">{done}/{items.length} {isTask ? tr.doneWord : tr.boughtWord}</span>
      </div>

      <div className="add-row">
        <input
          className="add-input"
          value={val}
          onChange={(e) => setVal(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          placeholder={isTask ? tr.addTaskPh : tr.addMaterialPh}
        />
        {hasAmount && (
          <input
            className="add-input add-amt"
            value={amt}
            onChange={(e) => setAmt(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
            placeholder={tr.amount}
          />
        )}
        <button className="add-btn" style={{ background: color.solid }} onClick={submit} aria-label={tr.add}>
          <Icon.plus />
        </button>
      </div>

      {hasAmount && items.length > 0 && (
        <div className="list-head">
          <span>{tr.material}</span>
          <span className="lh-amt">{tr.amount}</span>
        </div>
      )}

      {items.length === 0 ? (
        <p className="empty">
          {isTask ? tr.noTasksYet : tr.noMaterialsYet}
        </p>
      ) : isTask ? (
        (() => {
          const ordered = [...items].sort((a, b) => (taskComplete(a) ? 1 : 0) - (taskComplete(b) ? 1 : 0));
          return (
            <DragList items={ordered} onReorder={onReorderList}>
              <ul className="list task-list">
                {ordered.map((it) => (
                  <TaskRow
                    key={it.id}
                    task={it}
                    today={today}
                    color={color}
                    tr={tr}
                    onToggle={onToggle}
                    onDelete={onDelete}
                    onOpenDetail={onOpenDetail}
                  />
                ))}
              </ul>
            </DragList>
          );
        })()
      ) : (
        (() => {
          const ordered = [...items].sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0));
          return (
            <DragList items={ordered} onReorder={onReorderList}>
              <ul className="list">
                {ordered.map((it) => (
                  <MaterialRow
                    key={it.id}
                    item={it}
                    color={color}
                    onToggle={onToggle}
                    onDelete={onDelete}
                    onRename={onRename}
                    onAmount={onAmount}
                  />
                ))}
              </ul>
            </DragList>
          );
        })()
      )}
      </div>
    </section>
  );
}

/* ------------------------- setup notice ---------------------------- */
function SetupNotice() {
  return (
    <div className="reno">
      <div className="setup">
        <h2>Almost there</h2>
        <p>
          This board needs its Supabase connection before it can save anything.
          Add your two keys to a file called <code>.env.local</code> (see the
          README), then restart the dev server.
        </p>
        <pre>{`VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
VITE_SUPABASE_KEY=sb_publishable_xxxxxxxx`}</pre>
      </div>
    </div>
  );
}

/* ------------------------- dialogs and notices ---------------------- */
// Shared behaviour of every window: focus moves in and back out, Escape
// closes it, and Tab stays inside.
function useDialog(onClose) {
  const ref = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const card = ref.current;
    const before = document.activeElement;
    if (card && !card.contains(before)) card.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => {
      if (e.key === "Escape") { close.current(); return; }
      if (e.key !== "Tab" || !card) return;
      const stops = [...card.querySelectorAll("button, input, select, [tabindex='0']")].filter((x) => !x.disabled && x.getClientRects().length);
      const first = stops[0], last = stops[stops.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === card)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      if (before && before.isConnected && before.focus) before.focus({ preventScroll: true });
    };
  }, []);
  return ref;
}

function Dialog({ title, onClose, children }) {
  const ref = useDialog(onClose);
  return (
    <div className="detail-overlay" onClick={onClose}>
      <div className="detail-card small" ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
        onClick={(e) => e.stopPropagation()}>
        <div className="detail-core">
          <h2 className="dialog-title">{title}</h2>
          {children}
        </div>
      </div>
    </div>
  );
}

const UNDO_MS = 7000; // how long "Undo" stays available

// "Ready" / "Deleted" message with one action. Stays while you point at it.
function Toast({ toast, onDone }) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held) return;
    const id = setTimeout(onDone, UNDO_MS);
    return () => clearTimeout(id);
  }, [held]);
  return (
    <div className="toast" onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <span>{toast.text}</span>
      {!held && <i className="toast-time" style={{ animationDuration: `${UNDO_MS}ms` }} aria-hidden="true" />}
      {toast.action && (
        <button type="button" onClick={() => { toast.action.run(); onDone(); }}>{toast.action.label}</button>
      )}
    </div>
  );
}

// One-tap days. `skip` leaves out choices that make no sense where it is used.
function WhenChips({ value, today, tr, onPick, skip = [] }) {
  const tomorrow = addDays(today, 1);
  const weekend = nextWeekday(today, 6), monday = nextWeekday(today, 1);
  const options = [
    ["none", null, tr.whenNone], ["today", today, tr.bucketToday], ["tomorrow", tomorrow, tr.bucketTomorrow],
    ["weekend", weekend, tr.weekend], ["week", monday, tr.nextWeek],
  ].filter(([key, date]) => !skip.includes(key) && !(["weekend", "week"].includes(key) && date === tomorrow));
  return (
    <div className="chips" role="group" aria-label={tr.when}>
      {options.map(([key, date, label]) => (
        <button key={key} type="button" className={"chip" + (value === date ? " on" : "")} aria-pressed={value === date} onClick={() => onPick(date)}>
          {label}
        </button>
      ))}
    </div>
  );
}

// Add a task from anywhere: what, which room, and when, in one step.
function QuickAdd({ rooms, startRoomId, today, tr, onAdd, onClose }) {
  const [text, setText] = useState("");
  const [roomId, setRoomId] = useState(startRoomId);
  const [date, setDate] = useState(null);
  return (
    <Dialog title={tr.addTaskTitle} onClose={onClose}>
      <form className="quick" onSubmit={(e) => { e.preventDefault(); if (text.trim()) onAdd(roomId, text.trim(), date); }}>
        <input className="comment-input" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={tr.addTaskHint} aria-label={tr.addTaskHint} />
        <div>
          <p className="quick-lbl">{tr.inRoom}</p>
          <div className="chips" role="group" aria-label={tr.inRoom}>
            {rooms.map((r, i) => {
              const c = colorAt(r.ci ?? i);
              return (
                <button key={r.id} type="button" className={"chip room" + (roomId === r.id ? " on" : "")} style={chipVars(c)}
                  aria-pressed={roomId === r.id} onClick={() => setRoomId(r.id)}>
                  {r.name}
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <p className="quick-lbl">{tr.when}</p>
          <WhenChips value={date} today={today} tr={tr} onPick={setDate} />
          <input type="date" className="detail-plan-input" value={date || ""} onChange={(e) => setDate(e.target.value || null)} aria-label={tr.otherDay} />
        </div>
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose}>{tr.cancel}</button>
          <button type="submit" className="btn solid">{tr.add}</button>
        </div>
      </form>
    </Dialog>
  );
}

// Asked after dropping a task on "Later", which on its own is not a day.
function PickDay({ task, today, tr, onPick, onClose }) {
  const [date, setDate] = useState("");
  return (
    <Dialog title={tr.pickDay} onClose={onClose}>
      <p className="dialog-body">{task.text}</p>
      <form className="quick" onSubmit={(e) => { e.preventDefault(); if (date) onPick(date); }}>
        <WhenChips value={undefined} today={today} tr={tr} onPick={onPick} skip={["none", "today", "tomorrow"]} />
        <input type="date" className="detail-plan-input" min={addDays(today, 1)} value={date} onChange={(e) => setDate(e.target.value)} aria-label={tr.otherDay} />
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose}>{tr.cancel}</button>
          <button type="submit" className="btn solid">{tr.plannedFor}{date ? ` ${formatPlanDate(date, tr.locale)}` : "…"}</button>
        </div>
      </form>
    </Dialog>
  );
}

function ConfirmRoom({ room, tr, onConfirm, onClose }) {
  return (
    <Dialog title={tr.removeRoomTitle(room.name)} onClose={onClose}>
      <p className="dialog-body">{tr.removeRoomBody(room.tasks.length, room.materials.length)}</p>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose}>{tr.cancel}</button>
        <button type="button" className="btn danger" onClick={onConfirm}>{tr.removeRoom}</button>
      </div>
    </Dialog>
  );
}

/* ------------------------------ home -------------------------------- */
// Name field for a new room. Used in the sidebar, under the floor plan and on
// the empty start screen; `field` carries the shared value and handlers.
function NewRoomInput({ field, className = "" }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.focus(); }, []);
  return (
    <input
      ref={ref}
      className={"side-input " + className}
      value={field.value}
      onChange={(e) => field.onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") field.onCommit();
        if (e.key === "Escape") field.onCancel();
      }}
      onBlur={field.onCommit}
      placeholder={field.placeholder}
      aria-label={field.placeholder}
    />
  );
}

// One room on the floor plan: a flat tile of its paint, with a bar per task.
// Moving the mouse across it reads out the tasks one by one.
function RoomTile({ room, color, pct, tr, onOpen }) {
  const { tasks, materials } = room;
  const { barsRef, scan, at } = useScan(tasks.length);
  const done = tasks.filter(taskComplete).length;
  return (
    <button type="button" className="plan-room" data-room={room.id} onClick={onOpen} style={chipVars(color)} {...scan}>
      <span className="plan-head">
        <span className="plan-name">{room.name}</span>
        {tasks.length > 0 && <span className="plan-pct"><Count to={pct} />%</span>}
      </span>
      <span className="plan-meta">
        {at !== null ? tasks[at].text : (
          <>
            {tasks.length ? `${done}/${tasks.length} ${tr.tasksWord}` : tr.tasksEmpty}
            {materials.length > 0 && <span className="plan-mat">{materials.filter((m) => m.done).length}/{materials.length} {tr.materialsWord}</span>}
          </>
        )}
      </span>
      <TaskBars tasks={tasks} at={at} barsRef={barsRef} />
    </button>
  );
}

// The rooms as a floor plan. A room's area is its share of the work (its tasks,
// plus a little so an empty room still has a place), on every screen size.
function FloorPlan({ rooms, pct, tr, onOpenRoom }) {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const weights = rooms.map((r) => r.tasks.length + 2);
  const height = planHeight(weights, width);
  const blocks = width ? planLayout(weights, 0, 0, width, height) : [];
  return (
    <div className="plan-floor" ref={ref} style={{ height }}>
      {blocks.map((b, i) => (
        <div className="plan-cell" key={rooms[i].id} style={{ left: b.x, top: b.y, width: b.w, height: b.h }}>
          <RoomTile room={rooms[i]} color={colorAt(rooms[i].ci ?? i)} pct={pct(rooms[i])} tr={tr} onOpen={() => onOpenRoom(rooms[i].id)} />
        </div>
      ))}
    </div>
  );
}

// One day (or "later") that tasks can be dropped on.
function PlannerColumn({ bucket, title, note, count, ids, className = "", children }) {
  return (
    <section className={"planner-col is-" + bucket + " " + className} aria-label={title}>
      <h2 className="planner-col-head">
        <span className="planner-col-title">{title}{note && <small>{note}</small>}</span>
        <span className="planner-count">{count}</span>
      </h2>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <div className="planner-col-body">
          {children}
          <PlannerDropZone bucket={bucket} />
        </div>
      </SortableContext>
    </section>
  );
}

function Home({ rooms, today, pct, overall, tr, adding, newRoomField, onOpenRoom, onAddRoom, onToggleTask, onOpenDetail, onMoveTask, onOpenCalendar }) {
  // A task you tick here stays in view for a moment, crossed out, so a slip is easy to put right.
  const [justDone, setJustDone] = useState(() => new Set());
  const timers = useRef([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const toggle = (roomId, taskId) => {
    const id = `${roomId}::${taskId}`;
    setJustDone((s) => new Set(s).add(id));
    timers.current.push(setTimeout(() => setJustDone((s) => { const n = new Set(s); n.delete(id); return n; }), UNDO_MS));
    onToggleTask(roomId, taskId);
  };

  const flat = flattenOpenTasks(rooms, today, justDone);
  const by = {};
  PLAN_BUCKETS.forEach((b) => { by[b] = sortBucketItems(flat.filter((x) => x.bucket === b)); });
  const open = (b) => by[b].filter((x) => !x.done).length;

  // Unplanned tasks start folded open where there is room for them, and folded shut on small screens.
  const [expandedRooms, setExpandedRooms] = useState(() =>
    new Set(window.matchMedia("(min-width: 1081px)").matches ? rooms.map((r) => r.id) : []));
  const toggleRoomExpanded = (roomId) =>
    setExpandedRooms((prev) => {
      const next = new Set(prev);
      next.has(roomId) ? next.delete(roomId) : next.add(roomId);
      return next;
    });
  const poolByRoom = rooms
    .map((r, ri) => ({
      room: { id: r.id, name: r.name, color: colorAt(r.ci ?? ri) },
      items: by.unscheduled.filter((x) => x.roomId === r.id),
    }))
    .filter((g) => g.items.length > 0);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  // The card under the pointer is a copy (DragOverlay), so it stays visible
  // over every column instead of only moving inside its own.
  const [activeItem, setActiveItem] = useState(null);
  const card = (item) => (
    <PlannerCard key={item.id} item={item} today={today} tr={tr} onToggle={toggle} onOpenDetail={onOpenDetail} />
  );

  return (
    <main className="main home" id="main" tabIndex={-1}>
      <DndContext
        sensors={sensors}
        collisionDetection={plannerCollisionDetection}
        onDragStart={({ active }) => setActiveItem(flat.find((x) => x.id === active.id) || null)}
        onDragEnd={({ active, over }) => {
          setActiveItem(null);
          if (over && active.id !== over.id) onMoveTask(active.id, String(over.id));
        }}
        onDragCancel={() => setActiveItem(null)}
      >
        <header className="hero">
          <h1 className="title">{tr.overview}</h1>
          <p className="hero-figure">
            <span className="hero-pct"><Count to={overall} /><small>%</small></span>
            <span className="hero-lbl">{tr.wholeProjectTasks}</span>
          </p>
        </header>

        <div className="days">
          <PlannerColumn bucket="today" title={tr.bucketToday} note={formatPlanDate(today, tr.locale)} count={open("today")} ids={by.today.map((x) => x.id)}>
            {by.today.length === 0 && <p className="planner-empty">{tr.forToday}</p>}
            {by.today.map(card)}
          </PlannerColumn>
          <PlannerColumn bucket="tomorrow" title={tr.bucketTomorrow} note={formatPlanDate(addDays(today, 1), tr.locale)} count={open("tomorrow")} ids={by.tomorrow.map((x) => x.id)}>
            {by.tomorrow.map(card)}
          </PlannerColumn>
        </div>

        <div className="plan">
          <FloorPlan rooms={rooms} pct={pct} tr={tr} onOpenRoom={onOpenRoom} />
          {adding ? (
            <NewRoomInput field={newRoomField} />
          ) : (
            <button type="button" className="plan-add" onClick={onAddRoom}><Icon.plus />{tr.newRoom}</button>
          )}
        </div>

        <PlannerColumn bucket="unscheduled" title={tr.bucketUnscheduled} note={by.unscheduled.length ? tr.calTrayHint : null} count={open("unscheduled")}
          ids={poolByRoom.filter((g) => expandedRooms.has(g.room.id)).flatMap((g) => g.items.map((x) => x.id))}>
          {poolByRoom.length === 0 && <p className="planner-empty">{tr.plannerEmptyPool}</p>}
          <div className="pool">
            {poolByRoom.map((g) => (
              <PlannerRoomGroup
                key={g.room.id}
                room={g.room}
                items={g.items}
                today={today}
                tr={tr}
                expanded={expandedRooms.has(g.room.id)}
                onToggleExpand={() => toggleRoomExpanded(g.room.id)}
                onToggleTask={toggle}
                onOpenDetail={onOpenDetail}
              />
            ))}
          </div>
        </PlannerColumn>

        <PlannerColumn bucket="later" title={tr.bucketLater} count={open("later")} ids={by.later.map((x) => x.id)}>
          <MiniCalendar rooms={rooms} today={today} tr={tr} laterItems={by.later.filter((x) => !x.done)}
            onOpenDetail={onOpenDetail} onOpenCalendar={onOpenCalendar} />
        </PlannerColumn>

        {createPortal(
          <DragOverlay>
            {activeItem ? <PlannerCardPreview item={activeItem} today={today} tr={tr} /> : null}
          </DragOverlay>,
          document.body
        )}
      </DndContext>
    </main>
  );
}

/* ---------------------------- shopping ------------------------------ */
// Every material still to buy, from all rooms, for in the shop.
function Shopping({ rooms, tr, onToggle, onAmount, onOpenRoom }) {
  const [showBought, setShowBought] = useState(false);
  const all = rooms.flatMap((r, i) => r.materials.map((m) => ({ ...m, room: r, color: colorAt(r.ci ?? i) })));
  const bought = all.filter((m) => m.done);
  const row = (m, withRoom) => (
    <li key={m.id} className={"item shop-item" + (m.done ? " done" : "")}>
      <Check done={m.done} color={m.color} onClick={() => onToggle(m.room.id, m.id)} />
      <button type="button" className="item-text" onClick={() => onToggle(m.room.id, m.id)}><span className="ink">{m.text}</span></button>
      {withRoom && <span className="shop-room">{m.room.name}</span>}
      <span className="amt-cell">
        <input className="amt-input" value={m.amount || ""} placeholder="—" aria-label={`${tr.amount}: ${m.text}`}
          onChange={(e) => onAmount(m.room.id, m.id, e.target.value)} />
      </span>
    </li>
  );
  return (
    <main className="main shop" id="main" tabIndex={-1}>
      <header className="head">
        <h1 className="title"><span className="sr-only">{tr.shopping}: </span>{all.length ? tr.toBuy(all.length - bought.length) : tr.shopping}</h1>
        {all.length === 0 && <p className="subtitle">{tr.shoppingEmpty}</p>}
      </header>
      <div className="shop-list">
        {rooms.map((r, i) => {
          const items = all.filter((m) => m.room.id === r.id && !m.done);
          if (!items.length) return null;
          return (
            <section key={r.id} className="shop-group" style={chipVars(colorAt(r.ci ?? i))}>
              <h2><button type="button" onClick={() => onOpenRoom(r.id)}>{r.name}</button><span>{items.length}</span></h2>
              <ul>{items.map((m) => row(m))}</ul>
            </section>
          );
        })}
      </div>
      {bought.length > 0 && (
        <section className="shop-bought">
          <button type="button" className="shop-bought-head" aria-expanded={showBought} onClick={() => setShowBought((v) => !v)}>
            {tr.boughtList(bought.length)} <Icon.caret className={"planner-room-caret" + (showBought ? " open" : "")} />
          </button>
          {showBought && <ul>{bought.map((m) => row(m, true))}</ul>}
        </section>
      )}
    </main>
  );
}

/* ---------------------------- room header --------------------------- */
function RoomHeader({ room, color, pct, tr, onPickColor, onRename, onDelete }) {
  const { barsRef, scan, at } = useScan(room.tasks.length);
  const [menu, setMenu] = useState(false);
  const [name, setName] = useState(null); // text while renaming, otherwise null
  const menuBtn = useRef(null);
  const tasksLeft = room.tasks.filter((t) => !taskComplete(t)).length;
  const materialsLeft = room.materials.filter((m) => !m.done).length;
  const commit = () => {
    if (name !== null && name.trim()) onRename(name.trim());
    setName(null);
  };
  useEffect(() => {
    if (!menu) return;
    const onKey = (e) => { if (e.key === "Escape") { setMenu(false); menuBtn.current.focus(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu]);
  return (
    <header className="wall" style={chipVars(color)}>
      <div className="wall-title">
        {name === null ? (
          <h1 className="title">{room.name}</h1>
        ) : (
          <input className="wall-rename" autoFocus value={name} aria-label={tr.rename}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") setName(null); }}
            onBlur={commit} />
        )}
        <span className="room-menu">
          <button ref={menuBtn} type="button" className="room-menu-btn" aria-label={tr.roomMenu} aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
            <Icon.more />
          </button>
          {menu && (
            <>
              <span className="color-pop-backdrop" onClick={() => setMenu(false)} />
              <span className="room-menu-pop">
                <button type="button" autoFocus onClick={() => { setMenu(false); setName(room.name); }}><Icon.pencil />{tr.rename}</button>
                {/* stays open after a pick, so you can compare colours on the page behind it */}
                <span className="room-menu-colors" role="group" aria-label={tr.changeColor}>
                  <ColorSwatches ci={room.ci} onPick={onPickColor} />
                </span>
                <button type="button" className="danger" onClick={() => { setMenu(false); onDelete(); }}><Icon.x />{tr.remove}</button>
              </span>
            </>
          )}
        </span>
      </div>
      {room.tasks.length > 0 && (
        <p className="wall-figure">
          <span className="wall-pct"><Count to={pct} />%</span>
          <span>{tr.roomProgress}</span>
        </p>
      )}
      <div className="wall-meta">
        <span><Icon.tasks aria-hidden="true" />{room.tasks.length ? tr.tasksLeft(tasksLeft) : tr.tasksEmpty}</span>
        <span><Icon.cart aria-hidden="true" />{room.materials.length ? tr.materialsLeft(materialsLeft) : tr.materialsEmpty}</span>
      </div>
      {room.tasks.length > 0 && (
        <div className="wall-chart" aria-hidden="true" {...scan}>
          <p>{at !== null && room.tasks[at].text}</p>
          <TaskBars tasks={room.tasks} at={at} barsRef={barsRef} />
        </div>
      )}
    </header>
  );
}

/* ---------------------------- settings ------------------------------ */
function Settings({ tr, lang, onSetLang, theme, onSetTheme, status, syncLabel, commenterName, onSetCommenterName }) {
  return (
    <main className="main main-narrow" id="main" tabIndex={-1}>
      <div className="head">
        <div>
          <h1 className="title">{tr.settingsTitle}</h1>
          <p className="subtitle">{tr.settingsSubtitle}</p>
        </div>
      </div>

      <div className="settings-list">
        <section className="settings-row">
          <div className="settings-row-head">
            <h2>{tr.languageLbl}</h2>
            <p>{tr.languageSub}</p>
          </div>
          <div className="lang-options" role="group" aria-label={tr.languageLbl}>
            <Glide to=".active" />
            <button
              type="button"
              className={"lang-opt" + (lang === "en" ? " active" : "")}
              aria-pressed={lang === "en"}
              onClick={() => onSetLang("en")}
            >
              {tr.english}
            </button>
            <button
              type="button"
              className={"lang-opt" + (lang === "nl" ? " active" : "")}
              aria-pressed={lang === "nl"}
              onClick={() => onSetLang("nl")}
            >
              {tr.dutch}
            </button>
          </div>
        </section>

        <section className="settings-row">
          <div className="settings-row-head">
            <h2>{tr.themeLbl}</h2>
            <p>{tr.themeSub}</p>
          </div>
          <div className="lang-options" role="group" aria-label={tr.themeLbl}>
            <Glide to=".active" />
            {[["auto", tr.themeAuto], ["light", tr.themeLight], ["dark", tr.themeDark]].map(([v, lbl]) => (
              <button
                key={v}
                type="button"
                className={"lang-opt" + (theme === v ? " active" : "")}
                aria-pressed={theme === v}
                onClick={() => onSetTheme(v)}
              >
                {lbl}
              </button>
            ))}
          </div>
        </section>

        <section className="settings-row">
          <div className="settings-row-head">
            <h2>{tr.yourNameLbl}</h2>
            <p>{tr.yourNameSub}</p>
          </div>
          <input
            className="settings-input"
            value={commenterName}
            onChange={(e) => onSetCommenterName(e.target.value)}
            placeholder={tr.yourNamePh}
            aria-label={tr.yourNameLbl}
          />
        </section>

        <section className="settings-row">
          <div className="settings-row-head">
            <h2>{tr.statusLbl}</h2>
            <p>{tr.statusSub}</p>
          </div>
          <span className={"sync sync-" + status}>
            <i /> {syncLabel}
          </span>
        </section>
      </div>
    </main>
  );
}

/* ------------------------- task detail popup ------------------------ */
function timeAgo(ts, ago) {
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60000);
  if (min < 1) return ago.now;
  if (min < 60) return `${min} ${ago.m}`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} ${ago.h}`;
  const day = Math.floor(hr / 24);
  return `${day} ${ago.d}`;
}

function TaskDetailModal({
  task, room, color, today, tr, commenterName, onSaveName, onOpenRoom, onDelete, onMoveDate, onClose, onRename, onSetStatus, onSetPlanDate, onSetPlanEnd, onTogglePin,
  onAddSub, onToggleSub, onDeleteSub, onRenameSub, onReorderSub, onAddComment,
}) {
  const subs = task.subtasks || [];
  const comments = task.comments || [];
  const displayStatus = taskStatusKey(task);

  const [subText, setSubText] = useState("");
  const [commentText, setCommentText] = useState("");

  const [askName, setAskName] = useState(false);
  const [name, setName] = useState("");
  const cardRef = useDialog(onClose);

  const submitSub = () => {
    const t = subText.trim();
    if (t) onAddSub(task.id, t);
    setSubText("");
  };
  const submitComment = () => {
    const t = commentText.trim();
    if (!t) return;
    // Without a name both people would show up as "You", so ask once.
    const author = commenterName.trim() || name.trim();
    if (!author) { setAskName(true); return; }
    if (!commenterName.trim()) onSaveName(author);
    onAddComment(task.id, t, author);
    setAskName(false);
    setCommentText("");
  };

  const subsDone = subs.filter((s) => s.done).length;

  return (
    <div className="detail-overlay" onClick={onClose}>
      <div className="detail-card" ref={cardRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={task.text}
        onClick={(e) => e.stopPropagation()}>
       <div className="detail-core">
        <div className="detail-head">
          <div className="detail-heading">
            <button type="button" className="detail-room" onClick={onOpenRoom}>
              <span className="detail-room-dot" style={{ background: color.paint }} />
              {room.name}
            </button>
            <EditableText className="detail-title" value={task.text} onSave={(t) => onRename(task.id, t)} />
          </div>
          <button className="detail-close" onClick={onClose} aria-label={tr.close}>
            <Icon.x />
          </button>
        </div>

        <div className="detail-body">
          <div className="status-segmented">
            <Glide to=".active" />
            {[
              ["todo", tr.statusTodo],
              ["in_progress", tr.statusInProgress],
              ["on_hold", tr.statusOnHold],
              ["done", tr.statusDone],
            ].map(([key, label]) => {
              const isActive = displayStatus === key;
              return (
                <button
                  key={key}
                  type="button"
                  className={"status-opt" + (isActive ? " active" : "")}
                  aria-pressed={isActive}
                  onClick={() => onSetStatus(task.id, key)}
                >
                  <StatusDot statusKey={key} />
                  {label}
                </button>
              );
            })}
          </div>

          <div className="detail-when">
          <div className="detail-plan">
            <span className="detail-plan-lbl">{tr.plannedFor}</span>
            <WhenChips value={task.planDate || null} today={today} tr={tr} onPick={(d) => onMoveDate(task.id, d)} />
            <div className="detail-plan-row">
              <input
                id="detail-plan-date"
                aria-label={tr.plannedFor}
                type="date"
                className="detail-plan-input"
                value={task.planDate || ""}
                onChange={(e) => onSetPlanDate(task.id, e.target.value || null)}
              />
              {task.planDate && (
                <>
                  <span className="detail-plan-to">{tr.toLabel}</span>
                  <input
                    id="detail-plan-end"
                    aria-label={tr.toLabel}
                    type="date"
                    className="detail-plan-input"
                    value={task.planEndDate || ""}
                    min={task.planDate}
                    onChange={(e) => onSetPlanEnd(task.id, e.target.value || null)}
                  />
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            className={"detail-pin" + (task.pinned ? " on" : "")}
            aria-pressed={!!task.pinned}
            onClick={() => onTogglePin(task.id, !task.pinned)}
          >
            <Icon.pin /> {tr.fixedAppt}
          </button>
          </div>

          <div className="detail-section detail-subs">
            <div className="detail-section-lbl">{tr.subtasksLbl}</div>
          {subs.length > 0 && (
            <div className="detail-progress">
              <div className="detail-progress-top">
                <span>{tr.subtasksComplete}</span>
                <span className="detail-progress-num">{subsDone}/{subs.length}</span>
              </div>
              <div className="bar detail-progress-bar">
                <i style={{ transform: `scaleX(${subsDone / subs.length})`, background: color.solid }} />
              </div>
            </div>
          )}

            {subs.length > 0 && (
              <DragList items={subs} onReorder={(newSubs) => onReorderSub(task.id, newSubs)}>
                <ul className="sublist detail-sublist">
                  {subs.map((st) => (
                    <SubtaskRow
                      key={st.id}
                      sub={st}
                      taskId={task.id}
                      color={color}
                      onToggle={onToggleSub}
                      onDelete={onDeleteSub}
                      onRename={onRenameSub}
                    />
                  ))}
                </ul>
              </DragList>
            )}
            <div className="sub-add detail-sub-add">
              <input
                className="sub-input"
                value={subText}
                onChange={(e) => setSubText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && submitSub()}
                placeholder={tr.addSubtaskPh}
              />
              <button className="detail-sub-add-btn" style={{ background: color.solid }} onClick={submitSub} aria-label={tr.add}>
                <Icon.plus />
              </button>
            </div>
          </div>

          <div className="detail-section detail-comments">
            <div className="detail-section-lbl">{tr.commentsLbl}</div>
            {comments.length === 0 ? (
              <p className="detail-no-comments">{tr.noComments}</p>
            ) : (
              <div className="comment-list">
                {comments.map((c) => (
                  <div className="comment" key={c.id}>
                    <span className="comment-avatar" style={{ background: color.paint, color: color.ink }}>
                      {(c.author || "?").trim().slice(0, 1).toUpperCase()}
                    </span>
                    <div className="comment-body">
                      <div className="comment-meta">
                        <span className="comment-author">{c.author}</span>
                        <span className="comment-time">{timeAgo(c.ts, tr.ago)}</span>
                      </div>
                      <p className="comment-text">{c.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {askName && (
              <form className="ask-name" onSubmit={(e) => { e.preventDefault(); if (name.trim()) submitComment(); }}>
                <label htmlFor="ask-name">{tr.askName}</label>
                <div>
                  <input id="ask-name" className="comment-input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={tr.yourNamePh} />
                  <button type="submit" className="btn solid">{tr.saveName}</button>
                </div>
              </form>
            )}
            <div className="comment-add">
              <input
                className="comment-input"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && submitComment()}
                placeholder={tr.addCommentPh}
              />
              <button className="comment-send" style={{ background: color.solid }} onClick={submitComment} aria-label={tr.send}>
                <Icon.send />
              </button>
            </div>
          </div>
        </div>
        <button type="button" className="detail-delete" onClick={() => onDelete(task.id)}>{tr.removeTask}</button>
       </div>
      </div>
    </div>
  );
}

/* ------------------------------ app -------------------------------- */
const read = (key, fallback) => { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* ignore */ } };
const RETRY_FIRST = 4000, RETRY_MAX = 30000;

// Puts a deleted item back where it was, or at the end if the list got shorter.
const putBack = (list, item, index) =>
  list.some((x) => x.id === item.id) ? list : [...list.slice(0, index), item, ...list.slice(index)];

export default function App() {
  const [rooms, setRooms] = useState([]);
  const [loaded, setLoaded] = useState(false); // true only once the real board is in state; nothing is saved before that
  const [loadFailed, setLoadFailed] = useState(false);
  const [status, setStatus] = useState("connecting"); // connecting | live | offline

  const [lang, setLang] = useState(() => read(LANG_KEY, "en"));
  useEffect(() => { write(LANG_KEY, lang); document.documentElement.lang = lang; }, [lang]);
  const [commenterName, setCommenterName] = useState(() => read(NAME_KEY, ""));
  useEffect(() => { write(NAME_KEY, commenterName); }, [commenterName]);
  const tr = TRANSLATIONS[lang] || TRANSLATIONS.en;
  const today = useToday();

  // Theme: "auto" (follow the OS), "light", or "dark". Applied as data-theme on <html>.
  const [theme, setTheme] = useState(() => read("reno-theme", "auto"));
  useEffect(() => {
    write("reno-theme", theme);
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "dark" || (theme === "auto" && mq.matches);
      document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    };
    apply();
    if (theme === "auto") {
      mq.addEventListener("change", apply);
      return () => mq.removeEventListener("change", apply);
    }
  }, [theme]);

  /* ---- where you are: kept in the address, so Back works and links can be shared ---- */
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  const routeRef = useRef(route);
  const scrolls = useRef({}); // how far each page was scrolled, for going back
  // Shows another page. Where the browser can, a room's tile on the floor plan
  // grows into that room's header, and shrinks back when you return.
  const show = (next, scrollTo) => {
    const now = routeRef.current;
    routeRef.current = next;
    if (next.view === now.view && next.roomId === now.roomId) { setRoute(next); return; }
    const apply = () => { flushSync(() => setRoute(next)); window.scrollTo(0, scrollTo); };
    if (!document.startViewTransition || calm() || document.hidden) { apply(); return; }
    const tile = (id) => id && document.querySelector(`.plan-room[data-room="${id}"]`);
    let named = now.view === "home" ? tile(next.roomId) : null;
    if (named) named.style.viewTransitionName = "room";
    const change = document.startViewTransition(() => {
      apply();
      if (next.view !== "home") return;
      named = tile(now.roomId);
      if (named) named.style.viewTransitionName = "room";
    });
    change.ready.catch(() => {}); // skipped, e.g. by a second click: the page itself is already right
    change.finished.finally(() => { if (named) named.style.viewTransitionName = ""; });
  };
  useEffect(() => {
    window.history.scrollRestoration = "manual";
    const on = () => {
      closing.current = false;
      const next = parseRoute(window.location.hash);
      if (routeHash(next) === routeHash(routeRef.current)) return;
      scrolls.current[routeHash({ ...routeRef.current, detail: null })] = window.scrollY;
      show(next, scrolls.current[routeHash({ ...next, detail: null })] || 0);
    };
    window.addEventListener("popstate", on);
    window.addEventListener("hashchange", on);
    return () => { window.removeEventListener("popstate", on); window.removeEventListener("hashchange", on); };
  }, []);
  const go = (to, replace) => {
    const next = { view: "home", roomId: null, detail: null, ...to };
    scrolls.current[routeHash({ ...routeRef.current, detail: null })] = window.scrollY;
    const url = routeHash(next);
    if (url !== window.location.hash) window.history[replace ? "replaceState" : "pushState"]({ task: !!next.detail }, "", url);
    show(next, 0);
  };
  const { view, detail } = route;
  const active = view === "room" ? rooms.find((r) => r.id === route.roomId) || null : null;
  const openTask = (roomId, taskId) => go({ ...route, detail: { roomId, taskId } });
  const closing = useRef(false); // going back takes a moment: a second click must not go back twice
  const closeTask = () => {
    if (closing.current) return;
    if (window.history.state && window.history.state.task) { closing.current = true; window.history.back(); }
    else go({ ...route, detail: null }, true);
  };
  const detailRoom = detail ? rooms.find((r) => r.id === detail.roomId) : null;
  const detailTask = detailRoom ? detailRoom.tasks.find((t) => t.id === detail.taskId) : null;
  // The room or task in the address no longer exists (deleted here or by the other person).
  useEffect(() => {
    if (!loaded) return;
    if (view === "room" && !active) go({}, true);
    else if (detail && !detailTask) go({ ...route, detail: null }, true);
  }, [loaded, view, active, detail, detailTask]);

  /* ---- messages and small windows ---- */
  const [toast, setToast] = useState(null);
  const say = (text, label, run) => setToast({ id: uid(), text, action: run ? { label, run } : null });
  const [quickAdd, setQuickAdd] = useState(false);
  const [pickDay, setPickDay] = useState(null);       // task dropped on "Later": { roomId, taskId }
  const [removing, setRemoving] = useState(null);     // room id waiting for confirmation
  const windowOpen = quickAdd || pickDay || removing || detailTask;
  const pickRoom = pickDay && rooms.find((r) => r.id === pickDay.roomId);
  const pickTask = pickRoom && pickRoom.tasks.find((t) => t.id === pickDay.taskId);
  const removingRoom = removing && rooms.find((r) => r.id === removing);

  /* ---- sidebar ---- */
  const [roomsOpen, setRoomsOpen] = useState(true);
  const isPhone = useMediaQuery("(max-width: 760px)");
  const [navOpen, setNavOpen] = useState(false);
  const sideRef = useRef(null);
  const menuBtnRef = useRef(null);
  const drawerOpen = isPhone && navOpen;
  // close the menu whenever you navigate somewhere, or leave the phone layout
  useEffect(() => { setNavOpen(false); }, [view, route.roomId, isPhone]);
  useEffect(() => {
    const side = sideRef.current;
    if (!side) return;
    // while the menu is closed on a phone, keep its buttons out of tab order
    if (isPhone && !navOpen) side.setAttribute("inert", ""); else side.removeAttribute("inert");
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => { if (e.key === "Escape") setNavOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
      if (menuBtnRef.current) menuBtnRef.current.focus();
    };
  }, [isPhone, navOpen, drawerOpen]);

  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const v = parseInt(read(SIDEBAR_KEY, ""), 10);
    return Number.isFinite(v) ? Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, v)) : SIDEBAR_DEFAULT;
  });
  useEffect(() => { write(SIDEBAR_KEY, String(sidebarWidth)); }, [sidebarWidth]);
  const resizing = useRef(false);
  const startSidebarResize = (e) => {
    resizing.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    e.preventDefault();
  };
  useEffect(() => {
    const onMove = (e) => {
      if (!resizing.current) return;
      const x = e.touches ? e.touches[0].clientX : e.clientX;
      setSidebarWidth(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, x - 14))); // 14 = gap left of the panel
      if (e.touches) e.preventDefault();
    };
    const onUp = () => {
      if (!resizing.current) return;
      resizing.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onUp);
    };
  }, []);

  /* ---- loading, saving and live updates ---- */
  const roomsRef = useRef([]);          // always-current rooms, for async code
  const applyingRemote = useRef(false); // true while applying a change that came FROM the server
  const boardReady = useRef(false);     // same as `loaded`, but readable from async code
  const synced = useRef(null);          // the last board we know the server has
  const lastSent = useRef(null);        // the last board we sent, to recognise its echo
  const unsaved = useRef(false);        // there are changes the server doesn't have yet
  const failed = useRef(false);         // the last save failed
  const retryIn = useRef(RETRY_FIRST);
  const saveTimer = useRef(null);
  useEffect(() => { roomsRef.current = rooms; }, [rooms]);

  // Put a board that came FROM the server in state. Only this unlocks saving.
  const showBoard = (data) => {
    boardReady.current = true;
    applyingRemote.current = true;
    synced.current = data;
    setRooms(data);
    setLoaded(true);
    setLoadFailed(false);
    setStatus("live");
  };

  const load = async () => {
    setLoadFailed(false);
    setStatus("connecting");
    try {
      let data = await loadBoard();
      if (boardReady.current) return; // a live update already delivered a newer board
      if (!data) {
        data = seed();          // first ever run (no row yet) — plant the starter board
        await saveBoard(data);
      } else {
        // convert old label-based plans ("tomorrow") to real dates, once
        const migrated = migratePlans(data, todayKey());
        if (migrated !== data) { data = migrated; await saveBoard(data); }
      }
      if (!boardReady.current) showBoard(data);
    } catch (e) {
      console.error("Could not load board:", e);
      if (boardReady.current) return;
      setLoadFailed(true);      // show a retry; never fall back to editable demo data
      setStatus("offline");
    }
  };

  // Saves the current board. After a failure it first fetches what the server
  // has now and merges, so waiting changes don't wipe out the other person's.
  const save = async () => {
    clearTimeout(saveTimer.current);
    const mine = roomsRef.current;
    try {
      let next = mine;
      if (failed.current) {
        const server = await loadBoard();
        if (server) next = merge3(synced.current, mine, migratePlans(server, todayKey()));
      }
      lastSent.current = next;
      await saveBoard(next);
      synced.current = next;
      failed.current = false;
      retryIn.current = RETRY_FIRST;
      setStatus("live");
      if (roomsRef.current === mine) {
        unsaved.current = false;
        if (next !== mine) { applyingRemote.current = true; setRooms(next); }
      } else if (next !== mine) {
        setRooms((cur) => merge3(mine, cur, next)); // edited while saving
      }
    } catch (e) {
      console.error("Could not save board:", e);
      failed.current = true;
      setStatus("offline");
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => saveRef.current(), retryIn.current);
      retryIn.current = Math.min(retryIn.current * 2, RETRY_MAX);
    }
  };
  const saveRef = useRef(save);
  saveRef.current = save;

  // Save on change (debounced), but skip saves that were triggered by a remote update.
  useEffect(() => {
    if (!loaded || !isConfigured) return;
    if (applyingRemote.current) { applyingRemote.current = false; return; }
    unsaved.current = true;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => saveRef.current(), 500);
  }, [rooms, loaded]);

  // Back online: save right away. Closing the tab with unsaved work: ask first.
  useEffect(() => {
    const online = () => { if (failed.current) saveRef.current(); };
    const leaving = (e) => { if (unsaved.current) e.preventDefault(); };
    window.addEventListener("online", online);
    window.addEventListener("beforeunload", leaving);
    return () => { window.removeEventListener("online", online); window.removeEventListener("beforeunload", leaving); };
  }, []);

  // Initial load + live subscription to changes from the other person.
  useEffect(() => {
    if (!isConfigured) return;
    let channel;
    (async () => {
      await load();
      channel = supabase
        .channel("board-sync")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "board", filter: `id=eq.${BOARD_ID}` },
          (payload) => {
            const raw = payload.new && payload.new.data;
            if (!raw) return;
            // a device still running the old version may write label-based plans
            const incoming = migratePlans(raw, todayKey());
            // ignore the echo of our own save
            if (boardReady.current && (eq(incoming, roomsRef.current) || eq(incoming, lastSent.current))) return;
            if (boardReady.current && unsaved.current) {
              // both sides changed something: keep both, and let the save effect send the result
              const merged = merge3(synced.current, roomsRef.current, incoming);
              synced.current = incoming;
              setRooms(merged);
              return;
            }
            showBoard(incoming); // the full board, so this also recovers from a failed load
          }
        )
        .subscribe();
    })();
    return () => { if (channel) supabase.removeChannel(channel); };
  }, []);

  /* ---- changes ---- */
  const update = (roomId, fn) =>
    setRooms((rs) => rs.map((r) => (r.id === roomId ? fn(r) : r)));
  const updateTask = (roomId, taskId, fn) =>
    update(roomId, (r) => ({ ...r, tasks: r.tasks.map((t) => (t.id === taskId ? fn(t) : t)) }));
  const updateSubs = (roomId, taskId, fn) =>
    updateTask(roomId, taskId, (t) => ({ ...t, subtasks: fn(t.subtasks || []) }));
  const updateMaterial = (roomId, id, patch) =>
    update(roomId, (r) => ({ ...r, materials: r.materials.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));

  const addTask = (roomId, text, planDate) => {
    const task = { id: uid(), text, done: false, ...(planDate ? { planDate } : {}) };
    update(roomId, (r) => ({ ...r, tasks: [...r.tasks, task] }));
    return task;
  };
  const toggleTask = (roomId, taskId) => {
    const task = rooms.find((r) => r.id === roomId).tasks.find((t) => t.id === taskId);
    const done = !task.done;
    updateTask(roomId, taskId, (t) => ({ ...t, done }));
    if (done) say(tr.taskDone(task.text), tr.undo, () => updateTask(roomId, taskId, (t) => ({ ...t, done: false })));
    else setToast(null);
  };
  // Deletes a task or material, with a way back.
  const deleteItem = (roomId, kind, id) => {
    const list = rooms.find((r) => r.id === roomId)[kind];
    const index = list.findIndex((x) => x.id === id);
    const item = list[index];
    update(roomId, (r) => ({ ...r, [kind]: r[kind].filter((x) => x.id !== id) }));
    say(tr.deleted(item.text), tr.undo, () => update(roomId, (r) => ({ ...r, [kind]: putBack(r[kind], item, index) })));
  };
  const deleteSub = (roomId, taskId, subId) => {
    const subs = rooms.find((r) => r.id === roomId).tasks.find((t) => t.id === taskId).subtasks;
    const index = subs.findIndex((s) => s.id === subId);
    updateSubs(roomId, taskId, (l) => l.filter((s) => s.id !== subId));
    say(tr.deleted(subs[index].text), tr.undo, () => updateSubs(roomId, taskId, (l) => putBack(l, subs[index], index)));
  };
  const deleteRoom = (id) => {
    const index = rooms.findIndex((r) => r.id === id);
    const room = rooms[index];
    setRemoving(null);
    setRooms((rs) => rs.filter((r) => r.id !== id));
    go({}, true);
    say(tr.deleted(room.name), tr.undo, () => setRooms((rs) => putBack(rs, room, index)));
  };

  // Typing a start day in the task window: the end day stays, unless it would come first.
  const setPlanStart = (roomId, taskId, date) =>
    updateTask(roomId, taskId, (t) => {
      const { plan, ...rest } = t;
      const keepEnd = date && t.planEndDate && t.planEndDate >= date;
      return { ...rest, planDate: date || null, planEndDate: keepEnd ? t.planEndDate : null };
    });
  const moveTo = (roomId, taskId, date) => updateTask(roomId, taskId, (t) => movePlan(t, date));

  // Dropped a card on the dashboard. `overId` is another card ("room::task"),
  // a column ("col:today") or a day in the small calendar ("day:2026-10-05").
  const movePlannerTask = (activeKey, overId) => {
    const flat = flattenOpenTasks(rooms, today);
    const item = flat.find((x) => x.id === activeKey);
    if (!item || item.pinned) return;
    if (overId.startsWith("day:")) { moveTo(item.roomId, item.taskId, overId.slice(4)); return; }

    const overItem = flat.find((x) => x.id === overId);
    const bucket = overId.startsWith("col:") ? overId.slice(4) : overItem && overItem.bucket;
    if (!bucket) return;
    if (bucket === "later" && item.bucket !== "later") { setPickDay({ roomId: item.roomId, taskId: item.taskId }); return; }

    const order = sortBucketItems(flat.filter((x) => x.bucket === bucket && x.id !== activeKey));
    const at = overItem ? order.findIndex((x) => x.id === overId) : -1;
    order.splice(at === -1 ? order.length : at, 0, item);
    // Only another column changes the day; reordering inside a column keeps it
    // (so an overdue task doesn't silently get a new date).
    const date = { unscheduled: null, today, tomorrow: addDays(today, 1) }[bucket];
    setRooms((rs) => rs.map((r) => ({
      ...r,
      tasks: r.tasks.map((t) => {
        const idx = order.findIndex((x) => x.roomId === r.id && x.taskId === t.id);
        if (idx === -1) return t;
        const moved = r.id === item.roomId && t.id === item.taskId && bucket !== item.bucket;
        return { ...(moved ? movePlan(t, date) : t), planOrder: idx };
      }),
    })));
  };

  // Where the "new room" name field is open: false, "side" (sidebar) or "main".
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const createRoom = () => {
    const name = newName.trim();
    setAdding(false);
    setNewName("");
    if (!name) return;
    const room = { id: uid(), name, ci: freeColor(rooms), tasks: [], materials: [] };
    setRooms((rs) => [...rs, room]);
    go({ view: "room", roomId: room.id });
  };
  const newRoomField = {
    value: newName, onChange: setNewName, onCommit: createRoom,
    onCancel: () => { setAdding(false); setNewName(""); },
    placeholder: tr.roomNamePlaceholder,
  };

  const share = (tasks) => (tasks.length ? Math.round((tasks.filter(taskComplete).length / tasks.length) * 100) : 0);
  const pct = (r) => share(r.tasks);
  const overall = share(rooms.flatMap((r) => r.tasks));
  const toBuy = rooms.reduce((n, r) => n + r.materials.filter((m) => !m.done).length, 0);
  const syncLabel = status === "live" ? tr.live : status === "offline" ? tr.offline : tr.connecting;

  if (!isConfigured) return <SetupNotice />;

  const navItem = (to, IconFor, label, count) => (
    <button type="button" className={"home-btn" + (view === to ? " active" : "")} aria-current={view === to ? "page" : undefined}
      onClick={() => { go({ view: to }); setNavOpen(false); }}>
      <IconFor aria-hidden="true" /> {label}
      {count > 0 && <span className="nav-count">{count}</span>}
    </button>
  );
  const activeColor = active && colorAt(active.ci ?? rooms.indexOf(active));

  return (
    <Tr.Provider value={tr}>
    <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>{tr.skip}</a>
    <div className="reno">
      <header className="mobile-bar">
        <button
          ref={menuBtnRef}
          type="button"
          className={"mobile-menu-btn" + (drawerOpen ? " open" : "")}
          aria-label={drawerOpen ? tr.closeMenu : tr.openMenu}
          aria-expanded={drawerOpen}
          aria-controls="reno-nav"
          onClick={() => setNavOpen((o) => !o)}
        >
          <span aria-hidden="true"><i /><i /></span>
        </button>
        <div className="brand mobile-brand">
          <div className="brand-mark"><Icon.brandMark /></div>
          <span className="brand-name">RenoList</span>
        </div>
        {view !== "home" && <span className="mobile-bar-pct">{overall}%</span>}
      </header>

      {/* ---------------- sidebar ---------------- */}
      <aside
        id="reno-nav"
        ref={sideRef}
        className={"side" + (drawerOpen ? " open" : "")}
        style={{ width: sidebarWidth, flex: `0 0 ${sidebarWidth}px` }}
      >
       <div className="side-core">
        <Glide to=".home-btn.active, .room-btn.active" />
        <div className="brand">
          <div className="brand-mark"><Icon.brandMark /></div>
          <span className="brand-name">RenoList</span>
        </div>
        {loaded && rooms.length > 0 && (
          <button type="button" className="btn solid side-add" onClick={() => setQuickAdd(true)}>{tr.addTaskTitle}<Icon.plus aria-hidden="true" /></button>
        )}

        {navItem("home", Icon.home, tr.dashboard)}
        {navItem("calendar", Icon.calendar, tr.calendar)}
        {navItem("shopping", Icon.cart, tr.shopping, toBuy)}

        <button
          type="button"
          className={"rooms-toggle" + (roomsOpen ? " open" : "")}
          aria-expanded={roomsOpen}
          onClick={() => setRoomsOpen((o) => !o)}
        >
          {tr.rooms}
          <Icon.caret className="rooms-toggle-caret" />
        </button>

        {loaded && roomsOpen && (
          <div>
            <DragList items={rooms} onReorder={setRooms}>
              {rooms.map((r, i) => (
                <RoomRow
                  key={r.id}
                  room={r}
                  ci={r.ci ?? i}
                  tasksDone={r.tasks.filter(taskComplete).length}
                  tasksTotal={r.tasks.length}
                  active={active === r}
                  onSelect={() => { go({ view: "room", roomId: r.id }); setNavOpen(false); }}
                  onPickColor={(ci) => update(r.id, (x) => ({ ...x, ci }))}
                />
              ))}
            </DragList>
            {adding === "side" ? (
              <NewRoomInput field={newRoomField} />
            ) : (
              <button className="add-room" onClick={() => setAdding("side")}>
                <Icon.plus /> {tr.newRoom}
              </button>
            )}
          </div>
        )}

        <div className="side-foot">
          {loaded && view !== "home" && (
            <div className="overall">
              <div className="overall-top">
                <span className="overall-lbl">{tr.wholeProject}</span>
                <span className="overall-pct">{overall}%</span>
              </div>
              <ProjectBar rooms={rooms} />
            </div>
          )}
          {navItem("settings", Icon.settings, tr.settings)}
        </div>
       </div>
      </aside>

      <div
        className="side-resizer"
        onMouseDown={startSidebarResize}
        onTouchStart={startSidebarResize}
        role="separator"
        aria-orientation="vertical"
        aria-label={tr.resize}
      />

      {/* ---------------- main ---------------- */}
      {loadFailed ? (
        <main className="main" id="main" tabIndex={-1}>
          <div className="blank" role="alert">
            <h2>{tr.loadFailedTitle}</h2>
            <p>{tr.loadFailedBody}</p>
            <button type="button" className="btn solid" onClick={load}>{tr.retry}</button>
          </div>
        </main>
      ) : !loaded ? (
        <main className="main loading"><div className="spinner" /></main>
      ) : view === "settings" ? (
        <Settings
          tr={tr}
          lang={lang}
          onSetLang={setLang}
          theme={theme}
          onSetTheme={setTheme}
          status={status}
          syncLabel={syncLabel}
          commenterName={commenterName}
          onSetCommenterName={setCommenterName}
        />
      ) : rooms.length === 0 ? (
        <main className="main" id="main" tabIndex={-1}>
          <div className="blank">
            <h2>{tr.noRoomsTitle}</h2>
            <p>{tr.noRoomsBody}</p>
            {adding === "main" ? (
              <NewRoomInput field={newRoomField} />
            ) : (
              <button type="button" className="btn solid" onClick={() => setAdding("main")}>
                <Icon.plus aria-hidden="true" />{tr.addFirstRoom}
              </button>
            )}
          </div>
        </main>
      ) : view === "calendar" ? (
        <CalendarView rooms={rooms} today={today} tr={tr} isPhone={isPhone} onOpenDetail={openTask} onSetDate={moveTo} />
      ) : view === "shopping" ? (
        <Shopping
          rooms={rooms}
          tr={tr}
          onToggle={(roomId, id) => {
            const m = rooms.find((r) => r.id === roomId).materials.find((x) => x.id === id);
            updateMaterial(roomId, id, { done: !m.done });
            if (!m.done) say(`${m.text}: ${tr.boughtWord}`, tr.undo, () => updateMaterial(roomId, id, { done: false }));
            else setToast(null);
          }}
          onAmount={(roomId, id, amount) => updateMaterial(roomId, id, { amount })}
          onOpenRoom={(id) => go({ view: "room", roomId: id })}
        />
      ) : active ? (
        <main className="main" id="main" tabIndex={-1} key={active.id}>
          <RoomHeader
            room={active}
            color={activeColor}
            pct={pct(active)}
            tr={tr}
            onPickColor={(ci) => update(active.id, (r) => ({ ...r, ci }))}
            onRename={(name) => update(active.id, (r) => ({ ...r, name }))}
            onDelete={() => setRemoving(active.id)}
          />
          <div className="cols">
            <ListColumn
              kind="task"
              color={activeColor}
              today={today}
              tr={tr}
              items={active.tasks}
              onAdd={(text) => addTask(active.id, text)}
              onToggle={(id) => toggleTask(active.id, id)}
              onDelete={(id) => deleteItem(active.id, "tasks", id)}
              onReorderList={(tasks) => update(active.id, (r) => ({ ...r, tasks }))}
              onOpenDetail={(taskId) => openTask(active.id, taskId)}
            />
            <ListColumn
              kind="material"
              color={activeColor}
              today={today}
              tr={tr}
              items={active.materials}
              onAdd={(text, amount) => update(active.id, (r) => ({ ...r, materials: [...r.materials, { id: uid(), text, done: false, amount }] }))}
              onToggle={(id) => updateMaterial(active.id, id, { done: !active.materials.find((m) => m.id === id).done })}
              onDelete={(id) => deleteItem(active.id, "materials", id)}
              onRename={(id, text) => updateMaterial(active.id, id, { text })}
              onReorderList={(materials) => update(active.id, (r) => ({ ...r, materials }))}
              onAmount={(id, amount) => updateMaterial(active.id, id, { amount })}
            />
          </div>
        </main>
      ) : (
        <Home
          rooms={rooms}
          today={today}
          pct={pct}
          overall={overall}
          tr={tr}
          adding={adding === "main"}
          newRoomField={newRoomField}
          onAddRoom={() => setAdding("main")}
          onOpenRoom={(id) => go({ view: "room", roomId: id })}
          onToggleTask={toggleTask}
          onOpenDetail={openTask}
          onMoveTask={movePlannerTask}
          onOpenCalendar={() => go({ view: "calendar" })}
        />
      )}
    </div>

    {loaded && rooms.length > 0 && view !== "settings" && !windowOpen && !drawerOpen && (
      <button type="button" className="fab" onClick={() => setQuickAdd(true)}><Icon.plus aria-hidden="true" />{tr.addTask}</button>
    )}

    {quickAdd && (
      <QuickAdd
        rooms={rooms}
        startRoomId={active ? active.id : rooms[0].id}
        today={today}
        tr={tr}
        onClose={() => setQuickAdd(false)}
        onAdd={(roomId, text, date) => {
          const task = addTask(roomId, text, date);
          setQuickAdd(false);
          say(tr.taskAdded(text), tr.open, () => openTask(roomId, task.id));
        }}
      />
    )}
    {pickTask && (
      <PickDay task={pickTask} today={today} tr={tr} onClose={() => setPickDay(null)}
        onPick={(date) => { moveTo(pickDay.roomId, pickDay.taskId, date); setPickDay(null); }} />
    )}
    {removingRoom && (
      <ConfirmRoom room={removingRoom} tr={tr} onClose={() => setRemoving(null)} onConfirm={() => deleteRoom(removingRoom.id)} />
    )}
    {detailTask && (
      <TaskDetailModal
        task={detailTask}
        room={detailRoom}
        color={colorAt(detailRoom.ci ?? rooms.indexOf(detailRoom))}
        today={today}
        tr={tr}
        commenterName={commenterName}
        onSaveName={setCommenterName}
        onClose={closeTask}
        onOpenRoom={() => (active === detailRoom ? closeTask() : go({ view: "room", roomId: detailRoom.id }))}
        onDelete={(taskId) => { closeTask(); deleteItem(detailRoom.id, "tasks", taskId); }}
        onRename={(taskId, text) => updateTask(detailRoom.id, taskId, (t) => ({ ...t, text }))}
        onSetStatus={(taskId, key) => updateTask(detailRoom.id, taskId, (t) => ({ ...t, done: key === "done", status: key }))}
        onMoveDate={(taskId, date) => moveTo(detailRoom.id, taskId, date)}
        onSetPlanDate={(taskId, date) => setPlanStart(detailRoom.id, taskId, date)}
        onSetPlanEnd={(taskId, end) => updateTask(detailRoom.id, taskId, (t) => ({ ...t, planEndDate: end || null }))}
        onTogglePin={(taskId, pinned) => updateTask(detailRoom.id, taskId, (t) => ({ ...t, pinned }))}
        onAddSub={(taskId, text) => updateSubs(detailRoom.id, taskId, (l) => [...l, { id: uid(), text, done: false }])}
        onToggleSub={(taskId, id) => updateSubs(detailRoom.id, taskId, (l) => l.map((s) => (s.id === id ? { ...s, done: !s.done } : s)))}
        onDeleteSub={(taskId, id) => deleteSub(detailRoom.id, taskId, id)}
        onRenameSub={(taskId, id, text) => updateSubs(detailRoom.id, taskId, (l) => l.map((s) => (s.id === id ? { ...s, text } : s)))}
        onReorderSub={(taskId, subs) => updateSubs(detailRoom.id, taskId, () => subs)}
        onAddComment={(taskId, text, author) => updateTask(detailRoom.id, taskId, (t) => ({
          ...t, comments: [...(t.comments || []), { id: uid(), author, text, ts: Date.now() }],
        }))}
      />
    )}

    {loaded && status === "offline" && (
      <div className="unsaved" role="alert">
        <span>{tr.unsaved}</span>
        <button type="button" onClick={save}>{tr.retryNow}</button>
      </div>
    )}
    <div className="toasts" role="status">
      {toast && <Toast key={toast.id} toast={toast} onDone={() => setToast((t) => (t === toast ? null : t))} />}
    </div>
    </Tr.Provider>
  );
}
