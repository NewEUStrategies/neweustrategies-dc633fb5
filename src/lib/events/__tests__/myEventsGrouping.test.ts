import { describe, expect, it } from "vitest";

import { bucketOf, groupMyEvents } from "@/lib/events/myEventsGrouping";
import type { ParticipantRegistration } from "@/lib/events/participantTicketsApi";
import { makeParticipantRegistration } from "@/test/events/participantFixtures";

function registration(overrides: Partial<ParticipantRegistration> = {}): ParticipantRegistration {
  return makeParticipantRegistration({
    eventStartsAt: "2026-10-01T09:00:00.000Z",
    eventEndsAt: null,
    ...overrides,
  });
}

const NOW = new Date("2026-09-01T00:00:00.000Z");

describe("myEventsGrouping", () => {
  it("granicą jest start wydarzenia, nie status zgłoszenia", () => {
    expect(bucketOf(registration({ cancelledAt: "2026-08-20T00:00:00.000Z" }), NOW)).toBe(
      "upcoming",
    );
    expect(bucketOf(registration({ eventStartsAt: "2026-01-01T00:00:00.000Z" }), NOW)).toBe("past");
  });

  it("wydarzenie bez terminu zostaje wśród nadchodzących", () => {
    expect(bucketOf(registration({ eventStartsAt: null }), NOW)).toBe("upcoming");
  });

  it("nadchodzące rosnąco, minione malejąco", () => {
    const groups = groupMyEvents(
      [
        registration({ registrationId: "a", eventStartsAt: "2026-12-01T00:00:00.000Z" }),
        registration({ registrationId: "b", eventStartsAt: "2026-10-01T00:00:00.000Z" }),
        registration({ registrationId: "c", eventStartsAt: "2026-05-01T00:00:00.000Z" }),
        registration({ registrationId: "d", eventStartsAt: "2026-07-01T00:00:00.000Z" }),
      ],
      NOW,
    );
    expect(groups.upcoming.map((entry) => entry.registrationId)).toEqual(["b", "a"]);
    expect(groups.past.map((entry) => entry.registrationId)).toEqual(["d", "c"]);
  });

  it("wydarzenie w toku trafia do koszyka „bieżące”", () => {
    expect(
      bucketOf(
        registration({
          eventStartsAt: "2026-08-31T09:00:00.000Z",
          eventEndsAt: "2026-09-02T18:00:00.000Z",
        }),
        NOW,
      ),
    ).toBe("current");
    // Bez daty końca liczy się doba od startu.
    expect(bucketOf(registration({ eventStartsAt: "2026-08-31T20:00:00.000Z" }), NOW)).toBe(
      "current",
    );
    expect(bucketOf(registration({ eventStartsAt: "2026-08-25T20:00:00.000Z" }), NOW)).toBe("past");
  });

  it("wydarzenie bez czytelnej daty stoi na końcu nadchodzących, nie w archiwum", () => {
    const groups = groupMyEvents(
      [
        registration({ registrationId: "bez-daty", eventStartsAt: null }),
        registration({ registrationId: "zepsuta", eventStartsAt: "wkrótce" }),
        registration({ registrationId: "z-data" }),
      ],
      NOW,
    );
    expect(groups.upcoming.map((entry) => entry.registrationId)).toEqual([
      "z-data",
      "bez-daty",
      "zepsuta",
    ]);
    expect(groups.past).toEqual([]);
  });

  it("trwające rosnąco: pierwsze to, które zaczęło się najwcześniej", () => {
    const groups = groupMyEvents(
      [
        registration({ registrationId: "pozniej", eventStartsAt: "2026-08-31T20:00:00.000Z" }),
        registration({ registrationId: "wczesniej", eventStartsAt: "2026-08-31T08:00:00.000Z" }),
      ],
      NOW,
    );
    expect(groups.current.map((entry) => entry.registrationId)).toEqual(["wczesniej", "pozniej"]);
  });
});
