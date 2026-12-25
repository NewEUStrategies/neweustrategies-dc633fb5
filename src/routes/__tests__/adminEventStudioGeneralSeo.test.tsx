// Pola SEO wydarzenia w studiu: pod formularzem ogólnym, tylko dla ról, od
// których baza przyjmie zapis.
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EntitySeoCardProps } from "@/components/admin/seo/entity/EntitySeoCard";

const h = vi.hoisted(() => ({
  canEdit: true,
  row: null as { id: string; updated_at: string } | null,
  card: null as EntitySeoCardProps | null,
}));

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/content/contentAccess", () => ({
  useContentAccess: () => ({ canEdit: h.canEdit }),
}));
vi.mock("@/lib/events/useAdminEventDetail", () => ({
  useAdminEventDetail: () => ({ data: h.row }),
}));
vi.mock("@/components/admin/events/organisms/EventGeneralPanel", () => ({
  EventGeneralPanel: () => <form aria-label="ogólne" />,
}));
vi.mock("@/components/admin/seo/entity/EntitySeo", () => ({
  EntitySeo: (props: EntitySeoCardProps) => {
    h.card = props;
    return <section aria-label="SEO" />;
  },
}));

const { Route } = await import("@/routes/admin.events_.$eventId.general");

function mount() {
  vi.spyOn(Route, "useParams").mockReturnValue({ eventId: "e-1" });
  const Page = Route.options.component!;
  return render(<Page />);
}

beforeEach(() => {
  Object.assign(h, { canEdit: true, row: { id: "e-1", updated_at: "v1" }, card: null });
});

describe("/admin/events/$eventId/general - SEO", () => {
  it("karta dostaje wydarzenie i znacznik jego zapisu", () => {
    mount();
    expect(screen.getByRole("form", { name: "ogólne" })).toBeInTheDocument();
    expect(h.card).toEqual({ type: "event", id: "e-1", version: "v1" });
  });

  it("rola bez prawa zapisu nie widzi pól, których baza i tak nie przyjmie", () => {
    h.canEdit = false;
    mount();
    expect(screen.queryByRole("region", { name: "SEO" })).toBeNull();
  });

  it("bez wiersza wydarzenia ekran niczego nie rysuje", () => {
    h.row = null;
    expect(mount().container).toBeEmptyDOMElement();
  });
});
