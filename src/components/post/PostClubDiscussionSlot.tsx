// Miejsce na blok „Dyskusja w klubie" pod artykułem.
//
// Statyczny jest tylko ten pusty znacznik. Właściwy blok (zapytania, słownik,
// znaczniki) dociąga się dopiero, gdy czytelnik zbliży się do końca tekstu:
// większość odsłon nigdy tu nie dochodzi, a większość artykułów nie ma wątków
// klubowych. Znacznik ma zerową wysokość, więc brak bloku nie zostawia odstępu.
//
// Ten plik siedzi w grafie trasy artykułu - nie importuj tu nic z modułu klubów.
import { lazy, Suspense } from "react";
import { useInView } from "@/hooks/use-in-view";

const PostClubDiscussion = lazy(() =>
  import("@/components/post/PostClubDiscussion").then((m) => ({ default: m.PostClubDiscussion })),
);

export interface PostClubDiscussionProps {
  postId: string;
  /** Tytuł w języku czytania - podpowiedź tytułu nowego wątku. */
  title: string;
  lang: "pl" | "en";
  /** Czy zapraszać do rozpoczęcia dyskusji (fałsz, gdy treść jest za bramką). */
  canStart: boolean;
}

export function PostClubDiscussionSlot(props: PostClubDiscussionProps) {
  const { ref, inView } = useInView<HTMLDivElement>({ rootMargin: "600px 0px", threshold: 0 });
  return (
    <div ref={ref} className="no-print">
      {inView ? (
        <Suspense fallback={null}>
          <PostClubDiscussion {...props} />
        </Suspense>
      ) : null}
    </div>
  );
}
