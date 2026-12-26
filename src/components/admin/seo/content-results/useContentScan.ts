// „Policz teraz": serwer sam ocenia treści co pięć minut, a ten przycisk
// opróżnia kolejkę od razu, porcja po porcji.
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { scanContentNow } from "@/lib/seo/contentLinks.functions";
import { contentScoresKey, linkReportKey } from "@/lib/seo/contentMeasurements";

export interface ContentScan {
  /** `null` = nic się nie liczy. */
  progress: { done: number; total: number } | null;
  failed: boolean;
  run: () => void;
  stop: () => void;
}

export function useContentScan(tenantId: string): ContentScan {
  const qc = useQueryClient();
  const scan = useServerFn(scanContentNow);
  const [progress, setProgress] = useState<ContentScan["progress"]>(null);
  const [failed, setFailed] = useState(false);
  const active = useRef<AbortController | null>(null);

  const stop = useCallback(() => active.current?.abort(), []);
  useEffect(() => stop, [stop]);

  const run = () => {
    if (active.current) return;
    const { signal } = (active.current = new AbortController());
    setFailed(false);
    setProgress({ done: 0, total: 0 });

    const work = async () => {
      let done = 0;
      while (!signal.aborted) {
        const { scanned, due } = await scan();
        const total = done + due;
        done += scanned;
        if (!signal.aborted) setProgress({ done, total });
        if (scanned === 0 || scanned >= due) return;
      }
    };

    void work()
      .catch(() => {
        if (!signal.aborted) setFailed(true);
      })
      .finally(() => {
        active.current = null;
        setProgress(null);
        // Także po przerwaniu: gotowe porcje są już zapisane.
        void qc.invalidateQueries({ queryKey: contentScoresKey(tenantId) });
        void qc.invalidateQueries({ queryKey: linkReportKey(tenantId) });
      });
  };

  return { progress, failed, run, stop };
}
