"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type Calendar = {
  id: string;
  summary: string;
  backgroundColor: string;
  foregroundColor: string;
  primary: boolean;
  accessRole: string;
  selected: boolean;
};

type CalendarEvent = {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  htmlLink?: string;
  status?: string;
};

const pad = (n: number) => String(n).padStart(2, "0");
const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const monthLabel = (d: Date) => d.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });

function eventStart(event: CalendarEvent) {
  return event.start?.dateTime ? new Date(event.start.dateTime) : event.start?.date ? new Date(`${event.start.date}T00:00:00`) : null;
}
function eventEnd(event: CalendarEvent) {
  return event.end?.dateTime ? new Date(event.end.dateTime) : event.end?.date ? new Date(`${event.end.date}T00:00:00`) : null;
}
function toLocalInput(value?: string) {
  if (!value) return "";
  const d = new Date(value);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function eventDateTime(value: string) {
  return new Date(value).toISOString();
}

const weekCalendarPattern = /num[ée]ros?\s+de\s+semaine/i;

export default function GoogleCalendar() {
  const [calendars, setCalendars] = useState<Calendar[]>([]);
  const [events, setEvents] = useState<(CalendarEvent & { calendarId: string; calendarName: string; color: string; foreground: string })[]>([]);
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [hiddenCalendars, setHiddenCalendars] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<{ event: CalendarEvent; calendarId: string } | null>(null);
  const [form, setForm] = useState({ calendarId: "", summary: "", description: "", start: "", end: "" });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const cr = await fetch("/api/google/calendars", { cache: "no-store" });
      const cd = (await cr.json()) as { error?: string; calendars?: Calendar[] };
      if (!cr.ok) throw new Error(cd.error || "Impossible de charger les agendas.");
      const list: Calendar[] = cd.calendars || [];
      setCalendars(list);

      const firstDay = new Date(month.getFullYear(), month.getMonth(), 1);
      const lastDay = new Date(month.getFullYear(), month.getMonth() + 1, 1);
      const from = new Date(firstDay.getFullYear(), firstDay.getMonth(), firstDay.getDate() - 7);
      const to = new Date(lastDay.getFullYear(), lastDay.getMonth(), lastDay.getDate() + 7);
      const params = `timeMin=${encodeURIComponent(from.toISOString())}&timeMax=${encodeURIComponent(to.toISOString())}`;

      const results = await Promise.all(list.map(async (cal) => {
        const response = await fetch(`/api/google/events?calendarId=${encodeURIComponent(cal.id)}&${params}`, { cache: "no-store" });
        const data = (await response.json()) as { error?: string; events?: CalendarEvent[] };
        if (!response.ok) throw new Error(data.error || `Erreur de lecture de l'agenda ${cal.summary}`);
        return (data.events || []).map((event: CalendarEvent) => ({
          ...event,
          calendarId: cal.id,
          calendarName: cal.summary,
          color: cal.backgroundColor || "#4285F4",
          foreground: cal.foregroundColor || "#FFFFFF",
        }));
      }));
      setEvents(results.flat());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur de chargement du calendrier.");
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => { loadData(); }, [loadData]);

  const weekCalendarIds = useMemo(
    () => calendars.filter((cal) => weekCalendarPattern.test(cal.summary)).map((cal) => cal.id),
    [calendars]
  );
  const hiddenIds = hiddenCalendars ?? weekCalendarIds;

  const toggleCalendar = (id: string) =>
    setHiddenCalendars((old) => {
      const base = old ?? weekCalendarIds;
      return base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
    });

  const visibleEvents = useMemo(() => events.filter(e => !hiddenIds.includes(e.calendarId)), [events, hiddenIds]);

  const days = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const mondayOffset = (first.getDay() + 6) % 7;
    const start = new Date(first);
    start.setDate(first.getDate() - mondayOffset);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [month]);

  const openNew = (day?: Date) => {
    const start = day || new Date();
    const s = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 9, 0);
    const e = new Date(s.getTime() + 60 * 60 * 1000);
    const writable = calendars.find(c => c.accessRole !== "reader") || calendars[0];
    setEditing(null);
    setForm({
      calendarId: writable?.id || "",
      summary: "",
      description: "",
      start: toLocalInput(s.toISOString()),
      end: toLocalInput(e.toISOString()),
    });
    setModalOpen(true);
  };

  const openEdit = (event: CalendarEvent & { calendarId: string }) => {
    const cal = calendars.find(c => c.id === event.calendarId);
    if (!cal || cal.accessRole === "reader") return;
    setEditing({ event, calendarId: event.calendarId });
    setForm({
      calendarId: event.calendarId,
      summary: event.summary || "",
      description: event.description || "",
      start: toLocalInput(event.start?.dateTime || (event.start?.date ? `${event.start.date}T09:00:00` : "")),
      end: toLocalInput(event.end?.dateTime || (event.end?.date ? `${event.end.date}T10:00:00` : "")),
    });
    setModalOpen(true);
  };

  const saveEvent = async () => {
    if (!form.calendarId || !form.summary.trim() || !form.start || !form.end) return;
    if (new Date(form.end) <= new Date(form.start)) {
      setError("L'heure de fin doit être postérieure à l'heure de début.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const event = {
        summary: form.summary.trim(),
        description: form.description.trim(),
        start: { dateTime: eventDateTime(form.start) },
        end: { dateTime: eventDateTime(form.end) },
      };
      const response = await fetch(
        editing ? `/api/google/events/${encodeURIComponent(editing.event.id)}` : "/api/google/events",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            editing
              ? {
                  calendarId: editing.calendarId,
                  destinationCalendarId: form.calendarId,
                  event,
                }
              : { calendarId: form.calendarId, event }
          ),
        }
      );
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Enregistrement impossible.");
      setModalOpen(false);
      await loadData();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur lors de l'enregistrement.");
    } finally {
      setSaving(false);
    }
  };

  const deleteEvent = async () => {
    if (!editing || !window.confirm("Supprimer définitivement ce rendez-vous Google Agenda ?")) return;
    setSaving(true);
    try {
      const response = await fetch(`/api/google/events/${encodeURIComponent(editing.event.id)}?calendarId=${encodeURIComponent(editing.calendarId)}`, { method: "DELETE" });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Suppression impossible.");
      setModalOpen(false);
      await loadData();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur lors de la suppression.");
    } finally {
      setSaving(false);
    }
  };

  const dayEvents = (day: Date) => visibleEvents.filter(event => {
    const start = eventStart(event);
    const end = eventEnd(event);
    if (!start) return false;
    const key = dateKey(day);
    const last = end ? dateKey(new Date(end.getTime() - (event.start?.date ? 1 : 0))) : dateKey(start);
    return key >= dateKey(start) && key <= last;
  }).sort((a, b) => (eventStart(a)?.getTime() || 0) - (eventStart(b)?.getTime() || 0));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Agenda du magasin</h2>
          <p className="text-sm text-slate-500 mt-1">Tous les agendas Google · couleurs synchronisées</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="rounded-lg border px-3 py-2 hover:bg-slate-50" aria-label="Mois précédent">‹</button>
          <div className="min-w-36 text-center font-semibold capitalize">{monthLabel(month)}</div>
          <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="rounded-lg border px-3 py-2 hover:bg-slate-50" aria-label="Mois suivant">›</button>
          <button onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))} className="rounded-lg border px-3 py-2 text-sm hover:bg-slate-50">Aujourd'hui</button>
          <button onClick={() => openNew()} className="rounded-lg bg-[#8B0F3D] px-4 py-2 text-sm text-white hover:bg-[#6E0B30]">+ Rendez-vous</button>
        </div>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap gap-x-4 gap-y-2">
          {calendars.map(cal => (
            <label key={cal.id} className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
              <input type="checkbox" checked={!hiddenIds.includes(cal.id)} onChange={() => toggleCalendar(cal.id)} />
              <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: cal.backgroundColor }} />
              {cal.summary}
              {cal.accessRole === "reader" && <span className="text-slate-400">(lecture seule)</span>}
            </label>
          ))}
        </div>

        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">Chargement des rendez-vous Google...</div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[760px]">
              <div className="grid grid-cols-7 border-b text-center text-xs font-semibold uppercase tracking-wide text-slate-500">
                {["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map(d => <div key={d} className="py-3">{d}</div>)}
              </div>
              <div className="grid grid-cols-7">
                {days.map((day, index) => {
                  const sameMonth = day.getMonth() === month.getMonth();
                  const today = dateKey(day) === dateKey(new Date());
                  const list = dayEvents(day);
                  return (
                    <div key={dateKey(day)} onDoubleClick={() => openNew(day)} className={`min-h-28 border-b border-r border-slate-100 p-1.5 ${index % 7 === 6 ? "border-r-0" : ""} ${sameMonth ? "bg-white" : "bg-slate-50/70"}`}>
                      <div className="mb-1 flex items-center justify-between">
                        <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs ${today ? "bg-[#8B0F3D] font-bold text-white" : sameMonth ? "text-slate-700" : "text-slate-400"}`}>{day.getDate()}</span>
                        <button onClick={() => openNew(day)} className="rounded px-1 text-slate-300 hover:bg-slate-100 hover:text-slate-700" title="Ajouter un rendez-vous ce jour">+</button>
                      </div>
                      <div className="space-y-1">
                        {list.slice(0, 3).map((event, i) => (
                          <button key={`${event.calendarId}-${event.id}-${i}`} onClick={() => openEdit(event)} title={`${event.calendarName} · ${event.summary || "Sans titre"}`} className="block w-full truncate rounded px-1.5 py-1 text-left text-[10px] leading-tight hover:opacity-80" style={{ backgroundColor: event.color, color: event.foreground }}>
                            {event.start?.dateTime ? `${new Date(event.start.dateTime).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })} ` : ""}{event.summary || "(Sans titre)"}
                          </button>
                        ))}
                        {list.length > 3 && <div className="px-1 text-[10px] text-slate-500">+ {list.length - 3} autres</div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="mb-3 font-semibold">Prochains rendez-vous</div>
        {visibleEvents.filter(e => eventEnd(e) && eventEnd(e)!.getTime() >= Date.now()).sort((a,b) => (eventStart(a)?.getTime() || 0) - (eventStart(b)?.getTime() || 0)).slice(0, 8).map((event, i) => (
          <div key={`${event.calendarId}-${event.id}-${i}`} className="flex items-center gap-3 border-b border-slate-100 py-2 last:border-0">
            <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: event.color }} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{event.summary || "(Sans titre)"}</div>
              <div className="text-xs text-slate-500">{eventStart(event)?.toLocaleString("fr-FR", { weekday: "short", day: "2-digit", month: "short", hour: event.start?.dateTime ? "2-digit" : undefined, minute: event.start?.dateTime ? "2-digit" : undefined })} · {event.calendarName}</div>
            </div>
            {calendars.find(c => c.id === event.calendarId)?.accessRole !== "reader" && <button onClick={() => openEdit(event)} className="text-xs font-medium text-[#8B0F3D] hover:underline">Modifier</button>}
          </div>
        ))}
        {visibleEvents.length === 0 && !loading && <p className="text-sm text-slate-500">Aucun rendez-vous dans la période affichée.</p>}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onMouseDown={e => { if (e.target === e.currentTarget) setModalOpen(false); }}>
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-5 flex items-center justify-between">
              <h3 className="text-lg font-bold">{editing ? "Modifier le rendez-vous" : "Nouveau rendez-vous"}</h3>
              <button onClick={() => setModalOpen(false)} className="text-xl text-slate-400 hover:text-slate-700" aria-label="Fermer">×</button>
            </div>
            <div className="space-y-3">
              <label className="block text-sm font-medium">Agenda
                <select value={form.calendarId} onChange={e => setForm(f => ({ ...f, calendarId: e.target.value }))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
                  {calendars.filter(c => c.accessRole !== "reader").map(c => <option key={c.id} value={c.id}>{c.summary}</option>)}
                </select>
              </label>
              <label className="block text-sm font-medium">Titre
                <input value={form.summary} onChange={e => setForm(f => ({ ...f, summary: e.target.value }))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" placeholder="Objet du rendez-vous" />
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-sm font-medium">Début
                  <input type="datetime-local" value={form.start} onChange={e => setForm(f => ({ ...f, start: e.target.value }))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
                </label>
                <label className="block text-sm font-medium">Fin
                  <input type="datetime-local" value={form.end} onChange={e => setForm(f => ({ ...f, end: e.target.value }))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
                </label>
              </div>
              <label className="block text-sm font-medium">Description
                <textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} rows={3} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" placeholder="Informations complémentaires..." />
              </label>
            </div>
            <div className="mt-6 flex flex-wrap justify-between gap-2">
              <div>{editing && <button onClick={deleteEvent} disabled={saving} className="rounded-lg border border-red-200 px-4 py-2 text-sm text-red-700 hover:bg-red-50">Supprimer</button>}</div>
              <div className="flex gap-2">
                <button onClick={() => setModalOpen(false)} className="rounded-lg border px-4 py-2 text-sm">Annuler</button>
                <button onClick={saveEvent} disabled={saving || !form.summary.trim()} className="rounded-lg bg-[#8B0F3D] px-4 py-2 text-sm text-white disabled:opacity-50">{saving ? "Enregistrement..." : "Enregistrer"}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
