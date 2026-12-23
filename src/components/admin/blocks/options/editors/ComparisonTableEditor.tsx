// Tabela porównawcza: pozycje są kolumnami, a cechy wierszami. Kolumny i komórki
// leżą w dokumencie osobno i łączy je tylko kolejność, dlatego każda zmiana
// listy kolumn przestawia razem z nią komórki wszystkich wierszy i wyróżnienie.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-block-forms";
import "@/lib/i18n-editor-panel";
import { ItemList } from "@/components/admin/editor-panel/fields/ItemList";
import { PanelField } from "@/components/admin/editor-panel/PanelField";
import { jsonList, num, objList, str } from "@/components/blocks/renderer/data";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { toJson } from "@/lib/content-model/json";
import type { Json } from "@/lib/blocks/types";
import type { BlockFormProps } from "../blockFields";

interface Column {
  name: string;
  /** Miejsce w zapisanym dokumencie; brak = kolumna właśnie dodana. */
  from?: number;
}

interface Row {
  feature: string;
  values: string[];
}

const NO_COLUMN = -1;
const cellText = (value: Json | undefined): string => String(value ?? "");

export function ComparisonTableEditor({ block, onChange }: BlockFormProps) {
  const { t } = useTranslation();
  const { data } = block;
  const columns = jsonList(data, "columns").map((name, from): Column => ({
    name: cellText(name),
    from,
  }));
  const rows = objList(data, "rows", (row): Row => {
    const values = jsonList(row, "values");
    return { feature: str(row, "feature"), values: columns.map((_, i) => cellText(values[i])) };
  });
  const featured = num(data, "featuredIndex", NO_COLUMN);

  const write = (patch: Record<string, Json>) =>
    onChange({ ...block, data: { ...data, ...patch } });

  const writeColumns = (next: Column[]) =>
    write({
      columns: next.map((column) => column.name),
      rows: toJson(
        rows.map((row) => ({
          ...row,
          values: next.map(({ from }) => (from === undefined ? "" : row.values[from])),
        })),
      ),
      featuredIndex: featured < 0 ? NO_COLUMN : next.findIndex(({ from }) => from === featured),
    });

  const columnName = (index: number) =>
    columns[index].name.trim() || t("editorPanel.list.item", { n: index + 1 });

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <ItemList
          label={t("blockForm.tableColumns")}
          items={columns}
          onChange={writeColumns}
          titleOf={(column) => column.name}
          create={(): Column => ({ name: "" })}
        >
          {(column, onColumnChange) => (
            <>
              <PanelField label={t("blockForm.name")}>
                <Input
                  value={column.name}
                  onChange={(e) => onColumnChange({ ...column, name: e.target.value })}
                  className="h-8 text-xs"
                />
              </PanelField>
              <PanelField label={t("blockForm.highlightColumn")} inline>
                <Switch
                  checked={column.from === featured}
                  onCheckedChange={(on) =>
                    write({ featuredIndex: on ? (column.from ?? NO_COLUMN) : NO_COLUMN })
                  }
                />
              </PanelField>
            </>
          )}
        </ItemList>
        <p className="text-[11px] leading-snug text-muted-foreground">
          {t("blockForm.tableColumnsHint")}
        </p>
      </div>
      <div className="space-y-1">
        <ItemList
          label={t("blockForm.tableRows")}
          items={rows}
          onChange={(next) => write({ rows: toJson(next) })}
          titleOf={(row) => row.feature}
          create={(): Row => ({ feature: "", values: columns.map(() => "") })}
        >
          {(row, onRowChange) => (
            <>
              <PanelField label={t("blockForm.feature")}>
                <Input
                  value={row.feature}
                  onChange={(e) => onRowChange({ ...row, feature: e.target.value })}
                  className="h-8 text-xs"
                />
              </PanelField>
              {row.values.map((value, index) => (
                <PanelField key={index} label={columnName(index)}>
                  <Input
                    value={value}
                    onChange={(e) =>
                      onRowChange({
                        ...row,
                        values: row.values.map((cell, i) => (i === index ? e.target.value : cell)),
                      })
                    }
                    className="h-8 text-xs"
                  />
                </PanelField>
              ))}
            </>
          )}
        </ItemList>
        <p className="text-[11px] leading-snug text-muted-foreground">
          {t("blockForm.tableRowsHint")}
        </p>
      </div>
    </div>
  );
}
