// Kalendarz redakcyjny (B1): /admin/posts/calendar - miesięczny widok
// opublikowanych i zaplanowanych wpisów nad istniejącymi statusami
// i publish_at, z przeciąganiem terminów (dnd-kit, już w zależnościach).
//
// Zasady:
//   - PUBLISHED: kropka read-only (przeciągnięcie re-datowałoby archiwum,
//     sitemapy i feedy - świadomie zablokowane),
//   - SCHEDULED: przeciągnięcie na inny dzień przenosi datę publikacji
//     (godzina zachowana), przez updatePost - bramka workflow serwera
//     i trigger DB obowiązują jak w edytorze,
//   - szkice/recenzje bez terminu: boczny panel; przeciągnięcie na dzień
//     planuje publikację (status scheduled + publish_at 09:00) - tylko
//     dla ról z prawem publikacji (UI ukrywa, serwer i tak egzekwuje).
// Czysta matematyka dat (poniedziałek pierwszym dniem tygodnia), bez
// zależności kalendarzowych.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { updatePost } from "@/lib/content.functions";
import { Button } from "@/components/ui/button";
import {
  canReschedule,
  dayKey,
  entryDate,
  gridRange,
  groupByDay,
  monthGrid,
  rescheduleTarget,
  type CalendarEntry,
} from "@/components/admin/post-editor/lib/editorialCalendar";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { adminPageHead } from "@/lib/adminPageHead";
import { ArrowLeft } from "@/lib/lucide-shim";
import { ChevronLeft, ChevronRight, CalendarDays, GripVertical } from "lucide-react";

export const Route = createFileRoute("/admin/posts/calendar")({
  head: () =>
    adminPageHead(
      "Kalendarz redakcyjny",
      "Miesięczny widok opublikowanych i zaplanowanych wpisów z przenoszeniem terminów.",
    ),
  component: EditorialCalendar,
});

interface CalendarPost extends CalendarEntry {
  slug: string;
  title_pl: string;
  title_en: string;
  updated_at: string;
}

const WEEKDAYS = {
  pl: ["Pn", "Wt", "Śr", "Cz", "Pt", "So", "Nd"],
  en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
} as const;

function DraggableEntry({
  post,
  lang,
  draggable,
}: {
  post: CalendarPost;
  lang: string;
  draggable: boolean;
}) {
  const { t } = useTranslation();
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: post.id,
    disabled: !draggable,
  });
  const title =
    (lang === "en" ? post.title_en || post.title_pl : post.title_pl || post.title_en) || post.slug;
  const scheduled = post.status === "scheduled";
  const time = entryDate(post);
  const hhmm = time
    ? new Date(time).toLocaleTimeString(lang === "en" ? "en-GB" : "pl-PL", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";
  return (
    <div
      ref={setNodeRef}
      style={transform ? { transform: `translate(${transform.x}px, ${transform.y}px)` } : undefined}
      className={`group flex items-center gap-1 rounded-[6px] px-1.5 py-1 text-[11px] leading-tight border ${
        scheduled
          ? "border-brand/40 bg-brand/10 text-brand-ink dark:text-brand"
          : "border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200"
      } ${isDragging ? "opacity-60 z-30 relative shadow-lg" : ""}`}
    >
      {draggable && (
        <button
          type="button"
          {...listeners}
          {...attributes}
          aria-label={t("admin.calendar.dragHandle")}
          className="inline-flex shrink-0 cursor-grab items-center justify-center text-muted-foreground opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100 active:cursor-grabbing pointer-coarse:opacity-100"
        >
          <GripVertical className="size-3" aria-hidden="true" />
        </button>
      )}
      <Link
        to="/admin/posts/$slug"
        params={{ slug: post.slug }}
        className="min-w-0 flex-1 truncate hover:underline"
        title={title}
      >
        {hhmm && <span className="mr-1 text-[11px] tabular-nums">{hhmm}</span>}
        {title}
      </Link>
    </div>
  );
}

function DayCell({
  day,
  inMonth,
  today,
  posts,
  lang,
  canPublish,
}: {
  day: Date;
  inMonth: boolean;
  today: boolean;
  posts: CalendarPost[];
  lang: string;
  canPublish: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: dayKey(day) });
  return (
    <div
      ref={setNodeRef}
      className={`min-h-24 border border-border/60 p-1 flex flex-col gap-1 transition ${
        inMonth ? "bg-card" : "bg-muted/30 text-muted-foreground"
      } ${isOver ? "ring-2 ring-brand ring-inset" : ""}`}
    >
      <span
        className={`self-end text-[11px] tabular-nums ${
          today
            ? "inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand text-brand-foreground font-semibold"
            : ""
        }`}
      >
        {day.getDate()}
      </span>
      {posts.map((p) => (
        <DraggableEntry
          key={p.id}
          post={p}
          lang={lang}
          draggable={canReschedule(p, { canPublish })}
        />
      ))}
    </div>
  );
}

function EditorialCalendar() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language ?? "pl";
  const { tenantId, isAdmin: canPublish } = useAuth();
  const qc = useQueryClient();
  const update$ = useServerFn(updatePost);
  const [anchor, setAnchor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [saving, setSaving] = useState(false);

  const grid = useMemo(() => monthGrid(anchor), [anchor]);
  const { start: rangeStart, end: rangeEnd } = useMemo(() => gridRange(grid), [grid]);

  const {
    data: monthPosts,
    isError: monthFailed,
    isFetching: monthFetching,
    refetch: refetchMonth,
  } = useQuery({
    enabled: !!tenantId,
    queryKey: ["admin", "posts-calendar", tenantId, dayKey(rangeStart)] as const,
    queryFn: async (): Promise<CalendarPost[]> => {
      const startIso = rangeStart.toISOString();
      const endIso = rangeEnd.toISOString();
      const { data, error } = await supabase
        .from("posts")
        .select("id, slug, title_pl, title_en, status, published_at, publish_at, updated_at")
        .eq("tenant_id", tenantId!)
        .is("deleted_at", null)
        .or(
          `and(status.eq.published,published_at.gte.${startIso},published_at.lt.${endIso}),and(status.eq.scheduled,publish_at.gte.${startIso},publish_at.lt.${endIso})`,
        )
        .limit(500);
      if (error) throw error;
      return (data ?? []) as CalendarPost[];
    },
  });

  const {
    data: backlog,
    isError: backlogFailed,
    isFetching: backlogFetching,
    refetch: refetchBacklog,
  } = useQuery({
    enabled: !!tenantId && canPublish,
    queryKey: ["admin", "posts-calendar-backlog", tenantId] as const,
    queryFn: async (): Promise<CalendarPost[]> => {
      const { data, error } = await supabase
        .from("posts")
        .select("id, slug, title_pl, title_en, status, published_at, publish_at, updated_at")
        .eq("tenant_id", tenantId!)
        .is("deleted_at", null)
        .in("status", ["draft", "pending_review"])
        .order("updated_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as CalendarPost[];
    },
  });

  const byDay = useMemo(() => groupByDay(monthPosts ?? []), [monthPosts]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const onDragEnd = async (event: DragEndEvent) => {
    const targetDay = event.over?.id;
    const postId = event.active.id;
    if (typeof targetDay !== "string" || typeof postId !== "string" || saving) return;
    const all = [...(monthPosts ?? []), ...(backlog ?? [])];
    const post = all.find((p) => p.id === postId);
    if (!post) return;

    // Godzina zachowana, szkic dostaje 09:00, ten sam dzień to brak zapisu,
    // a wpis OPUBLIKOWANY jest odrzucany - reguła i jej uzasadnienie żyją
    // w `editorialCalendar`, więc pyta o nią zarówno uchwyt przeciągania
    // (prop `draggable`), jak i to miejsce, które faktycznie zapisuje.
    const outcome = rescheduleTarget(post, targetDay, { canPublish });
    if (outcome.kind !== "reschedule") return;

    setSaving(true);
    try {
      await update$({
        data: { id: post.id, fields: { status: "scheduled", publish_at: outcome.publishAtIso } },
      });
      toast.success(t("admin.calendar.rescheduled"));
      void qc.invalidateQueries({ queryKey: ["admin", "posts-calendar"] });
      void qc.invalidateQueries({ queryKey: ["admin", "posts-calendar-backlog"] });
      void qc.invalidateQueries({ queryKey: ["admin-posts"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const monthLabel = anchor.toLocaleDateString(lang === "en" ? "en-GB" : "pl-PL", {
    month: "long",
    year: "numeric",
  });
  const todayKey = dayKey(new Date());
  const weekdays = WEEKDAYS[lang === "en" ? "en" : "pl"];

  return (
    <>
      <AdminPageHeader
        icon={CalendarDays}
        title={t("admin.calendar.title")}
        description={canPublish ? t("admin.calendar.dragHint") : undefined}
        back={
          <Link
            to="/admin/posts"
            className="inline-flex items-center gap-1 underline-offset-2 hover:text-foreground hover:underline"
          >
            <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" />
            {t("admin.calendar.backToList")}
          </Link>
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          aria-label={t("admin.calendar.prevMonth")}
          title={t("admin.calendar.prevMonth")}
          onClick={() => setAnchor((a) => new Date(a.getFullYear(), a.getMonth() - 1, 1))}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            const now = new Date();
            setAnchor(new Date(now.getFullYear(), now.getMonth(), 1));
          }}
        >
          {t("admin.calendar.today")}
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label={t("admin.calendar.nextMonth")}
          title={t("admin.calendar.nextMonth")}
          onClick={() => setAnchor((a) => new Date(a.getFullYear(), a.getMonth() + 1, 1))}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
        <h2 className="m-0 ml-1 first-letter:uppercase" aria-live="polite">
          {monthLabel}
        </h2>
        <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 text-[11px] leading-none">
            <span className="size-2.5 shrink-0 rounded-sm border border-emerald-500/40 bg-emerald-500/20" />
            {t("admin.status.published")}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[11px] leading-none">
            <span className="size-2.5 shrink-0 rounded-sm border border-brand/40 bg-brand/20" />
            {t("admin.status.scheduled")}
          </span>
        </div>
      </div>

      <DndContext sensors={sensors} onDragEnd={(e) => void onDragEnd(e)}>
        <div
          className={`grid gap-6 ${canPublish ? "lg:grid-cols-[minmax(0,1fr)_240px]" : "grid-cols-[minmax(0,1fr)]"}`}
        >
          <div className="min-w-0">
            {monthFailed ? (
              <AdminLoadError
                className="p-3"
                onRetry={() => void refetchMonth()}
                retrying={monthFetching}
              />
            ) : null}
            <div className="overflow-x-auto">
              <div className="min-w-[640px]">
                <div className="mb-1 grid grid-cols-7 text-center text-[11px] uppercase tracking-wide text-muted-foreground">
                  {weekdays.map((weekday) => (
                    <span key={weekday} className="text-[11px]">
                      {weekday}
                    </span>
                  ))}
                </div>
                <div className="grid grid-cols-7 overflow-hidden rounded-md border border-border">
                  {grid.map((day) => {
                    const key = dayKey(day);
                    return (
                      <DayCell
                        key={key}
                        day={day}
                        inMonth={day.getMonth() === anchor.getMonth()}
                        today={key === todayKey}
                        posts={byDay.get(key) ?? []}
                        lang={lang}
                        canPublish={canPublish}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {canPublish && (
            <aside>
              <h2 className="mb-2">{t("admin.calendar.backlog")}</h2>
              {backlogFailed ? (
                <AdminLoadError
                  className="justify-start p-0"
                  onRetry={() => void refetchBacklog()}
                  retrying={backlogFetching}
                />
              ) : (
                <div className="space-y-1.5">
                  {(backlog ?? []).length === 0 && (
                    <p className="m-0 text-xs text-muted-foreground">
                      {t("admin.calendar.backlogEmpty")}
                    </p>
                  )}
                  {(backlog ?? []).map((p) => (
                    <DraggableEntry
                      key={p.id}
                      post={p}
                      lang={lang}
                      draggable={canReschedule(p, { canPublish })}
                    />
                  ))}
                </div>
              )}
            </aside>
          )}
        </div>
      </DndContext>
    </>
  );
}
