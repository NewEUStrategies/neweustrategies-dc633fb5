import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
  type ComponentProps,
} from "react";
import { ChartTooltip } from "./ChartTooltip";

type Anchor = { x: number; y: number };
export interface TooltipHandle {
  move(point: Anchor): void;
}

// One component per active shape. At most one tooltip update per animation
// frame, independent of the number of SVG paths underneath it.
export function MovingMapTooltip({
  handle,
  ...props
}: ComponentProps<typeof ChartTooltip> & { handle: Ref<TooltipHandle> }) {
  const [point, setPoint] = useState<Anchor>();
  const pending = useRef<Anchor>({ x: 0, y: 0 });
  const frame = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    },
    [],
  );
  useImperativeHandle(
    handle,
    () => ({
      move(next) {
        pending.current = next;
        if (frame.current === null)
          frame.current = requestAnimationFrame(() => {
            frame.current = null;
            setPoint(pending.current);
          });
      },
    }),
    [],
  );
  return <ChartTooltip {...props} {...point} />;
}
