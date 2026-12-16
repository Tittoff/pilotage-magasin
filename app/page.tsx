
"use client";

import { useEffect, useRef, useState } from "react";

const eurFormat = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
});

const formatFrDate = (iso: string) => {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
};
import GoogleCalendar from "@/components/GoogleCalendar";

// Date du jour : calculée après le chargement du composant
function useToday() {
  const [today, setToday] = useState("");

  useEffect(() => {
    setToday(
      new Date().toLocaleDateString("fr-FR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    );
  }, []);

  return today;
}

// Collaborateurs du magasin
const collaborators = [
  { name: "Christophe", color: "#A66B45", initials: "C" },
  { name: "Arthur", color: "#299D68", initials: "A" },
  { name: "Lilou", color: "#9461CE", initials: "L" },
];

type Task = {
  id: number;
  title: string;
  person: string;
  done: boolean;
};

type EventLine = { text: string; color: string; foreground: string };

type TierRow = {
  date: string;
  assure: string;
  facture: string;
  reste: number;
  daysWaiting: number;
  aRelancer: boolean;
  rowKey: string;
  comment: string;
  commentUpdatedAt: string | null;
};

type TiersData = {
  printDate: string | null;
  items: TierRow[];
  summary: {
    totalEnAttente: number;
    nbARelancer: number;
    montantARelancer: number;
  };
};

type StoreData = {
  tasks: Task[];
  notes: string[];
};

const initialTasks: Task[] = [
  {
    id: 1,
    title: "Contrôler les commandes fournisseurs",
    person: "Christophe",
    done: false,
  },
  {
    id: 2,
    title: "Appeler les clients en attente",
    person: "Arthur",
    done: false,
  },
  {
    id: 3,
    title: "Préparer les rendez-vous de demain",
    person: "Lilou",
    done: true,
  },
];

const initialNotes = [
  "Penser à vérifier les livraisons de la semaine.",
  "Préparer les nouveautés montures.",
];

export default function Home() {
  const today = useToday();

  const [section, setSection] = useState("Accueil");
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [notes, setNotes] = useState<string[]>(initialNotes);
  const [newTask, setNewTask] = useState("");
  const [newTaskPerson, setNewTaskPerson] = useState("Christophe");
  const [newNote, setNewNote] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [saveStatus, setSaveStatus] = useState("Chargement...");
  const [loadError, setLoadError] = useState("");
  const [stats, setStats] = useState<{
    yesterdayCA: number | null;
    caDate: string | null;
    monthCumulative: number | null;
    unreadMails: number | null;
    mailsError: string;
    nextEvents: { when: string; title: string; color: string; foreground: string }[];
  }>({
    yesterdayCA: null,
    caDate: null,
    monthCumulative: null,
    unreadMails: null,
    mailsError: "",
    nextEvents: [],
  });

  const [tiers, setTiers] = useState<TiersData | null>(null);

  // Edition d'une tache existante
  const [editingTaskId, setEditingTaskId] = useState<number | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState("");

  // Edition d'une note existante
  const [editingNoteIndex, setEditingNoteIndex] = useState<number | null>(null);
  const [editNoteText, setEditNoteText] = useState("");

  // Commentaires de relance des tiers-payants
  const [openCommentKey, setOpenCommentKey] = useState<string | null>(null);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentStatus, setCommentStatus] = useState<Record<string, string>>({});

  const lastSaved = useRef("");

  // Chargement initial des données enregistrées sur le mini-PC
  useEffect(() => {
    let active = true;

    async function loadData() {
      try {
        const response = await fetch("/api/data", {
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error(`Erreur HTTP ${response.status}`);
        }

        const data = (await response.json()) as StoreData;

        if (!Array.isArray(data.tasks) || !Array.isArray(data.notes)) {
          throw new Error("Format des données incorrect");
        }

        if (!active) return;

        setTasks(data.tasks);
        setNotes(data.notes);
        lastSaved.current = JSON.stringify({
          tasks: data.tasks,
          notes: data.notes,
        });

        setLoaded(true);
        setLoadError("");
        setSaveStatus("Données synchronisées");
      } catch (error) {
        if (!active) return;

        const message =
          error instanceof Error ? error.message : "Erreur inconnue";

        setLoadError(message);
        setSaveStatus("Erreur de chargement");
        console.error("Erreur de chargement des données :", error);
      }
    }

    loadData();

    return () => {
      active = false;
    };
  }, []);

  // Récupération des modifications faites sur les autres ordinateurs
  useEffect(() => {
    if (!loaded) return;

    const interval = setInterval(async () => {
      try {
        const response = await fetch("/api/data", {
          cache: "no-store",
        });

        if (!response.ok) return;

        const data = (await response.json()) as StoreData;

        if (!Array.isArray(data.tasks) || !Array.isArray(data.notes)) {
          return;
        }

        const serverData = JSON.stringify({
          tasks: data.tasks,
          notes: data.notes,
        });

        if (serverData !== lastSaved.current) {
          lastSaved.current = serverData;
          setTasks(data.tasks);
          setNotes(data.notes);
          setSaveStatus("Données synchronisées");
        }
      } catch (error) {
        console.error("Erreur de synchronisation :", error);
        setSaveStatus("Connexion interrompue");
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [loaded]);

  // Indicateurs de l'accueil : ventes importees, mails a traiter, prochains rendez-vous
  useEffect(() => {
    if (!loaded) return;

    let active = true;

    const loadStats = async () => {
      const [metricsRes, mailsRes, upcomingRes, tiersRes] =
        await Promise.allSettled([
          fetch("/api/metrics", { cache: "no-store" }),
          fetch("/api/google/mail-unread", { cache: "no-store" }),
          fetch("/api/google/upcoming", { cache: "no-store" }),
          fetch("/api/tiers-payants", { cache: "no-store" }),
        ]);

      if (!active) return;

      if (metricsRes.status === "fulfilled" && metricsRes.value.ok) {
        const data = (await metricsRes.value.json()) as {
          summary?: {
            yesterdayCA: number | null;
            caDate: string | null;
            monthCumulative: number | null;
          };
        };

        const summary = data.summary;

        if (summary) {
          setStats((current) => ({
            ...current,
            yesterdayCA: summary.yesterdayCA,
            caDate: summary.caDate,
            monthCumulative: summary.monthCumulative,
          }));
        }
      }

      if (mailsRes.status === "fulfilled" && mailsRes.value.ok) {
        const data = (await mailsRes.value.json()) as { unread?: number };

        setStats((current) => ({
          ...current,
          unreadMails: typeof data.unread === "number" ? data.unread : null,
          mailsError: "",
        }));
      } else if (mailsRes.status === "rejected") {
        setStats((current) => ({
          ...current,
          mailsError: "Connexion Google requise",
          unreadMails: null,
        }));
      } else if (mailsRes.status === "fulfilled") {
        const data = (await mailsRes.value
          .json()
          .catch(() => ({}))) as { error?: string };

        setStats((current) => ({
          ...current,
          mailsError: data.error || "Connexion Google requise",
          unreadMails: null,
        }));
      }

      if (upcomingRes.status === "fulfilled" && upcomingRes.value.ok) {
        const data = (await upcomingRes.value.json()) as {
          events?: {
            summary?: string;
            start?: { dateTime?: string; date?: string };
            color?: string;
            foreground?: string;
          }[];
        };

        const events = (data.events ?? []).map((event) => {
          const iso = event.start?.dateTime ?? `${event.start?.date}T00:00:00`;
          const start = new Date(iso);
          const when =
            start.toLocaleDateString("fr-FR", {
              weekday: "short",
              day: "2-digit",
              month: "2-digit",
            }) +
            " " +
            start.toLocaleTimeString("fr-FR", {
              hour: "2-digit",
              minute: "2-digit",
            });
          return {
            when,
            title: event.summary ?? "Sans titre",
            color: event.color ?? "#4285F4",
            foreground: event.foreground ?? "#FFFFFF",
          };
        });

        setStats((current) => ({ ...current, nextEvents: events }));
      }

      if (tiersRes.status === "fulfilled" && tiersRes.value.ok) {
        const data = (await tiersRes.value.json()) as TiersData;

        if (active && data && Array.isArray(data.items)) {
          setTiers(data);
        }
      }
    };

    loadStats();

    const interval = setInterval(loadStats, 300000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [loaded]);

  // Sauvegarde automatique après chaque modification
  useEffect(() => {
    if (!loaded) return;

    const data = { tasks, notes };
    const serialized = JSON.stringify(data);

    if (serialized === lastSaved.current) return;

    const timeout = setTimeout(async () => {
      try {
        setSaveStatus("Enregistrement...");

        const response = await fetch("/api/data", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: serialized,
        });

        if (!response.ok) {
          throw new Error(`Erreur HTTP ${response.status}`);
        }

        lastSaved.current = serialized;
        setSaveStatus("Toutes les données sont enregistrées");
      } catch (error) {
        console.error("Erreur de sauvegarde :", error);
        setSaveStatus("Erreur de sauvegarde");
      }
    }, 500);

    return () => clearTimeout(timeout);
  }, [tasks, notes, loaded]);

  // Navigation
  const nav = [
    { name: "Accueil", icon: "⌂" },
    { name: "Agenda", icon: "▦" },
    { name: "Tâches", icon: "✓" },
    { name: "Notes", icon: "▤" },
    { name: "Collaborateurs", icon: "♧" },
    { name: "Performances", icon: "↗" },
  ];

  // Ajouter une tâche
  const addTask = () => {
    if (!newTask.trim()) return;
    if (newTask.trim().length > 200) {
      setLoadError("Le titre de la tâche est trop long (max 200 caractères)");
      return;
    }

    setTasks((current) => [
      ...current,
      {
        id: Date.now(),
        title: newTask.trim(),
        person: newTaskPerson,
        done: false,
      },
    ]);

    setNewTask("");
    setNewTaskPerson("Christophe");
  };

  // Modifier le statut d'une tâche
  const toggleTask = (id: number) => {
    setTasks((current) =>
      current.map((task) =>
        task.id === id ? { ...task, done: !task.done } : task
      )
    );
  };

  // Modifier le collaborateur affecté à une tâche
  const assignTask = (id: number, person: string) => {
    setTasks((current) =>
      current.map((task) => (task.id === id ? { ...task, person } : task))
    );
  };

  // Supprimer une tâche
  const deleteTask = (id: number) => {
    setTasks((current) => current.filter((task) => task.id !== id));
  };

  // Ajouter une note
  const addNote = () => {
    if (!newNote.trim()) return;
    if (newNote.trim().length > 1000) {
      setLoadError("La note est trop longue (max 1000 caractères)");
      return;
    }

    setNotes((current) => [newNote.trim(), ...current]);
    setNewNote("");
  };

  // Modifier le titre d'une tache
  const updateTask = (id: number, title: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    if (trimmed.length > 200) {
      setLoadError("Le titre de la t\u00e2che est trop long (max 200 caract\u00e8res)");
      return;
    }

    setTasks((current) =>
      current.map((task) =>
        task.id === id ? { ...task, title: trimmed } : task
      )
    );
    setEditingTaskId(null);
  };

  // Supprimer une note
  const deleteNote = (index: number) => {
    setNotes((current) => current.filter((_, i) => i !== index));
  };

  // Modifier le texte d'une note
  const updateNote = (index: number, text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (trimmed.length > 1000) {
      setLoadError("La note est trop longue (max 1000 caract\u00e8res)");
      return;
    }

    setNotes((current) =>
      current.map((note, i) => (i === index ? trimmed : note))
    );
    setEditingNoteIndex(null);
  };

  // Enregistrer le commentaire de relance d'un tiers-payant
  const saveRelanceComment = async (item: TierRow) => {
    const draft = (commentDrafts[item.rowKey] ?? item.comment).trim();

    setCommentStatus((current) => ({
      ...current,
      [item.rowKey]: "Enregistrement...",
    }));

    try {
      const response = await fetch("/api/tiers-payants/comment", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ rowKey: item.rowKey, comment: draft }),
      });

      if (!response.ok) {
        throw new Error(`Erreur HTTP ${response.status}`);
      }

      setTiers((current) =>
        current
          ? {
              ...current,
              items: current.items.map((row) =>
                row.rowKey === item.rowKey
                  ? {
                      ...row,
                      comment: draft,
                      commentUpdatedAt: new Date().toISOString(),
                    }
                  : row
              ),
            }
          : current
      );

      setCommentStatus((current) => ({
        ...current,
        [item.rowKey]: draft ? "Commentaire enregistr\u00e9" : "Commentaire effac\u00e9",
      }));
      setOpenCommentKey(null);
    } catch (error) {
      console.error("Erreur enregistrement commentaire :", error);
      setCommentStatus((current) => ({
        ...current,
        [item.rowKey]: "Erreur d'enregistrement",
      }));
    }
  };

  return (
    <main className="min-h-screen bg-[#F9F6F2] text-[#3A2E33] flex">
      {/* MENU LATÉRAL */}
      <aside className="w-60 bg-[#8B0F3D] text-[#F9F6F2] min-h-screen p-5 hidden md:flex flex-col">
        <div className="mb-10">
          <div className="text-xl font-bold tracking-wide">PILOTAGE</div>
          <div className="text-xs text-[#C9966A] tracking-[.25em] mt-1 font-medium">
            MAGASIN
          </div>
        </div>

        <div className="text-xs uppercase text-[#F9F6F2]/60 mb-3">
          Espace de travail
        </div>

        <nav className="space-y-2">
          {nav.map((item) => (
            <button
              key={item.name}
              onClick={() => setSection(item.name)}
              className={`w-full flex items-center gap-3 p-3 rounded-xl text-left transition ${
                section === item.name
                  ? "bg-[#F9F6F2] text-[#8B0F3D] font-semibold"
                  : "text-[#F9F6F2]/80 hover:bg-[#F9F6F2]/10"
              }`}
            >
              <span className="text-lg w-5">{item.icon}</span>
              <span className="text-sm">{item.name}</span>
            </button>
          ))}
        </nav>

        <div className="mt-auto pt-8 border-t border-[#F9F6F2]/20">
          <div className="text-xs text-[#F9F6F2]/60 mb-3">ÉQUIPE</div>

          {collaborators.map((person) => (
            <div
              key={person.name}
              className="flex items-center gap-2 mb-3 text-sm"
            >
              <span
                style={{ backgroundColor: person.color }}
                className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs"
              >
                {person.initials}
              </span>
              {person.name}
            </div>
          ))}
        </div>
      </aside>

      {/* CONTENU PRINCIPAL */}
      <section className="flex-1 min-w-0 p-5 md:p-9">
        <header className="flex flex-wrap justify-between items-center gap-4 mb-8">
          <div>
            <div className="text-sm text-[#8C8189]">
              Espace de gestion / {section}
            </div>

            <h1 className="text-3xl font-bold mt-1">{section}</h1>

            <p className="text-sm text-[#8C8189] mt-1">
              Bienvenue sur votre espace de pilotage.
            </p>
          </div>

          <div className="bg-white rounded-xl px-4 py-3 shadow-sm text-sm border border-[#F6EAE0]">
            <div className="text-[#C9966A] text-xs uppercase tracking-wider">Aujourd'hui</div>

            <div className="font-semibold">{today}</div>

            <div className="text-xs text-[#7A8358] mt-1">
              {saveStatus}
            </div>
          </div>
        </header>

        {/* CHARGEMENT */}
        {!loaded ? (
          <div className="bg-white rounded-2xl p-8 shadow-sm">
            {loadError ? (
              <>
                <div className="font-semibold text-red-600 mb-2">
                  Impossible de charger les données du magasin.
                </div>

                <div className="text-sm text-slate-500">
                  Détail : {loadError}
                </div>

                <button
                  onClick={() => window.location.reload()}
                  className="mt-5 bg-[#8B0F3D] text-white rounded-xl px-5 py-3 text-sm"
                >
                  Réessayer
                </button>
              </>
            ) : (
              "Chargement des données du magasin..."
            )}
          </div>
        ) : (
          <>
            {/* ACCUEIL */}
            {section === "Accueil" && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-7">
                  {[
                    {
                      label: "Mails à traiter",
                      value:
                        stats.unreadMails === null
                          ? "—"
                          : String(stats.unreadMails),
                      detail:
                        stats.mailsError || "Non lus dans la boîte du magasin",
                      icon: "✉",
                      href: "https://mail.google.com/mail/u/0/#inbox",
                      accentBorder: "border-t-[#8B0F3D]",
                      pastille: "bg-[#F5E2EA] text-[#8B0F3D]",
                      valueClass: "text-[#8B0F3D]",
                      lines: [] as string[],
                      eventLines: [] as EventLine[],
                    },
                    {
                      label: "Prochains RDV",
                      value: stats.nextEvents.length
                        ? String(stats.nextEvents.length)
                        : "—",
                      detail: stats.nextEvents.length
                        ? "À venir"
                        : "Aucun rendez-vous à venir",
                      icon: "📅",
                      lines: [] as string[],
                      eventLines: stats.nextEvents
                        .slice(0, 3)
                        .map(
                          (event): EventLine => ({
                            text: `${event.when} · ${event.title}`,
                            color: event.color,
                            foreground: event.foreground,
                          })
                        ),
                      accentBorder: "border-t-[#9AA475]",
                      pastille: "bg-[#EDF0E4] text-[#5F6A45]",
                      valueClass: "",
                    },
                    {
                      label: "Chiffre d'affaires",
                      value:
                        stats.yesterdayCA === null
                          ? "—"
                          : eurFormat.format(stats.yesterdayCA),
                      detail: stats.caDate
                        ? `Ventes du ${formatFrDate(stats.caDate)}`
                        : "Données à venir",
                      icon: "€",
                      href: "",
                      accentBorder: "border-t-[#C9966A]",
                      pastille: "bg-[#F6EAE0] text-[#8A5F3B]",
                      valueClass: "",
                      lines: [] as string[],
                      eventLines: [] as EventLine[],
                    },
                    {
                      label: "Cumul mois",
                      value:
                        stats.monthCumulative === null
                          ? "—"
                          : eurFormat.format(stats.monthCumulative),
                      detail: "Cumul du mois en cours",
                      icon: "↗",
                      href: "",
                      accentBorder: "border-t-[#9AA475]",
                      pastille: "bg-[#EDF0E4] text-[#5F6A45]",
                      valueClass: "",
                      lines: [] as string[],
                      eventLines: [] as EventLine[],
                    },
                  ].map((card) => (
                    <div
                      key={card.label}
                      className={`bg-white rounded-2xl p-5 shadow-sm border border-t-4 border-[#F0EBE3] ${card.accentBorder}`}
                    >
                      <div className="flex justify-between items-start text-[#8C8189] text-sm font-medium">
                        {card.label}
                        {card.href ? (
                          <a
                            href={card.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Ouvrir la boîte mail"
                            className={`flex h-9 w-9 items-center justify-center rounded-xl text-[17px] hover:opacity-80 ${card.pastille}`}
                          >
                            {card.icon}
                          </a>
                        ) : (
                          <span
                            className={`flex h-9 w-9 items-center justify-center rounded-xl text-[17px] ${card.pastille}`}
                          >
                            {card.icon}
                          </span>
                        )}
                      </div>

                      <div className={`text-3xl font-bold mt-3 ${card.valueClass}`}>
                        {card.value}
                      </div>

                      <div className="mt-2">
                        {card.eventLines.length ? (
                          <div className="space-y-1">
                            {card.eventLines.map((line, index) => (
                              <div
                                key={`${line.text}-${index}`}
                                className="truncate rounded px-1.5 py-1 text-xs font-medium"
                                style={{
                                  backgroundColor: line.color,
                                  color: line.foreground,
                                }}
                              >
                                {line.text}
                              </div>
                            ))}
                          </div>
                        ) : card.lines.length ? (
                          <div className="text-xs text-[#8C8189]">
                            {card.lines.map((line) => (
                              <div key={line}>{line}</div>
                            ))}
                          </div>
                        ) : (
                          <div className="text-xs text-[#8C8189]">
                            {card.detail}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
                  {/* TÂCHES */}
                  <div className="xl:col-span-2 bg-white rounded-2xl p-6 shadow-sm border border-t-4 border-t-[#C9966A] border-[#F0EBE3]">
                    <div className="flex justify-between items-center mb-5">
                      <h2 className="font-bold text-lg">
                        Tâches du magasin
                      </h2>

                      <button
                        onClick={() => setSection("Tâches")}
                        className="text-sm font-semibold text-[#8B0F3D]"
                      >
                        Tout voir →
                      </button>
                    </div>

                    <div className="space-y-4">
                      {tasks.slice(0, 5).map((task) => (
                        <div
                          key={task.id}
                          className="flex items-center gap-3 border-b border-[#F0EBE3] pb-3"
                        >
                          <input
                            type="checkbox"
                            checked={task.done}
                            onChange={() => toggleTask(task.id)}
                            className="w-5 h-5 accent-[#8B0F3D]"
                          />

                          <span
                            className={`flex-1 text-sm ${
                              task.done
                                ? "line-through text-slate-400"
                                : ""
                            }`}
                          >
                            {task.title}
                          </span>

                          <span className="text-xs text-slate-500">
                            {task.person}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* NOTES */}
                  <div className="bg-white rounded-2xl p-6 shadow-sm border border-t-4 border-t-[#9AA475] border-[#F0EBE3]">
                    <h2 className="font-bold text-lg mb-4">
                      Notes rapides
                    </h2>

                    {notes.slice(0, 3).map((note, i) => (
                      <div
                        key={i}
                        className="text-sm bg-[#F9F6F2] p-3 rounded-xl mb-2"
                      >
                        {note}
                      </div>
                    ))}

                    <button
                      onClick={() => setSection("Notes")}
                      className="text-sm font-semibold text-[#8B0F3D] mt-2"
                    >
                      Accéder aux notes →
                    </button>
                  </div>
                </div>

                {/* TIERS-PAYANTS À RELANCER */}
                <div className="bg-white rounded-2xl p-6 shadow-sm border border-t-4 border-t-[#8B0F3D] border-[#F0EBE3] mt-5">
                  <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
                    <h2 className="font-bold text-lg">
                      Tiers-payants à relancer
                    </h2>

                    {tiers && (
                      <span className="text-sm text-[#8C8189]">
                        {tiers.summary.nbARelancer > 0
                          ? `${tiers.summary.nbARelancer} paiement(s) en attente de plus de 10 jours`
                          : "Aucun paiement en attente de plus de 10 jours"}
                      </span>
                    )}
                  </div>

                  {!tiers ? (
                    <p className="text-sm text-[#8C8189]">
                      Aucune donnée tiers-payants importée pour le moment.
                    </p>
                  ) : tiers.summary.nbARelancer === 0 ? (
                    <p className="text-sm text-[#7A8358]">
                      ✓ Rien à relancer aujourd&apos;hui.
                    </p>
                  ) : (
                    <>
                      <div className="space-y-3">
                        {tiers.items
                          .filter((item) => item.aRelancer)
                          .slice()
                          .sort((a, b) => a.date.localeCompare(b.date))
                          .map((item) => {
                            const isOpen = openCommentKey === item.rowKey;
                            const draft =
                              commentDrafts[item.rowKey] ?? item.comment;

                            return (
                              <div
                                key={item.rowKey}
                                className="border-b border-[#F0EBE3] pb-3 last:border-0"
                              >
                                <div className="flex flex-wrap items-center gap-3 text-sm">
                                  <span className="font-semibold flex-1 min-w-40 truncate">
                                    {item.assure}
                                  </span>

                                  <span className="text-xs text-[#8C8189]">
                                    {formatFrDate(item.date)} · {item.facture}
                                  </span>

                                  <span className="font-semibold text-[#8B0F3D]">
                                    {eurFormat.format(item.reste)}
                                  </span>

                                  <span className="text-xs bg-[#F5E2EA] text-[#8B0F3D] font-semibold rounded-full px-2.5 py-1">
                                    {item.daysWaiting} j
                                  </span>

                                  {item.comment ? (
                                    <span className="text-xs bg-[#EDF0E4] text-[#5F6A45] font-semibold rounded-full px-2.5 py-1">
                                      ✓ Relancée
                                    </span>
                                  ) : null}

                                  <button
                                    onClick={() => {
                                      setOpenCommentKey(isOpen ? null : item.rowKey);
                                      setCommentDrafts((current) => ({
                                        ...current,
                                        [item.rowKey]: item.comment,
                                      }));
                                    }}
                                    className="text-xs font-semibold text-[#8B0F3D] border border-[#F5E2EA] rounded-full px-3 py-1.5 hover:bg-[#F5E2EA] transition"
                                    title="Indiquer si la relance a été faite"
                                  >
                                    💬 Commentaire
                                  </button>
                                </div>

                                {item.comment && !isOpen ? (
                                  <div className="text-xs text-[#5F6A45] mt-2 bg-[#F9F6F2] rounded-lg px-3 py-2">
                                    📌 {item.comment}
                                  </div>
                                ) : null}

                                {isOpen ? (
                                  <div className="mt-2">
                                    <input
                                      value={draft}
                                      onChange={(e) =>
                                        setCommentDrafts((current) => ({
                                          ...current,
                                          [item.rowKey]: e.target.value,
                                        }))
                                      }
                                      onKeyDown={(e) =>
                                        e.key === "Enter" &&
                                        saveRelanceComment(item)
                                      }
                                      placeholder="Ex. : relancée par téléphone le 20/12/2026"
                                      className="w-full border rounded-xl px-4 py-2.5 text-sm"
                                      autoFocus
                                    />

                                    <div className="flex items-center gap-3 mt-2">
                                      <button
                                        onClick={() => saveRelanceComment(item)}
                                        className="bg-[#9AA475] text-white rounded-xl px-4 py-2 text-xs font-semibold"
                                      >
                                        Enregistrer
                                      </button>

                                      <button
                                        onClick={() => setOpenCommentKey(null)}
                                        className="text-xs text-[#8C8189]"
                                      >
                                        Annuler
                                      </button>

                                      {commentStatus[item.rowKey] ? (
                                        <span className="text-xs text-[#8C8189]">
                                          {commentStatus[item.rowKey]}
                                        </span>
                                      ) : null}
                                    </div>
                                  </div>
                                ) : null}
                              </div>
                            );
                          })}
                      </div>

                      <p className="text-xs text-[#8C8189] mt-3">
                        Total en attente (tous délais) :{" "}
                        {eurFormat.format(tiers.summary.totalEnAttente)}
                        {tiers.printDate
                          ? ` · situation du ${formatFrDate(tiers.printDate)}`
                          : ""}
                      </p>
                    </>
                  )}
                </div>
              </>
            )}

            {/* TÂCHES */}
            {section === "Tâches" && (
              <div className="bg-white rounded-2xl p-6 shadow-sm">
                <h2 className="text-xl font-bold mb-5">
                  Gestion des tâches
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_190px_auto] gap-2 mb-6">
                  <input
                    value={newTask}
                    onChange={(e) => setNewTask(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && addTask()}
                    placeholder="Nouvelle tâche..."
                    className="min-w-0 border rounded-xl px-4 py-3 text-sm"
                  />

                  <select
                    value={newTaskPerson}
                    onChange={(e) => setNewTaskPerson(e.target.value)}
                    className="border rounded-xl px-3 py-3 text-sm bg-white"
                    aria-label="Collaborateur à qui assigner la tâche"
                  >
                    {collaborators.map((person) => (
                      <option key={person.name} value={person.name}>
                        {person.name}
                      </option>
                    ))}
                  </select>

                  <button
                    onClick={addTask}
                    className="bg-[#8B0F3D] text-white rounded-xl px-5 py-3 text-sm"
                  >
                    + Ajouter
                  </button>
                </div>

                {tasks.length === 0 ? (
                  <p className="text-sm text-slate-500 py-5 text-center">
                    Aucune tâche pour le moment.
                  </p>
                ) : (
                  tasks.map((task) => (
                    <div
                      key={task.id}
                      className="flex flex-wrap items-center gap-3 py-4 border-b"
                    >
                      <input
                        type="checkbox"
                        checked={task.done}
                        onChange={() => toggleTask(task.id)}
                        aria-label={`Marquer « ${task.title} » comme ${task.done ? "non terminée" : "terminée"}`}
                        className="w-5 h-5 accent-[#8B0F3D]"
                      />

                      {editingTaskId === task.id ? (
                        <input
                          value={editTaskTitle}
                          onChange={(e) => setEditTaskTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") updateTask(task.id, editTaskTitle);
                            if (e.key === "Escape") setEditingTaskId(null);
                          }}
                          className="flex-1 min-w-32 border rounded-lg px-3 py-2 text-sm"
                          autoFocus
                        />
                      ) : (
                        <span
                          className={`flex-1 min-w-32 text-sm ${
                            task.done ? "line-through text-slate-400" : ""
                          }`}
                        >
                          {task.title}
                        </span>
                      )}

                      <select
                        value={task.person}
                        onChange={(e) => assignTask(task.id, e.target.value)}
                        className="border border-slate-200 rounded-lg px-2 py-2 text-xs bg-white"
                        aria-label={`Collaborateur assigné à ${task.title}`}
                      >
                        {collaborators.map((person) => (
                          <option key={person.name} value={person.name}>
                            {person.name}
                          </option>
                        ))}
                      </select>

                      {editingTaskId === task.id ? (
                        <>
                          <button
                            onClick={() => updateTask(task.id, editTaskTitle)}
                            className="bg-[#9AA475] text-white rounded-lg px-3 py-2 text-xs font-semibold"
                          >
                            Enregistrer
                          </button>
                          <button
                            onClick={() => setEditingTaskId(null)}
                            className="text-xs text-[#8C8189]"
                          >
                            Annuler
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={() => {
                            setEditingTaskId(task.id);
                            setEditTaskTitle(task.title);
                          }}
                          className="text-[#8B0F3D] hover:bg-[#F5E2EA] rounded-lg p-2 transition"
                          title="Modifier cette tâche"
                          aria-label={`Modifier la tâche ${task.title}`}
                        >
                          ✏️
                        </button>
                      )}

                      <button
                        onClick={() => deleteTask(task.id)}
                        className="text-red-600 hover:bg-red-50 rounded-lg p-2 transition"
                        title="Supprimer cette tâche"
                        aria-label={`Supprimer la tâche ${task.title}`}
                      >
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="w-4 h-4"
                        >
                          <path d="M3 6h18" />
                          <path d="M8 6V4h8v2" />
                          <path d="m19 6-1 14H6L5 6" />
                          <path d="M10 11v5M14 11v5" />
                        </svg>
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* NOTES */}
            {section === "Notes" && (
              <div className="bg-white rounded-2xl p-6 shadow-sm">
                <h2 className="text-xl font-bold mb-5">
                  Notes du magasin
                </h2>

                <textarea
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder="Écrire une nouvelle note..."
                  className="w-full border rounded-xl p-4 text-sm min-h-24"
                />

                <button
                  onClick={addNote}
                  className="bg-[#8B0F3D] text-white rounded-xl px-5 py-3 text-sm mt-3 mb-6"
                >
                  + Ajouter une note
                </button>

                {notes.map((note, i) => (
                  <div
                    key={i}
                    className="bg-[#F9F6F2] rounded-xl p-4 mb-3 text-sm"
                  >
                    {editingNoteIndex === i ? (
                      <>
                        <textarea
                          value={editNoteText}
                          onChange={(e) => setEditNoteText(e.target.value)}
                          className="w-full border rounded-xl p-3 text-sm min-h-20 bg-white"
                          autoFocus
                        />

                        <div className="flex items-center gap-3 mt-2">
                          <button
                            onClick={() => updateNote(i, editNoteText)}
                            className="bg-[#9AA475] text-white rounded-xl px-4 py-2 text-xs font-semibold"
                          >
                            Enregistrer
                          </button>

                          <button
                            onClick={() => setEditingNoteIndex(null)}
                            className="text-xs text-[#8C8189]"
                          >
                            Annuler
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="flex justify-between gap-3">
                        <span>{note}</span>

                        <div className="flex items-start gap-1">
                          <button
                            onClick={() => {
                              setEditingNoteIndex(i);
                              setEditNoteText(note);
                            }}
                            className="text-[#8B0F3D]"
                            title="Modifier cette note"
                            aria-label={`Modifier la note ${i + 1}`}
                          >
                            ✏️
                          </button>

                          <button
                            onClick={() => deleteNote(i)}
                            className="text-red-600"
                            title="Supprimer"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* AGENDA */}
            {section === "Agenda" && (
              <GoogleCalendar />
            )}

            {/* COLLABORATEURS */}
            {section === "Collaborateurs" && (
              <div className="bg-white rounded-2xl p-8 shadow-sm">
                <h2 className="text-xl font-bold mb-5">
                  Notre équipe
                </h2>

                <div className="grid sm:grid-cols-3 gap-4">
                  {collaborators.map((person) => (
                    <div
                      key={person.name}
                      className="rounded-xl bg-[#F9F6F2] p-5"
                    >
                      <div
                        style={{ backgroundColor: person.color }}
                        className="w-12 h-12 rounded-full flex items-center justify-center text-white font-bold mb-3"
                      >
                        {person.initials}
                      </div>

                      <div className="font-semibold">{person.name}</div>

                      <div className="text-xs text-slate-500 mt-1">
                        Collaborateur
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* PERFORMANCES */}
            {section === "Performances" && (
              <div className="bg-white rounded-2xl p-8 shadow-sm">
                <h2 className="text-xl font-bold mb-3">
                  Performances du magasin
                </h2>

                <p className="text-sm text-slate-500">
                  Les indicateurs de chiffre d'affaires et de ventes seront
                  intégrés après connexion des exports Optimum.
                </p>
              </div>
            )}
          </>
        )}

        <footer className="text-xs text-slate-400 mt-10 text-center">
          PILOTAGE MAGASIN · Application interne
        </footer>
      </section>
    </main>
  );
}
