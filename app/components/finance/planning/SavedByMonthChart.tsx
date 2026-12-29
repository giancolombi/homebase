import {
  Bar,
  BarChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { money } from "@/lib/labels";
import type { YearMonth } from "@/lib/moneyYear";

interface Props {
  /** The sentence the picture is for: what the year came to. */
  title: string;
  year: number;
  months: YearMonth[];
}

const UP = "Saved";
const DOWN = "Spent more than came in";

/**
 * One year, month by month: what was left of take-home pay after spending,
 * as kept at each money date. A month with no money date is a gap, not a
 * zero. Bars above the line were saved; bars below spent more than came in.
 */
export default function SavedByMonthChart({ title, year, months }: Props) {
  const rows = months.map((m) => ({
    letter: m.letter,
    name: m.name,
    up: m.saved !== null && m.saved >= 0 ? m.saved : undefined,
    down: m.saved !== null && m.saved < 0 ? m.saved : undefined,
  }));
  const any = months.some((m) => m.saved !== null);
  const anyDown = months.some((m) => m.saved !== null && m.saved < 0);

  return (
    <figure data-testid="money-year-chart">
      <figcaption>
        <p
          data-testid="money-year-title"
          className="break-words text-base font-semibold text-foreground"
        >
          {title}
        </p>
        <p className="text-xs text-muted-foreground">
          Left of take-home pay after spending, month by month
        </p>
      </figcaption>
      {any && (
        <>
          <div className="mt-2 w-full" role="img" aria-label={title}>
            <ResponsiveContainer width="100%" height={160}>
              <BarChart
                data={rows}
                stackOffset="sign"
                barCategoryGap="18%"
                margin={{ top: 4, right: 0, bottom: 0, left: 0 }}
              >
                <XAxis
                  dataKey="letter"
                  interval={0}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                />
                <YAxis hide domain={["dataMin", "dataMax"]} />
                <ReferenceLine y={0} stroke="hsl(var(--border))" />
                <Tooltip
                  cursor={{ fill: "hsl(var(--muted))", fillOpacity: 0.5 }}
                  labelFormatter={(_, payload) =>
                    `${payload?.[0]?.payload?.name ?? ""} ${year}`
                  }
                  formatter={(value: number, name: string) => [
                    money(Math.abs(value)),
                    name,
                  ]}
                  contentStyle={{
                    background: "hsl(var(--card))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Bar
                  dataKey="up"
                  name={UP}
                  stackId="saved"
                  fill="hsl(var(--primary))"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="down"
                  name={DOWN}
                  stackId="saved"
                  fill="hsl(var(--destructive))"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {anyDown && (
            <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
              {[
                { label: UP, swatch: "bg-primary" },
                { label: DOWN, swatch: "bg-destructive" },
              ].map((item) => (
                <li
                  key={item.label}
                  className="flex items-center gap-1.5 text-xs text-muted-foreground"
                >
                  <span className={`h-2.5 w-2.5 rounded-sm ${item.swatch}`} />
                  {item.label}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {/* The same numbers as words, for a screen reader. */}
      <div className="sr-only">
        <table>
          <caption>What was saved each month of {year}</caption>
          <thead>
            <tr>
              <th scope="col">Month</th>
              <th scope="col">Saved</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month}>
                <th scope="row">{m.name}</th>
                <td>
                  {m.saved !== null
                    ? money(m.saved)
                    : m.date
                      ? "Not kept"
                      : "No money date"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
