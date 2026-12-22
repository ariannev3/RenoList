import { useState, useEffect, useRef } from "react";
import { supabase, isConfigured } from "./supabaseClient";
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

// Soft pastel palettes, one per room. New rooms cycle through these.
const ROOM_COLORS = [
  { key: "pink",   dot: "#F8B6D9", chip: "#FCE3F0", ring: "#F9C7E1", ink: "#7A3560" },
  { key: "olive",  dot: "#9AAB64", chip: "#E4E8D2", ring: "#B9C591", ink: "#47512A" },
  { key: "blue",   dot: "#B6CAEB", chip: "#E4EBF8", ring: "#CBDAF1", ink: "#33517E" },
  { key: "yellow", dot: "#F6D868", chip: "#FBF0C7", ring: "#F8E29A", ink: "#7A5D12" },
];
const colorAt = (i) => ROOM_COLORS[i % ROOM_COLORS.length];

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
    overview: "Overview", wholeProjectTasks: "Whole project — tasks complete",
    roomsCount: (n) => `${n} room${n === 1 ? "" : "s"} · renovation progress`,
    tasksWord: "tasks", materialsWord: "materials", doneWord: "done", boughtWord: "bought",
    tasksColTitle: "Tasks", materialsColTitle: "Materials",
    addTaskPh: "Add a task…", addMaterialPh: "Add a material…", amount: "Amount", material: "Material",
    noTasksYet: "No tasks yet — add the first job for this room.",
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
    connecting: "Connecting…", live: "Live · shared board", offline: "Offline — not saving",
    settingsTitle: "Settings", settingsSubtitle: "Preferences for this device",
    languageLbl: "Language", languageSub: "Changes the text shown throughout the board on this device.",
    english: "English", dutch: "Nederlands",
    statusLbl: "Board status", statusSub: "Whether changes are syncing to the shared database.",
    planner: "Planner", plannerSub: "Drag your open tasks into when you want to do them. Dates move along by themselves.",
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
  },
  nl: {
    dashboard: "Dashboard", settings: "Instellingen", rooms: "Kamers", newRoom: "Nieuwe kamer",
    roomNamePlaceholder: "Kamernaam…", wholeProject: "Hele project",
    overview: "Overzicht", wholeProjectTasks: "Hele project — taken voltooid",
    roomsCount: (n) => `${n} kamer${n === 1 ? "" : "s"} · renovatievoortgang`,
    tasksWord: "taken", materialsWord: "materialen", doneWord: "klaar", boughtWord: "gekocht",
    tasksColTitle: "Taken", materialsColTitle: "Materialen",
    addTaskPh: "Taak toevoegen…", addMaterialPh: "Materiaal toevoegen…", amount: "Aantal", material: "Materiaal",
    noTasksYet: "Nog geen taken — voeg de eerste klus voor deze kamer toe.",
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
    connecting: "Verbinden…", live: "Live · gedeeld bord", offline: "Offline — wordt niet opgeslagen",
    settingsTitle: "Instellingen", settingsSubtitle: "Voorkeuren voor dit apparaat",
    languageLbl: "Taal", languageSub: "Wijzigt de tekst die op het bord wordt getoond op dit apparaat.",
    english: "English", dutch: "Nederlands",
    statusLbl: "Bordstatus", statusSub: "Of wijzigingen worden gesynchroniseerd met de gedeelde database.",
    planner: "Planning", plannerSub: "Sleep je openstaande taken naar wanneer je ze wilt doen. Datums schuiven vanzelf mee.",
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
  },
};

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
    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" {...p}>
      <path d="M12 3.3l8.5 6.9a1 1 0 01.37.78V19.5a1.2 1.2 0 01-1.2 1.2H15v-6.2a1 1 0 00-1-1h-4a1 1 0 00-1 1v6.2H4.33a1.2 1.2 0 01-1.2-1.2v-8.52a1 1 0 01.37-.78L12 3.3z" />
    </svg>
  ),
  home: (p) => (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" {...p}>
      <path d="M4 11l8-7 8 7v9a1 1 0 01-1 1h-4v-6H9v6H5a1 1 0 01-1-1v-9z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  ),
  rooms: (p) => (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" {...p}>
      <rect x="3" y="3" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
      <rect x="13" y="3" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
      <rect x="3" y="13" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
      <rect x="13" y="13" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  ),
  settings: (p) => (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" {...p}>
      <path
        d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.43.992a7.723 7.723 0 010 .255c-.008.378.137.75.43.99l1.004.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a7.688 7.688 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.281z"
        stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
      />
      <path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  check: (p) => (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" {...p}>
      <path d="M5 12.5l4.5 4.5L19 7" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  plus: (p) => (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" {...p}>
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),
  calendar: (p) => (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" {...p}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" stroke="currentColor" strokeWidth="1.8" />
      <path d="M3.5 10h17M8 3v4M16 3v4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  ),
  chevL: (p) => (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" {...p}>
      <path d="M15 5l-7 7 7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  chevR: (p) => (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" {...p}>
      <path d="M9 5l7 7-7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  menu: (p) => (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" {...p}>
      <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),
  x: (p) => (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" {...p}>
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),
  send: (p) => (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" {...p}>
      <path d="M12 19V5M6 11l6-6 6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  comment: (p) => (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" {...p}>
      <path d="M4 5.5h16v10H9.5L5 19.5v-4H4v-10z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  ),
  pencil: (p) => (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" {...p}>
      <path d="M4 20h4L18.5 9.5a2 2 0 000-2.8l-1.2-1.2a2 2 0 00-2.8 0L4 16v4z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  ),
  pin: (p) => (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" {...p}>
      <path d="M9 4h6l-1 6 3 3v2H7v-2l3-3-1-6z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M12 15v5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  ),
  tasks: (p) => (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" {...p}>
      <path d="M4 6h10M4 12h10M4 18h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M18 6l1.5 1.5L22 5M18 12l1.5 1.5L22 11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  cart: (p) => (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" {...p}>
      <path d="M3 4h2l2 12h11l2-8H7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="9" cy="20" r="1.4" fill="currentColor" />
      <circle cx="18" cy="20" r="1.4" fill="currentColor" />
    </svg>
  ),
  caret: (p) => (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" {...p}>
      <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  grip: (p) => (
    <svg viewBox="0 0 24 24" width="18" height="18" {...p}>
      <circle cx="9" cy="5" r="2" fill="currentColor" />
      <circle cx="15" cy="5" r="2" fill="currentColor" />
      <circle cx="9" cy="12" r="2" fill="currentColor" />
      <circle cx="15" cy="12" r="2" fill="currentColor" />
      <circle cx="9" cy="19" r="2" fill="currentColor" />
      <circle cx="15" cy="19" r="2" fill="currentColor" />
    </svg>
  ),
};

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
  return (
    <button
      type="button"
      className={"box" + (done ? " on" : "") + (small ? " sub" : "") + (disabled ? " disabled" : "")}
      style={{ "--dot": color.dot, "--chip": color.chip, "--tick": color.ink }}
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      aria-pressed={done}
      aria-label={done ? "Mark not done" : "Mark done"}
    >
      {done && <Icon.check />}
    </button>
  );
}

/* --------------------- click-to-edit text -------------------------- */
function EditableText({ value, onSave, className }) {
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
    <span className={className} onClick={start} title="Click to edit">{value}</span>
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
            <i style={{ width: pct + "%", background: color.dot }} />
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
const LATER_DEFAULT_DAYS = 7;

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
function flattenOpenTasks(rooms, today) {
  const flat = [];
  rooms.forEach((r, ri) => {
    const color = colorAt(r.ci ?? ri);
    (r.tasks || []).forEach((t) => {
      if (taskComplete(t)) return;
      flat.push({
        id: `${r.id}::${t.id}`,
        roomId: r.id, taskId: t.id, roomName: r.name, color,
        text: t.text, subtasks: t.subtasks || [], comments: t.comments || [], status: t.status,
        planDate: t.planDate || null, bucket: planBucket(t.planDate, today),
        overdue: !!t.planDate && t.planDate < today, order: t.planOrder ?? 0, pinned: !!t.pinned,
      });
    });
  });
  return flat;
}

// Date shown on a planner card: only when it adds information (a "Later" date,
// or how long an overdue task has been waiting).
function PlanDateBadge({ item, tr }) {
  if (!item.planDate || !(item.overdue || item.bucket === "later")) return null;
  return (
    <span className={"planner-card-date" + (item.overdue ? " overdue" : "")}>
      {item.overdue ? `${tr.overdue} · ` : ""}{formatPlanDate(item.planDate, tr.locale)}
    </span>
  );
}

function PlannerDropZone({ bucket }) {
  const { setNodeRef, isOver } = useDroppable({ id: "col:" + bucket });
  return <div ref={setNodeRef} className={"planner-dropzone" + (isOver ? " over" : "")} />;
}

function PlannerCard({ item, tr, onToggle, onOpenDetail }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  const subs = item.subtasks || [];
  const subsDone = subs.filter((s) => s.done).length;
  return (
    <div
      ref={setNodeRef}
      style={dragStyle(transform, transition, isDragging)}
      className="planner-card"
      {...attributes}
      {...listeners}
    >
      <div className="planner-card-main">
        <StatusPill statusKey={taskStatusKey({ done: false, status: item.status })} tr={tr} />
        <div className="planner-card-row">
          <Check done={false} color={item.color} onClick={() => onToggle(item.roomId, item.taskId)} />
          <button
            type="button"
            className="planner-card-text task-title-btn"
            onClick={() => onOpenDetail(item.roomId, item.taskId)}
          >
            {item.text}
          </button>
        </div>
        <div className="planner-card-sub">
          <span className="planner-card-room">
            <span className="planner-card-dot" style={{ background: item.color.dot }} />
            {item.roomName}
          </span>
          <PlanDateBadge item={item} tr={tr} />
        </div>
        <TaskCardFooter subsDone={subsDone} subsTotal={subs.length} commentsTotal={(item.comments || []).length} color={item.color} tr={tr} />
      </div>
    </div>
  );
}

// A plain, non-interactive visual copy of a card used only inside DragOverlay.
// DragOverlay portals this to the document body and moves it with the pointer,
// so it stays visible and correctly positioned no matter which column it's
// dragged over — unlike the real card, which only shifts within its own list.
function PlannerCardPreview({ item, tr }) {
  const subs = item.subtasks || [];
  const subsDone = subs.filter((s) => s.done).length;
  return (
    <div className="planner-card planner-card-preview">
      <div className="planner-card-main">
        <StatusPill statusKey={taskStatusKey({ done: false, status: item.status })} tr={tr} />
        <div className="planner-card-row">
          <span className="box" style={{ "--dot": item.color.dot, "--chip": item.color.chip }} />
          <span className="planner-card-text">{item.text}</span>
        </div>
        <div className="planner-card-sub">
          <span className="planner-card-room">
            <span className="planner-card-dot" style={{ background: item.color.dot }} />
            {item.roomName}
          </span>
          <PlanDateBadge item={item} tr={tr} />
        </div>
        <TaskCardFooter subsDone={subsDone} subsTotal={subs.length} commentsTotal={(item.comments || []).length} color={item.color} tr={tr} />
      </div>
    </div>
  );
}

// The unscheduled pool grouped by room, collapsed by default — click a room
// to reveal its open tasks (and drag them out to plan them).
function PlannerRoomGroup({ room, items, tr, expanded, onToggleExpand, onToggleTask, onOpenDetail }) {
  return (
    <div className="planner-room-group">
      <button type="button" className="planner-room-head" onClick={onToggleExpand}>
        <span className="planner-room-dot" style={{ background: room.color.dot }} />
        <span className="planner-room-name">{room.name}</span>
        <span className="planner-room-count">{items.length}</span>
        <Icon.caret className={"planner-room-caret" + (expanded ? " open" : "")} />
      </button>
      {expanded && (
        <div className="planner-room-tasks">
          {items.map((item) => (
            <PlannerCard key={item.id} item={item} tr={tr} onToggle={onToggleTask} onOpenDetail={onOpenDetail} />
          ))}
        </div>
      )}
    </div>
  );
}

function Planner({ rooms, today, tr, onToggleTask, onOpenDetail, onMove, onOpenCalendar }) {
  const flat = flattenOpenTasks(rooms, today);
  const byBucket = {};
  PLAN_BUCKETS.forEach((b) => {
    byBucket[b] = sortBucketItems(flat.filter((x) => x.bucket === b));
  });

  // Which rooms are expanded in the Unscheduled tray (collapsed by default).
  const [expandedRooms, setExpandedRooms] = useState(() => new Set());
  const toggleRoomExpanded = (roomId) =>
    setExpandedRooms((prev) => {
      const next = new Set(prev);
      next.has(roomId) ? next.delete(roomId) : next.add(roomId);
      return next;
    });

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // Track which card is being dragged so we can render a floating preview of it
  // (DragOverlay) — without this, the card only nudges within its own column
  // and can appear to vanish while it's dragged over a different column.
  const [activeItem, setActiveItem] = useState(null);
  const handleStart = ({ active }) => {
    setActiveItem(flat.find((x) => x.id === active.id) || null);
  };
  const handleEnd = ({ active, over }) => {
    setActiveItem(null);
    if (!over || active.id === over.id) return;
    onMove(active.id, over.id);
  };
  const handleCancel = () => setActiveItem(null);

  const labels = {
    unscheduled: tr.bucketUnscheduled, today: tr.bucketToday,
    tomorrow: tr.bucketTomorrow, later: tr.bucketLater,
  };

  // Group the unscheduled pool by room, preserving room order, skipping empty rooms.
  const unscheduledByRoom = rooms
    .map((r, ri) => ({
      room: { id: r.id, name: r.name, color: colorAt(r.ci ?? ri) },
      items: byBucket.unscheduled.filter((x) => x.roomId === r.id),
    }))
    .filter((g) => g.items.length > 0);

  const visibleUnscheduledIds = unscheduledByRoom
    .filter((g) => expandedRooms.has(g.room.id))
    .flatMap((g) => g.items.map((x) => x.id));

  return (
    <section className="planner">
      <div className="planner-head">
        <h2>{tr.planner}</h2>
        <p>{tr.plannerSub}</p>
      </div>
      <DndContext
        sensors={sensors}
        collisionDetection={plannerCollisionDetection}
        onDragStart={handleStart}
        onDragEnd={handleEnd}
        onDragCancel={handleCancel}
      >
        <div className="planner-grid">
          {PLAN_BUCKETS.map((bucket) => {
            const isTray = bucket === "unscheduled";
            return (
              <div key={bucket} className={"planner-col" + (isTray ? " tray" : "")}>
                <div className="planner-col-head">
                  <span>{labels[bucket]}</span>
                  <span className="planner-count">{byBucket[bucket].length}</span>
                </div>

                {isTray ? (
                  <SortableContext items={visibleUnscheduledIds} strategy={verticalListSortingStrategy}>
                    <div className="planner-col-body">
                      {unscheduledByRoom.length === 0 && (
                        <p className="planner-empty">{tr.plannerEmptyPool}</p>
                      )}
                      {unscheduledByRoom.map((g) => (
                        <PlannerRoomGroup
                          key={g.room.id}
                          room={g.room}
                          items={g.items}
                          tr={tr}
                          expanded={expandedRooms.has(g.room.id)}
                          onToggleExpand={() => toggleRoomExpanded(g.room.id)}
                          onToggleTask={onToggleTask}
                          onOpenDetail={onOpenDetail}
                        />
                      ))}
                      <PlannerDropZone bucket={bucket} />
                    </div>
                  </SortableContext>
                ) : (
                  <SortableContext items={byBucket[bucket].map((x) => x.id)} strategy={verticalListSortingStrategy}>
                    {bucket === "later" ? (
                      <div className="planner-col-body">
                        <MiniCalendar rooms={rooms} today={today} tr={tr} laterItems={byBucket.later}
                          onOpenDetail={onOpenDetail} onOpenCalendar={onOpenCalendar} />
                        <PlannerDropZone bucket={bucket} />
                      </div>
                    ) : (
                    <div className="planner-col-body">
                      {byBucket[bucket].length === 0 && (
                        <p className="planner-empty">{tr.plannerEmptyBucket}</p>
                      )}
                      {byBucket[bucket].map((item) => (
                        <PlannerCard key={item.id} item={item} tr={tr} onToggle={onToggleTask} onOpenDetail={onOpenDetail} />
                      ))}
                      <PlannerDropZone bucket={bucket} />
                    </div>
                    )}
                  </SortableContext>
                )}
              </div>
            );
          })}
        </div>
        <DragOverlay>
          {activeItem ? <PlannerCardPreview item={activeItem} tr={tr} /> : null}
        </DragOverlay>
      </DndContext>
    </section>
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
const chipVars = (color) => ({ "--c-bg": color.chip, "--c-dot": color.dot, "--c-ink": color.ink });

// A one-line task chip in the room colour, Google-Calendar style. Click opens
// the full task window; drag moves it to another day.
function CalChip({ item, today, onOpen, showRoom }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: "cal:" + item.id, data: { item }, disabled: item.pinned });
  const overdue = !item.done && item.planDate && item.planDate < today;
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
  const BAR_H = 20, BAR_GAP = 3, BAR_TOP = 34;
  const allDated = datedTasks(rooms);
  const isRanged = (it) => it.planEndDate && it.planEndDate > it.planDate;
  const singleItems = allDated.filter((it) => !isRanged(it));
  const rangedItems = allDated.filter(isRanged);
  const byDay = groupByDay(singleItems);
  const dayDiff = (a, b) => Math.round((new Date(b + "T00:00") - new Date(a + "T00:00")) / 86400000);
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
      <h1 className="title">{tr.calendar}</h1>
      <div className="cal-nav">
        <button type="button" className="cal-today-btn" onClick={() => setYm(ymOf(today))}>{tr.bucketToday}</button>
        <button type="button" className="cal-arrow" aria-label={tr.prevMonth} onClick={() => setYm((v) => shiftYm(v, -1))}><Icon.chevL /></button>
        <button type="button" className="cal-arrow" aria-label={tr.nextMonth} onClick={() => setYm((v) => shiftYm(v, 1))}><Icon.chevR /></button>
        <span className="cal-month">{monthLabel}</span>
      </div>
    </div>
  );

  // Phones: a scrolling list of the days that have tasks, instead of a cramped grid.
  if (isPhone) {
    const monthPrefix = `${ym.y}-${pad2(ym.m + 1)}`;
    const byDayPhone = groupByDay([
      ...singleItems,
      ...rangedItems.flatMap((it) => {
        const out = []; let d = it.planDate;
        while (d <= it.planEndDate) { out.push({ ...it, planDate: d }); d = addDays(d, 1); }
        return out;
      }),
    ]);
    const days = Object.keys(byDayPhone).filter((k) => k.startsWith(monthPrefix)).sort();
    return (
      <main className="main cal-main">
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
    <main className="main cal-main">
      {header}
      <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragItem(null)}>
        <div className="cal-layout">
          <CalTray items={unscheduled} today={today} tr={tr} onOpen={onOpenDetail} />
          <div className="cal-grid">
            <div className="cal-weekdays">{weekdayLabels.map((w) => <span key={w}>{w}</span>)}</div>
            {weeks.map((week) => {
              const { segs, laneCount } = weekSegments(week);
              return (
                <div className="cal-week" key={week[0]} style={{ position: "relative", "--bars-h": laneCount * (BAR_H + BAR_GAP) + "px" }}>
                  {segs.map((seg, i) => (
                    <button
                      key={seg.it.id + ":" + i}
                      type="button"
                      className={"cal-bar" + (seg.it.done ? " done" : "") + (seg.roundL ? "" : " cont-l") + (seg.roundR ? "" : " cont-r")}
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
        <DragOverlay dropAnimation={null}>
          {dragItem ? (
            <div className="cal-chip cal-chip-overlay" style={chipVars(dragItem.color)}>
              <span className="cal-chip-text">{dragItem.text}</span>
            </div>
          ) : null}
        </DragOverlay>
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
        {items.slice(0, 3).map((x) => <i key={x.id} style={{ background: x.color.dot }} />)}
      </span>
    </div>
  );
}

function PlannerChip({ item, tr, onOpenDetail }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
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
      <span className="planner-chip-date">{formatPlanDate(item.planDate, tr.locale)}</span>
      <span className="cal-chip-text">{item.text}</span>
    </button>
  );
}

function MiniCalendar({ rooms, today, tr, laterItems, onOpenDetail, onOpenCalendar }) {
  const [ym, setYm] = useState(() => ymOf(today));
  const weeks = monthWeeks(ym.y, ym.m);
  const byDay = groupByDay(datedTasks(rooms).filter((x) => !x.done));
  const label = new Date(ym.y, ym.m, 1).toLocaleDateString(tr.locale, { month: "long", year: "numeric" });
  const letters = weeks[0].map((k) => {
    const [y, m, d] = k.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(tr.locale, { weekday: "narrow" });
  });
  const UPCOMING = 4;
  return (
    <div className="mini-cal">
      <div className="mini-cal-head">
        <button type="button" className="cal-arrow sm" aria-label={tr.prevMonth} onClick={() => setYm((v) => shiftYm(v, -1))}><Icon.chevL /></button>
        <span>{label}</span>
        <button type="button" className="cal-arrow sm" aria-label={tr.nextMonth} onClick={() => setYm((v) => shiftYm(v, 1))}><Icon.chevR /></button>
      </div>
      <div className="mini-cal-grid">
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
      <button type="button" className="mini-cal-open" onClick={onOpenCalendar}>
        <Icon.calendar width={15} height={15} aria-hidden="true" /> {tr.openCalendar} →
      </button>
    </div>
  );
}

/* ----------------------------- subtask row ------------------------- */
function SubtaskRow({ sub, taskId, color, onToggle, onDelete, onRename }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: sub.id });
  return (
    <li ref={setNodeRef} style={dragStyle(transform, transition, isDragging)}
        className={"subitem" + (sub.done ? " done" : "")}>
      <button className="grip grip-sm" {...attributes} {...listeners} aria-label="Drag to reorder">
        <Icon.grip />
      </button>
      <Check small done={sub.done} color={color} onClick={() => onToggle(taskId, sub.id)} />
      <EditableText className="item-text" value={sub.text} onSave={(t) => onRename(taskId, sub.id, t)} />
      <button className="del" onClick={() => onDelete(taskId, sub.id)} aria-label="Delete subtask">
        <Icon.x />
      </button>
    </li>
  );
}

/* ----------------------------- task row ---------------------------- */
function TaskRow({ task, color, tr, onToggle, onDelete, onOpenDetail }) {
  const subs = task.subtasks || [];
  const subsDone = subs.filter((s) => s.done).length;
  const commentsTotal = (task.comments || []).length;
  const complete = taskComplete(task);
  const statusKey = taskStatusKey(task);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id });

  return (
    <li ref={setNodeRef} style={dragStyle(transform, transition, isDragging)} className="task-wrap">
      <div
        className={"task-card" + (complete ? " done" : "")}
        {...attributes}
        {...listeners}
      >
        {/* Status + delete sit on the title row when the card is wide enough,
            and on their own row above the title on narrow cards (phones), so
            long titles don't get squeezed. CSS container queries pick one. */}
        <div className="task-card-head card-narrow-only">
          <StatusPill statusKey={statusKey} tr={tr} />
          <button className="del" onClick={() => onDelete(task.id)} aria-label="Delete">
            <Icon.x />
          </button>
        </div>
        <div className="task-card-top">
          <Check done={complete} color={color} onClick={() => onToggle(task.id)} />
          <button type="button" className="item-text task-title-btn task-title-grow" onClick={() => onOpenDetail(task.id)}>
            {task.text}
          </button>
          <span className="card-wide-only card-title-status"><StatusPill statusKey={statusKey} tr={tr} /></span>
          <button className="del card-wide-only" onClick={() => onDelete(task.id)} aria-label="Delete">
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
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  return (
    <li ref={setNodeRef} style={dragStyle(transform, transition, isDragging)}
        className={"item" + (item.done ? " done" : "")}>
      <button className="grip" {...attributes} {...listeners} aria-label="Drag to reorder">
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
          aria-label="Amount"
        />
      </span>
      <button className="del" onClick={() => onDelete(item.id)} aria-label="Delete">
        <Icon.x />
      </button>
    </li>
  );
}

/* ----------------------------- room row ---------------------------- */
function RoomRow({ room, ci, active, editing, editName, onSelect, onStartEdit, onEditChange, onEditCommit, onDelete, onPickColor, tasksDone, tasksTotal }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: room.id });
  return (
    <div ref={setNodeRef} style={dragStyle(transform, transition, isDragging)}
         className={"room-btn" + (active ? " active" : "")}
         onClick={() => !editing && onSelect()}
         {...attributes}
         {...listeners}>
      <ColorPicker ci={ci} onPick={onPickColor} />
      {editing ? (
        <input autoFocus className="name-input" value={editName}
               onChange={(e) => onEditChange(e.target.value)}
               onKeyDown={(e) => e.key === "Enter" && onEditCommit()}
               onBlur={onEditCommit} />
      ) : (
        <span className="room-name">{room.name}</span>
      )}
      {active && !editing ? (
        <span className="room-tools">
          <button onClick={(e) => { e.stopPropagation(); onStartEdit(); }} aria-label="Rename room"><Icon.pencil /></button>
          <button onClick={(e) => { e.stopPropagation(); onDelete(); }} aria-label="Delete room"><Icon.x /></button>
        </span>
      ) : (!editing && (
        <span className="room-pill">{tasksDone}/{tasksTotal}</span>
      ))}
    </div>
  );
}

/* --------------------------- colour picker -------------------------- */
function ColorPicker({ ci, onPick, size = "sm" }) {
  const [open, setOpen] = useState(false);
  const n = ROOM_COLORS.length;
  const idx = ((ci ?? 0) % n + n) % n;
  const current = ROOM_COLORS[idx];
  return (
    <span className="color-picker">
      <button
        type="button"
        className={"color-trigger" + (size === "lg" ? " lg" : "")}
        style={{ background: current.dot }}
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
        aria-label="Change room colour"
        aria-expanded={open}
      />
      {open && (
        <>
          <div className="color-pop-backdrop" onClick={(e) => { e.stopPropagation(); setOpen(false); }} />
          <div className="color-pop" onClick={(e) => e.stopPropagation()}>
            {ROOM_COLORS.map((col, i) => (
              <button
                key={col.key}
                type="button"
                className="color-swatch"
                style={{ background: col.dot, color: col.ink }}
                onClick={() => { onPick(i); setOpen(false); }}
                aria-label={col.key}
              >
                {i === idx && <Icon.check />}
              </button>
            ))}
          </div>
        </>
      )}
    </span>
  );
}

/* --------------------------- list column --------------------------- */
function ListColumn({
  kind, color, items, tr, onAdd, onToggle, onDelete, onAmount, onRename, onReorderList, onOpenDetail,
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
    <section className="col">
      <div className="col-head">
        <div className="col-ic" style={{ background: color.chip, color: color.ink }}>
          {isTask ? <Icon.tasks /> : <Icon.cart />}
        </div>
        <span className="col-title">{isTask ? tr.tasksColTitle : tr.materialsColTitle}</span>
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
        <button className="add-btn" style={{ background: color.dot, color: color.ink }} onClick={submit} aria-label="Add">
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

/* ------------------------------ home -------------------------------- */
function Home({ rooms, today, pct, overall, tr, onOpenRoom, onAddRoom, onToggleTask, onOpenDetail, onMoveTask, onOpenCalendar }) {
  return (
    <main className="main">
      <div className="head">
        <div>
          <h1 className="title">{tr.overview}</h1>
          <p className="subtitle">{tr.roomsCount(rooms.length)}</p>
        </div>
      </div>

      <div className="home-overall">
        <div className="home-overall-top">
          <span className="home-overall-lbl">{tr.wholeProjectTasks}</span>
          <span className="home-overall-pct">{overall}%</span>
        </div>
        <div className="bar home-overall-bar">
          <i style={{ width: overall + "%", background: "linear-gradient(90deg,#EFC85F,#EE9BBC,#89B4EF)" }} />
        </div>
      </div>

      <div className="room-grid">
        {rooms.map((r, i) => {
          const c = colorAt(r.ci ?? i);
          const p = pct(r);
          const tDone = r.tasks.filter(taskComplete).length;
          const mDone = r.materials.filter((m) => m.done).length;
          return (
            <button
              key={r.id}
              className="room-card"
              style={{ background: c.chip, color: c.ink }}
              onClick={() => onOpenRoom(r.id)}
            >
              <div className="room-card-top">
                <span className="room-card-name">{r.name}</span>
                <span className="room-card-pct">{p}%</span>
              </div>
              <div className="bar room-card-bar">
                <i style={{ width: p + "%", background: c.dot }} />
              </div>
              <div className="room-card-meta">
                <span>{tDone}/{r.tasks.length} {tr.tasksWord}</span>
                <span>{mDone}/{r.materials.length} {tr.materialsWord}</span>
              </div>
            </button>
          );
        })}

        <button className="room-card room-card-add" onClick={onAddRoom}>
          <Icon.plus />
          <span>{tr.newRoom}</span>
        </button>
      </div>

      <Planner rooms={rooms} today={today} tr={tr} onToggleTask={onToggleTask} onOpenDetail={onOpenDetail} onMove={onMoveTask} onOpenCalendar={onOpenCalendar} />
    </main>
  );
}

/* ---------------------------- settings ------------------------------ */
function Settings({ tr, lang, onSetLang, theme, onSetTheme, status, syncLabel, commenterName, onSetCommenterName }) {
  return (
    <main className="main">
      <div className="head">
        <div>
          <h1 className="title">{tr.settingsTitle}</h1>
          <p className="subtitle">{tr.settingsSubtitle}</p>
        </div>
      </div>

      <div className="settings-list">
        <section className="settings-card">
          <div className="settings-card-head">
            <h2>{tr.languageLbl}</h2>
            <p>{tr.languageSub}</p>
          </div>
          <div className="lang-options">
            <button
              type="button"
              className={"lang-opt" + (lang === "en" ? " active" : "")}
              onClick={() => onSetLang("en")}
            >
              {tr.english}
            </button>
            <button
              type="button"
              className={"lang-opt" + (lang === "nl" ? " active" : "")}
              onClick={() => onSetLang("nl")}
            >
              {tr.dutch}
            </button>
          </div>
        </section>

        <section className="settings-card">
          <div className="settings-card-head">
            <h2>{tr.themeLbl}</h2>
            <p>{tr.themeSub}</p>
          </div>
          <div className="lang-options" role="group" aria-label={tr.themeLbl}>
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

        <section className="settings-card">
          <div className="settings-card-head">
            <h2>{tr.yourNameLbl}</h2>
            <p>{tr.yourNameSub}</p>
          </div>
          <input
            className="settings-input"
            value={commenterName}
            onChange={(e) => onSetCommenterName(e.target.value)}
            placeholder={tr.yourNamePh}
          />
        </section>

        <section className="settings-card">
          <div className="settings-card-head">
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
function timeAgo(ts, tr) {
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60000);
  if (min < 1) return tr === "nl" ? "zojuist" : "just now";
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  const day = Math.floor(hr / 24);
  return `${day}d`;
}

function TaskDetailModal({
  task, room, color, tr, onClose, onRename, onSetStatus, onSetPlanDate, onSetPlanEnd, onTogglePin,
  onAddSub, onToggleSub, onDeleteSub, onRenameSub, onReorderSub, onAddComment,
}) {
  const subs = task.subtasks || [];
  const comments = task.comments || [];
  const displayStatus = taskStatusKey(task);

  const [subText, setSubText] = useState("");
  const [commentText, setCommentText] = useState("");

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submitSub = () => {
    const t = subText.trim();
    if (t) onAddSub(task.id, t);
    setSubText("");
  };
  const submitComment = () => {
    const t = commentText.trim();
    if (t) onAddComment(task.id, t);
    setCommentText("");
  };

  const subsDone = subs.filter((s) => s.done).length;

  return (
    <div className="reno detail-overlay" onClick={onClose}>
      <div className="detail-card" onClick={(e) => e.stopPropagation()}>
        <div className="detail-head">
          <div>
            <div className="detail-room">
              <span className="detail-room-dot" style={{ background: color.dot }} />
              {room.name}
            </div>
            <EditableText className="detail-title" value={task.text} onSave={(t) => onRename(task.id, t)} />
          </div>
          <button className="detail-close" onClick={onClose} aria-label="Close">
            <Icon.x />
          </button>
        </div>

        <div className="detail-body">
          <div className="status-segmented">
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

          <div className="detail-plan">
            <label className="detail-plan-lbl" htmlFor="detail-plan-date">{tr.plannedFor}</label>
            <div className="detail-plan-row">
              <input
                id="detail-plan-date"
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
                    type="date"
                    className="detail-plan-input"
                    value={task.planEndDate || ""}
                    min={task.planDate}
                    onChange={(e) => onSetPlanEnd(task.id, e.target.value || null)}
                  />
                  <button type="button" className="detail-plan-clear" onClick={() => onSetPlanDate(task.id, null)}>
                    {tr.clearDate}
                  </button>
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

          {subs.length > 0 && (
            <div className="detail-progress">
              <div className="detail-progress-top">
                <span>{tr.subtasksComplete}</span>
                <span className="detail-progress-num">{subsDone}/{subs.length}</span>
              </div>
              <div className="bar detail-progress-bar">
                <i style={{ width: (subsDone / subs.length) * 100 + "%", background: color.dot }} />
              </div>
            </div>
          )}

          <div className="detail-section">
            <div className="detail-section-lbl">{tr.subtasksLbl}</div>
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
              <button className="detail-sub-add-btn" style={{ background: color.dot, color: color.ink }} onClick={submitSub} aria-label="Add subtask">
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
                    <span className="comment-avatar" style={{ background: color.chip, color: color.ink }}>
                      {(c.author || "?").trim().slice(0, 1).toUpperCase()}
                    </span>
                    <div className="comment-body">
                      <div className="comment-meta">
                        <span className="comment-author">{c.author}</span>
                        <span className="comment-time">{timeAgo(c.ts, tr === TRANSLATIONS.nl ? "nl" : "en")}</span>
                      </div>
                      <p className="comment-text">{c.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="comment-add">
              <input
                className="comment-input"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && submitComment()}
                placeholder={tr.addCommentPh}
              />
              <button className="comment-send" style={{ background: color.dot, color: color.ink }} onClick={submitComment} aria-label="Send comment">
                <Icon.send />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ app -------------------------------- */
export default function App() {
  const [rooms, setRooms] = useState([]);
  const [loaded, setLoaded] = useState(false); // true only once the real board is in state; nothing is saved before that
  const [loadFailed, setLoadFailed] = useState(false);
  const [status, setStatus] = useState("connecting"); // connecting | live | offline
  const [activeId, setActiveId] = useState(null);
  const [view, setView] = useState("home"); // "home" | "room" | "settings"
  const [lang, setLang] = useState(() => {
    try { return localStorage.getItem(LANG_KEY) || "en"; } catch { return "en"; }
  });
  useEffect(() => {
    try { localStorage.setItem(LANG_KEY, lang); } catch { /* ignore */ }
  }, [lang]);

  const [commenterName, setCommenterName] = useState(() => {
    try { return localStorage.getItem(NAME_KEY) || ""; } catch { return ""; }
  });
  useEffect(() => {
    try { localStorage.setItem(NAME_KEY, commenterName); } catch { /* ignore */ }
  }, [commenterName]);

  // Theme: "auto" (follow the OS), "light", or "dark". Applied as data-theme
  // on <html> so both the board and the task-detail modal pick it up.
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem("reno-theme") || "auto"; } catch { return "auto"; }
  });
  useEffect(() => {
    try { localStorage.setItem("reno-theme", theme); } catch { /* ignore */ }
    const root = document.documentElement;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "dark" || (theme === "auto" && mq.matches);
      root.setAttribute("data-theme", dark ? "dark" : "light");
    };
    apply();
    if (theme === "auto") {
      mq.addEventListener("change", apply);
      return () => mq.removeEventListener("change", apply);
    }
  }, [theme]);

  // Which task's detail popup is open, if any: { roomId, taskId } or null.
  const [detail, setDetail] = useState(null);
  // Resolve the popup's live data fresh from `rooms` each render, so it
  // stays in sync if the other person edits the same task.
  const detailRoom = detail ? rooms.find((r) => r.id === detail.roomId) : null;
  const detailTaskObj = detailRoom ? detailRoom.tasks.find((t) => t.id === detail.taskId) : null;
  useEffect(() => {
    if (detail && !detailTaskObj) setDetail(null); // task was deleted elsewhere — close cleanly
  }, [detail, detailTaskObj]);
  const tr = TRANSLATIONS[lang] || TRANSLATIONS.en;
  const today = useToday();

  const [roomsOpen, setRoomsOpen] = useState(true);

  // Phone layout: the sidebar becomes a slide-in menu behind a top bar.
  const isPhone = useMediaQuery("(max-width: 760px)");
  const [navOpen, setNavOpen] = useState(false);
  const sideRef = useRef(null);
  const menuBtnRef = useRef(null);
  const drawerOpen = isPhone && navOpen;
  // close the menu whenever you navigate somewhere, or leave the phone layout
  useEffect(() => { setNavOpen(false); }, [view, activeId, isPhone]);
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
    try {
      const v = parseInt(localStorage.getItem(SIDEBAR_KEY), 10);
      return Number.isFinite(v) ? Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, v)) : SIDEBAR_DEFAULT;
    } catch { return SIDEBAR_DEFAULT; }
  });
  useEffect(() => {
    try { localStorage.setItem(SIDEBAR_KEY, String(sidebarWidth)); } catch { /* ignore */ }
  }, [sidebarWidth]);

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
      setSidebarWidth(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, x)));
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
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [editId, setEditId] = useState(null);
  const [editName, setEditName] = useState("");
  const addRef = useRef(null);

  const roomsRef = useRef([]);        // always-current rooms, for the realtime handler
  const applyingRemote = useRef(false); // true while applying a change that came FROM the server
  const boardReady = useRef(false);   // same as `loaded`, but readable from async code
  const saveTimer = useRef(null);

  useEffect(() => { roomsRef.current = rooms; }, [rooms]);

  // Put a board that came FROM the server in state. Only this unlocks saving.
  const showBoard = (data) => {
    boardReady.current = true;
    applyingRemote.current = true;
    setRooms(data);
    setActiveId((prev) =>
      data.some((r) => r.id === prev) ? prev : (data[0] ? data[0].id : null)
    );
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
            if (boardReady.current && JSON.stringify(incoming) === JSON.stringify(roomsRef.current)) return;
            showBoard(incoming); // the full board, so this also recovers from a failed load
          }
        )
        .subscribe();
    })();

    return () => { if (channel) supabase.removeChannel(channel); };
  }, []);

  // Save on change (debounced), but skip saves that were triggered by a remote update.
  useEffect(() => {
    if (!loaded || !isConfigured) return;
    if (applyingRemote.current) { applyingRemote.current = false; return; }
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try { await saveBoard(rooms); setStatus("live"); }
      catch (e) { console.error("Could not save board:", e); setStatus("offline"); }
    }, 500);
  }, [rooms, loaded]);

  useEffect(() => {
    if (adding && addRef.current) addRef.current.focus();
  }, [adding]);

  const active = rooms.find((r) => r.id === activeId) || null;

  const update = (roomId, fn) =>
    setRooms((rs) => rs.map((r) => (r.id === roomId ? fn(r) : r)));

  const addItem = (kind, text, amount = "") =>
    update(active.id, (r) => ({
      ...r,
      [kind]: [
        ...r[kind],
        { id: uid(), text, done: false, ...(kind === "materials" ? { amount } : {}) },
      ],
    }));
  const setAmount = (itemId, amount) =>
    update(active.id, (r) => ({
      ...r,
      materials: r.materials.map((i) => (i.id === itemId ? { ...i, amount } : i)),
    }));
  const toggleItem = (kind, itemId) =>
    update(active.id, (r) => ({
      ...r,
      [kind]: r[kind].map((i) => (i.id === itemId ? { ...i, done: !i.done } : i)),
    }));
  const deleteItem = (kind, itemId) =>
    update(active.id, (r) => ({
      ...r,
      [kind]: r[kind].filter((i) => i.id !== itemId),
    }));
  const renameItem = (kind, itemId, text) =>
    update(active.id, (r) => ({
      ...r,
      [kind]: r[kind].map((i) => (i.id === itemId ? { ...i, text } : i)),
    }));

  // --- task detail popup (status + comments) ---
  const setTaskStatus = (roomId, taskId, statusValue) =>
    update(roomId, (r) => ({
      ...r,
      tasks: r.tasks.map((t) =>
        t.id === taskId ? { ...t, done: statusValue === "done", status: statusValue } : t
      ),
    }));
  const setTaskPlanDate = (roomId, taskId, planDate) =>
    update(roomId, (r) => ({
      ...r,
      tasks: r.tasks.map((t) => {
        if (t.id !== taskId) return t;
        const { plan, ...rest } = t;
        let planEndDate = rest.planEndDate || null;
        if (!planDate || (planEndDate && planEndDate < planDate)) planEndDate = null;
        return { ...rest, planDate: planDate || null, planEndDate };
      }),
    }));
  const setTaskPlanEnd = (roomId, taskId, end) =>
    update(roomId, (r) => ({
      ...r,
      tasks: r.tasks.map((t) => (t.id === taskId ? { ...t, planEndDate: end || null } : t)),
    }));
  const setTaskPinned = (roomId, taskId, pinned) =>
    update(roomId, (r) => ({
      ...r,
      tasks: r.tasks.map((t) => (t.id === taskId ? { ...t, pinned } : t)),
    }));
  const addTaskComment = (roomId, taskId, text) =>
    update(roomId, (r) => ({
      ...r,
      tasks: r.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              comments: [
                ...(t.comments || []),
                { id: uid(), author: commenterName.trim() || tr.defaultCommenter, text, ts: Date.now() },
              ],
            }
          : t
      ),
    }));

  // --- drag reordering ---
  const reorderTasks = (newTasks) => update(active.id, (r) => ({ ...r, tasks: newTasks }));
  const reorderMaterials = (newMaterials) => update(active.id, (r) => ({ ...r, materials: newMaterials }));
  const reorderRooms = (newRooms) => setRooms(newRooms);

  // --- planner (cross-room) ---
  // Toggle a task's done state by room id, not just the currently open room.
  const togglePlannerTask = (roomId, taskId) =>
    update(roomId, (r) => ({
      ...r,
      tasks: r.tasks.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t)),
    }));
  const togglePlannerSubtask = (roomId, taskId, subId) =>
    update(roomId, (r) => ({
      ...r,
      tasks: r.tasks.map((t) =>
        t.id === taskId
          ? { ...t, subtasks: (t.subtasks || []).map((s) => (s.id === subId ? { ...s, done: !s.done } : s)) }
          : t
      ),
    }));

  // The task detail popup can now open from the Planner too, which isn't
  // scoped to any one room — so its edit handlers take an explicit roomId
  // instead of assuming "the room currently open."
  const detailRenameTask = (roomId, taskId, text) =>
    update(roomId, (r) => ({
      ...r,
      tasks: r.tasks.map((t) => (t.id === taskId ? { ...t, text } : t)),
    }));
  const detailAddSub = (roomId, taskId, text) =>
    update(roomId, (r) => ({
      ...r,
      tasks: r.tasks.map((t) =>
        t.id === taskId
          ? { ...t, subtasks: [...(t.subtasks || []), { id: uid(), text, done: false }] }
          : t
      ),
    }));
  const detailDeleteSub = (roomId, taskId, subId) =>
    update(roomId, (r) => ({
      ...r,
      tasks: r.tasks.map((t) =>
        t.id === taskId
          ? { ...t, subtasks: (t.subtasks || []).filter((s) => s.id !== subId) }
          : t
      ),
    }));
  const detailRenameSub = (roomId, taskId, subId, text) =>
    update(roomId, (r) => ({
      ...r,
      tasks: r.tasks.map((t) =>
        t.id === taskId
          ? { ...t, subtasks: (t.subtasks || []).map((s) => (s.id === subId ? { ...s, text } : s)) }
          : t
      ),
    }));
  const detailReorderSub = (roomId, taskId, newSubs) =>
    update(roomId, (r) => ({
      ...r,
      tasks: r.tasks.map((t) => (t.id === taskId ? { ...t, subtasks: newSubs } : t)),
    }));

  // Move/reorder a task between planner buckets (or within one). activeId/overId
  // are composite "roomId::taskId" strings, or overId can be "col:<bucket>" when
  // dropping into an empty (or trailing) part of a column.
  const movePlannerTask = (activeId, overId) => {
    const flat = flattenOpenTasks(rooms, today);
    const activeItem = flat.find((x) => x.id === activeId);
    if (!activeItem) return;

    // Dropped on a day in the mini calendar: just give it that date.
    if (overId.startsWith("day:")) {
      setTaskPlanDate(activeItem.roomId, activeItem.taskId, overId.slice(4));
      return;
    }

    let bucket, destExcludingActive, insertAt;
    if (overId.startsWith("col:")) {
      bucket = overId.slice(4);
      destExcludingActive = sortBucketItems(flat.filter((x) => x.bucket === bucket && x.id !== activeId));
      insertAt = destExcludingActive.length; // append at end
    } else {
      const overItem = flat.find((x) => x.id === overId);
      if (!overItem) return;
      bucket = overItem.bucket;
      destExcludingActive = sortBucketItems(flat.filter((x) => x.bucket === bucket && x.id !== activeId));
      insertAt = destExcludingActive.findIndex((x) => x.id === overId);
      if (insertAt === -1) insertAt = destExcludingActive.length;
    }

    const newOrder = [...destExcludingActive];
    newOrder.splice(insertAt, 0, activeItem);
    // Only a move to a different column changes the date; reordering inside a
    // column keeps it (so an overdue task doesn't silently get a new date).
    let newDate = activeItem.planDate;
    if (bucket !== activeItem.bucket) {
      if (bucket === "unscheduled") newDate = null;
      else if (bucket === "today") newDate = today;
      else if (bucket === "tomorrow") newDate = addDays(today, 1);
      else newDate = addDays(today, LATER_DEFAULT_DAYS);
    }

    setRooms((rs) => rs.map((r) => ({
      ...r,
      tasks: r.tasks.map((t) => {
        const idx = newOrder.findIndex((x) => x.roomId === r.id && x.taskId === t.id);
        if (idx === -1) return t;
        if (r.id === activeItem.roomId && t.id === activeItem.taskId) {
          const { plan, ...rest } = t;
          return { ...rest, planDate: newDate, planOrder: idx };
        }
        return { ...t, planOrder: idx };
      }),
    })));
  };

  const createRoom = () => {
    const name = newName.trim();
    if (!name) { setAdding(false); return; }
    const room = { id: uid(), name, ci: rooms.length, tasks: [], materials: [] };
    setRooms((rs) => [...rs, room]);
    setActiveId(room.id);
    setView("room");
    setNewName("");
    setAdding(false);
  };
  const renameRoom = () => {
    const name = editName.trim();
    if (name) update(editId, (r) => ({ ...r, name }));
    setEditId(null);
  };
  const deleteRoom = (id) => {
    setRooms((rs) => {
      const next = rs.filter((r) => r.id !== id);
      if (id === activeId) setActiveId(next[0] ? next[0].id : null);
      return next;
    });
  };
  const setRoomColor = (id, ci) => update(id, (r) => ({ ...r, ci }));

  const pct = (r) => {
    if (!r.tasks.length) return 0;
    return Math.round((r.tasks.filter(taskComplete).length / r.tasks.length) * 100);
  };
  const overall = () => {
    const tasks = rooms.flatMap((r) => r.tasks);
    if (!tasks.length) return 0;
    return Math.round((tasks.filter(taskComplete).length / tasks.length) * 100);
  };

  const syncLabel =
    status === "live" ? tr.live
    : status === "offline" ? tr.offline
    : tr.connecting;

  if (!isConfigured) return <SetupNotice />;

  return (
    <>
    <div className="reno">
      {/* ---------------- sidebar ---------------- */}
      <header className="mobile-bar">
        <button
          ref={menuBtnRef}
          type="button"
          className="mobile-menu-btn"
          aria-label={tr.openMenu}
          aria-expanded={drawerOpen}
          aria-controls="reno-nav"
          onClick={() => setNavOpen(true)}
        >
          <Icon.menu />
        </button>
        <div className="brand mobile-brand">
          <div className="brand-mark"><Icon.brandMark /></div>
          <span className="brand-name">RenoList</span>
        </div>
        <span className="mobile-bar-pct">{overall()}%</span>
      </header>
      {drawerOpen && <div className="nav-backdrop" onClick={() => setNavOpen(false)} />}

      <aside
        id="reno-nav"
        ref={sideRef}
        className={"side" + (drawerOpen ? " open" : "")}
        style={{ width: sidebarWidth, flex: `0 0 ${sidebarWidth}px` }}
      >
        <button type="button" className="side-close" aria-label={tr.closeMenu} onClick={() => setNavOpen(false)}>
          <Icon.x />
        </button>
        <div className="brand">
          <div className="brand-mark"><Icon.brandMark /></div>
          <span className="brand-name">RenoList</span>
        </div>

        <button
          className={"home-btn" + (view === "home" ? " active" : "")}
          onClick={() => { setView("home"); setNavOpen(false); }}
        >
          <Icon.home /> {tr.dashboard}
        </button>
        <button
          className={"home-btn" + (view === "calendar" ? " active" : "")}
          onClick={() => { setView("calendar"); setNavOpen(false); }}
        >
          <Icon.calendar /> {tr.calendar}
        </button>

        <button
          type="button"
          className={"rooms-toggle" + (roomsOpen ? " open" : "")}
          onClick={() => setRoomsOpen((o) => !o)}
        >
          <Icon.rooms /> {tr.rooms}
          <Icon.caret className="rooms-toggle-caret" />
        </button>

        {loaded && roomsOpen && (
          <>
            <DragList items={rooms} onReorder={reorderRooms}>
              {rooms.map((r, i) => (
                <RoomRow
                  key={r.id}
                  room={r}
                  ci={r.ci ?? i}
                  tasksDone={r.tasks.filter(taskComplete).length}
                  tasksTotal={r.tasks.length}
                  active={view === "room" && r.id === activeId}
                  editing={editId === r.id}
                  editName={editName}
                  onSelect={() => { setActiveId(r.id); setView("room"); setNavOpen(false); }}
                  onStartEdit={() => { setEditId(r.id); setEditName(r.name); }}
                  onEditChange={(v) => setEditName(v)}
                  onEditCommit={renameRoom}
                  onDelete={() => deleteRoom(r.id)}
                  onPickColor={(idx) => setRoomColor(r.id, idx)}
                />
              ))}
            </DragList>

            {adding ? (
              <input
                ref={addRef}
                className="side-input"
                style={{ marginTop: 4 }}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") createRoom();
                  if (e.key === "Escape") { setAdding(false); setNewName(""); }
                }}
                onBlur={createRoom}
                placeholder={tr.roomNamePlaceholder}
              />
            ) : (
              <button className="add-room" onClick={() => setAdding(true)}>
                <Icon.plus /> {tr.newRoom}
              </button>
            )}
          </>
        )}

        <div className="side-foot">
          <div className="overall">
            <div className="overall-top">
              <span className="overall-lbl">{tr.wholeProject}</span>
              <span className="overall-pct">{overall()}%</span>
            </div>
            <div className="bar">
              <i style={{ width: overall() + "%", background: "linear-gradient(90deg,#EFC85F,#EE9BBC,#89B4EF)" }} />
            </div>
          </div>

          <button
            className={"settings-btn" + (view === "settings" ? " active" : "")}
            onClick={() => { setView("settings"); setNavOpen(false); }}
          >
            <Icon.settings /> {tr.settings}
          </button>
        </div>
      </aside>

      <div
        className="side-resizer"
        onMouseDown={startSidebarResize}
        onTouchStart={startSidebarResize}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize sidebar"
      />

      {/* ---------------- main ---------------- */}
      {loadFailed ? (
        <main className="main">
          <div className="blank" role="alert">
            <h2>{tr.loadFailedTitle}</h2>
            <p>{tr.loadFailedBody}</p>
            <button onClick={load}>{tr.retry}</button>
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
        <main className="main">
          <div className="blank">
            <h2>{tr.noRoomsTitle}</h2>
            <p>{tr.noRoomsBody}</p>
            <button onClick={() => setAdding(true)}>{tr.addFirstRoom}</button>
          </div>
        </main>
      ) : view === "calendar" ? (
        <CalendarView
          rooms={rooms}
          today={today}
          tr={tr}
          isPhone={isPhone}
          onOpenDetail={(roomId, taskId) => setDetail({ roomId, taskId })}
          onSetDate={(roomId, taskId, date) => setTaskPlanDate(roomId, taskId, date)}
        />
      ) : view === "home" ? (
        <Home
          onOpenCalendar={() => setView("calendar")}
          today={today}
          rooms={rooms}
          pct={pct}
          overall={overall()}
          tr={tr}
          onOpenRoom={(id) => { setActiveId(id); setView("room"); }}
          onAddRoom={() => setAdding(true)}
          onToggleTask={togglePlannerTask}
          onOpenDetail={(roomId, taskId) => setDetail({ roomId, taskId })}
          onMoveTask={movePlannerTask}
        />
      ) : !active ? (
        <main className="main loading"><div className="spinner" /></main>
      ) : (
        <main className="main">
          {(() => {
            const c = colorAt(active.ci ?? 0);
            const tDone = active.tasks.filter(taskComplete).length;
            const mDone = active.materials.filter((i) => i.done).length;
            const p = pct(active);
            return (
              <>
                <div className="head">
                  <div className="head-title">
                    <ColorPicker ci={active.ci ?? 0} size="lg" onPick={(idx) => setRoomColor(active.id, idx)} />
                    <div>
                      <h1 className="title">{active.name}</h1>
                      <p className="subtitle">
                        {active.tasks.length} {tr.tasksWord} · {active.materials.length} {tr.materialsWord}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="room-summary" style={{ background: c.chip, color: c.ink }}>
                  <div className="room-summary-top">
                    <span className="room-summary-lbl">{tr.roomProgress}</span>
                    <span className="room-summary-pct">{p}%</span>
                  </div>
                  <div className="bar room-summary-bar">
                    <i style={{ width: p + "%", background: c.dot }} />
                  </div>
                  <div className="room-summary-meta">
                    <span><Icon.tasks width={15} height={15} aria-hidden="true" />{tr.tasksLeft(active.tasks.length - tDone)}</span>
                    <span><Icon.cart width={15} height={15} aria-hidden="true" />{tr.materialsLeft(active.materials.length - mDone)}</span>
                  </div>
                </div>

                <div className="cols">
                  <ListColumn
                    kind="task"
                    color={c}
                    tr={tr}
                    items={active.tasks}
                    onAdd={(t) => addItem("tasks", t)}
                    onToggle={(id) => toggleItem("tasks", id)}
                    onDelete={(id) => deleteItem("tasks", id)}
                    onRename={(id, t) => renameItem("tasks", id, t)}
                    onReorderList={reorderTasks}
                    onOpenDetail={(taskId) => setDetail({ roomId: active.id, taskId })}
                  />
                  <ListColumn
                    kind="material"
                    color={c}
                    tr={tr}
                    items={active.materials}
                    onAdd={(t, a) => addItem("materials", t, a)}
                    onToggle={(id) => toggleItem("materials", id)}
                    onDelete={(id) => deleteItem("materials", id)}
                    onRename={(id, t) => renameItem("materials", id, t)}
                    onReorderList={reorderMaterials}
                    onAmount={(id, a) => setAmount(id, a)}
                  />
                </div>
              </>
            );
          })()}
        </main>
      )}
    </div>

    {detailTaskObj && detailRoom && (
      <TaskDetailModal
        task={detailTaskObj}
        room={detailRoom}
        color={colorAt(detailRoom.ci ?? rooms.indexOf(detailRoom))}
        tr={tr}
        onClose={() => setDetail(null)}
        onRename={(taskId, text) => detailRenameTask(detailRoom.id, taskId, text)}
        onSetStatus={(taskId, statusValue) => setTaskStatus(detailRoom.id, taskId, statusValue)}
        onSetPlanDate={(taskId, date) => setTaskPlanDate(detailRoom.id, taskId, date)}
        onSetPlanEnd={(taskId, end) => setTaskPlanEnd(detailRoom.id, taskId, end)}
        onTogglePin={(taskId, pinned) => setTaskPinned(detailRoom.id, taskId, pinned)}
        onAddSub={(taskId, text) => detailAddSub(detailRoom.id, taskId, text)}
        onToggleSub={(taskId, subId) => togglePlannerSubtask(detailRoom.id, taskId, subId)}
        onDeleteSub={(taskId, subId) => detailDeleteSub(detailRoom.id, taskId, subId)}
        onRenameSub={(taskId, subId, text) => detailRenameSub(detailRoom.id, taskId, subId, text)}
        onReorderSub={(taskId, newSubs) => detailReorderSub(detailRoom.id, taskId, newSubs)}
        onAddComment={(taskId, text) => addTaskComment(detailRoom.id, taskId, text)}
      />
    )}
    </>
  );
}
