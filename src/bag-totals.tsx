import { createRoot, type Root } from "react-dom/client";
import { RollingNumber } from "@/components/kokonutui/rolling-number";
import { displayMeta } from "../js/currency.js?v=fx1";
import "./kokonut.css?v=kit2";

export type TotalRow = {
  id: string;
  label: string;
  amount: number;
  strong?: boolean;
};

const figure = (amount: number, locale: string) => {
  const meta = displayMeta();
  return `${meta.symbol}${new Intl.NumberFormat(locale, {
    minimumFractionDigits: meta.digits,
    maximumFractionDigits: meta.digits,
  }).format(amount)}`;
};

export function BagTotals({
  rows,
  locale,
}: {
  rows: TotalRow[];
  locale: string;
}) {
  return (
    <div className="bag-fees">
      {rows.map((row) => {
        const text = figure(row.amount, locale);
        return (
          <p className={row.strong ? "trade-total" : undefined} key={row.id}>
            <span>{row.label}</span>
            <span className="trade-money">
              <span className="sr-only">{text}</span>
              <RollingNumber value={text} />
            </span>
          </p>
        );
      })}
    </div>
  );
}

export type TotalsView = {
  update: (rows: TotalRow[], locale: string) => void;
  unmount: () => void;
};

export const mountTotals = (
  host: HTMLElement,
  rows: TotalRow[],
  locale: string
): TotalsView => {
  const root: Root = createRoot(host);
  const draw = (next: TotalRow[], nextLocale: string) => {
    root.render(<BagTotals locale={nextLocale} rows={next} />);
  };
  draw(rows, locale);
  return {
    update: draw,
    unmount: () => root.unmount(),
  };
};
