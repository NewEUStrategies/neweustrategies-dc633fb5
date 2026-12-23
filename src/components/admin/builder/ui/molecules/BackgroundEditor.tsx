// Molecule: section background editor (color/image/gradient/video).
import { AddressField } from "@/components/admin/editor-panel/fields/AddressField";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import type {
  BackgroundSettings,
  BackgroundType,
  BackgroundPosition,
  BackgroundRepeat,
  BackgroundSize,
  BackgroundAttachment,
  GradientType,
} from "@/lib/builder/types";
import { useAdminLang } from "@/lib/builder/labelsEn";
import { Row, ColorInput, NumberInput } from "../atoms";
import { ImageSlot } from "../organisms/widget-properties/ImageSlot";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";

/** Położenie obrazu: klucz strony pionowej i poziomej. */
const POSITIONS: ReadonlyArray<[BackgroundPosition, ...string[]]> = [
  ["center center", "center"],
  ["top center", "top"],
  ["top left", "top", "left"],
  ["top right", "top", "right"],
  ["center left", "left"],
  ["center right", "right"],
  ["bottom center", "bottom"],
  ["bottom left", "bottom", "left"],
  ["bottom right", "bottom", "right"],
];

const REPEATS: ReadonlyArray<[BackgroundRepeat, string]> = [
  ["no-repeat", "repeatNone"],
  ["repeat", "repeatAll"],
  ["repeat-x", "repeatX"],
  ["repeat-y", "repeatY"],
];

const SIZES: ReadonlyArray<[BackgroundSize, string]> = [
  ["cover", "sizeCover"],
  ["contain", "sizeContain"],
  ["auto", "sizeAuto"],
];

interface Props {
  value: BackgroundSettings | undefined;
  onChange: (mut: (b: BackgroundSettings) => void) => void;
  /** Film rysuje tylko zwykłe tło sekcji - nie nakładka, najechanie ani sekcja wewnętrzna. */
  video?: boolean;
}

export function BackgroundEditor({ value, onChange, video = false }: Props) {
  const { t } = useTranslation();
  const lang = useAdminLang();
  const b = value ?? {};
  return (
    <>
      <Row label={t("builder.background.type")}>
        <Select
          value={b.type ?? "none"}
          onValueChange={(v) =>
            onChange((x) => {
              x.type = v as BackgroundType;
            })
          }
        >
          <SelectTrigger className="h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{t("builder.common.none")}</SelectItem>
            <SelectItem value="classic">{t("builder.background.classic")}</SelectItem>
            <SelectItem value="gradient">{t("builder.background.gradient")}</SelectItem>
            {/* Typ bez własnego rysunku zostaje na liście tylko tam, gdzie jest
                już zapisany - strona pokazuje z niego sam kolor. */}
            {video || b.type === "video" ? (
              <SelectItem value="video">{t("builder.background.video")}</SelectItem>
            ) : null}
            {b.type === "slideshow" ? (
              <SelectItem value="slideshow">{t("builder.background.slideshow")}</SelectItem>
            ) : null}
          </SelectContent>
        </Select>
      </Row>

      {(b.type === "classic" || b.type === "video" || b.type === "slideshow") && (
        <Row label={t("builder.common.color")}>
          <ColorInput
            value={b.color}
            onChange={(v) =>
              onChange((x) => {
                x.color = v;
              })
            }
          />
        </Row>
      )}

      {b.type === "classic" && (
        <>
          <ImageSlot
            label={t("builder.background.imageUrl")}
            value={b.imageUrl ?? ""}
            onChange={(url) =>
              onChange((x) => {
                x.imageUrl = url || undefined;
              })
            }
          />
          <Row label={t("builder.background.position")}>
            <Select
              value={b.position ?? "center center"}
              onValueChange={(v) =>
                onChange((x) => {
                  x.position = v as BackgroundPosition;
                })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {POSITIONS.map(([position, ...sides]) => (
                  <SelectItem key={position} value={position}>
                    {sides.map((side) => t(`builder.common.${side}`)).join(" + ")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
          <Row label={t("builder.background.repeat")}>
            <Select
              value={b.repeat ?? "no-repeat"}
              onValueChange={(v) =>
                onChange((x) => {
                  x.repeat = v as BackgroundRepeat;
                })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REPEATS.map(([repeat, name]) => (
                  <SelectItem key={repeat} value={repeat}>
                    {t(`builder.background.${name}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
          <Row label={t("builder.background.size")}>
            <Select
              value={b.size ?? "cover"}
              onValueChange={(v) =>
                onChange((x) => {
                  x.size = v as BackgroundSize;
                })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SIZES.map(([size, name]) => (
                  <SelectItem key={size} value={size}>
                    {t(`builder.background.${name}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
          <Row label={t("builder.background.attachment")}>
            <Select
              value={b.attachment ?? "scroll"}
              onValueChange={(v) =>
                onChange((x) => {
                  x.attachment = v as BackgroundAttachment;
                })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="scroll">{t("builder.background.attachmentScroll")}</SelectItem>
                <SelectItem value="fixed">{t("builder.background.attachmentFixed")}</SelectItem>
              </SelectContent>
            </Select>
          </Row>
        </>
      )}

      {b.type === "gradient" && (
        <>
          <Row label={t("builder.background.gradientType")}>
            <Select
              value={b.gradientType ?? "linear"}
              onValueChange={(v) =>
                onChange((x) => {
                  x.gradientType = v as GradientType;
                })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="linear">{t("builder.background.linear")}</SelectItem>
                <SelectItem value="radial">{t("builder.background.radial")}</SelectItem>
              </SelectContent>
            </Select>
          </Row>
          <Row label={t("builder.background.color1")}>
            <ColorInput
              value={b.gradientColor}
              onChange={(v) =>
                onChange((x) => {
                  x.gradientColor = v;
                })
              }
            />
          </Row>
          <Row label={t("builder.background.location1")}>
            <NumberInput
              value={b.gradientLocation}
              onChange={(n) =>
                onChange((x) => {
                  x.gradientLocation = n;
                })
              }
              min={0}
              max={100}
              suffix="%"
            />
          </Row>
          <Row label={t("builder.background.color2")}>
            <ColorInput
              value={b.gradientColor2}
              onChange={(v) =>
                onChange((x) => {
                  x.gradientColor2 = v;
                })
              }
            />
          </Row>
          <Row label={t("builder.background.location2")}>
            <NumberInput
              value={b.gradientLocation2}
              onChange={(n) =>
                onChange((x) => {
                  x.gradientLocation2 = n;
                })
              }
              min={0}
              max={100}
              suffix="%"
            />
          </Row>
          {(b.gradientType ?? "linear") === "linear" && (
            <Row label={t("builder.background.angle")}>
              <NumberInput
                value={b.gradientAngle}
                onChange={(n) =>
                  onChange((x) => {
                    x.gradientAngle = n;
                  })
                }
                min={0}
                max={360}
                suffix="°"
              />
            </Row>
          )}
        </>
      )}

      {video && b.type === "video" && (
        <Row label={t("builder.background.videoUrl")} hint={t("builder.background.videoHint")}>
          <AddressField
            kind="file"
            lang={lang}
            value={b.videoUrl ?? ""}
            onChange={(url) =>
              onChange((x) => {
                x.videoUrl = url || undefined;
              })
            }
          />
        </Row>
      )}
    </>
  );
}
