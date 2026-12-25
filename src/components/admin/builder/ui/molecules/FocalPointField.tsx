// Punkt obrazu, który ma zostać w kadrze: wskazanie myszą albo dwie liczby -
// z klawiatury samego obrazu nie da się wskazać.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { objectPosition, parseObjectPosition } from "@/lib/builder/objectPosition";
import { ClampedNumberInput } from "../atoms/ClampedNumberInput";
import { FocalPointPicker } from "../atoms/FocalPointPicker";

interface Props {
  image: string;
  /** Wartość CSS `object-position`; pusta = środek. */
  value: string;
  onChange: (value: string) => void;
}

export function FocalPointField({ image, value, onChange }: Props) {
  const { t } = useTranslation();
  const point = parseObjectPosition(value);
  return (
    <div className="space-y-1.5">
      <FocalPointPicker
        image={image}
        {...point}
        onChange={(x, y) => onChange(objectPosition({ x, y }))}
      />
      <div className="grid grid-cols-2 gap-1.5">
        {(["x", "y"] as const).map((axis) => (
          <ClampedNumberInput
            key={axis}
            value={point[axis]}
            min={0}
            max={100}
            ariaLabel={t(`builder.focalPoint.${axis}`)}
            onCommit={(next) => onChange(objectPosition({ ...point, [axis]: next ?? 50 }))}
          />
        ))}
      </div>
    </div>
  );
}
