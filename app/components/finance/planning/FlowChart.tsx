import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { money } from "@/lib/labels";
import type { Dashboard } from "@/lib/planning/model";
import { cn } from "@/lib/utils";

// One picture for the whole conversation: what comes in, where it goes,
// and whether what's left covers our goals. Everything sits on one scale
// so lengths can be compared directly; grey is context, colour is the
// comparison that matters (left over against goals).
const GREY = "hsl(var(--muted-foreground))";

export default function FlowChart({ d }: { d: Dashboard }) {
  const { takeHome, fixedBills, flexible } = d.threeMonths;
  if (takeHome <= 0 && fixedBills + flexible <= 0) return null;

  const leftover = Math.max(d.leftover, 0);
  const needed = d.funding.totalNeeded;
  const covered = Math.min(needed, leftover);
  const short = Math.max(needed - leftover, 0);

  const title =
    d.leftover < 0
      ? `Spending is ${money(-d.leftover)} a month more than comes in`
      : needed === 0
        ? `${money(leftover)} is left over each month`
        : short > 0
          ? `Goals need ${money(short)} a month more than is left over`
          : `Goals fit: ${money(needed)} of the ${money(leftover)} left over`;

  const rows = [
    { name: "Comes in", takeHome },
    { name: "Goes out", fixed: fixedBills, flexible, leftover },
    ...(needed > 0
      ? [
          {
            name: "Goals need",
            // Start under the left-over block so the two line up.
            offset: fixedBills + flexible,
            goals: covered || undefined,
            short: short || undefined,
          },
        ]
      : []),
  ];

  const key = [
    {
      label: "Take-home pay",
      value: takeHome,
      swatch: "bg-muted-foreground/25",
    },
    {
      label: "Fixed bills",
      value: fixedBills,
      swatch: "bg-muted-foreground/60",
    },
    {
      label: "Flexible spending",
      value: flexible,
      swatch: "bg-muted-foreground/40",
    },
    { label: "Left over", value: leftover, swatch: "bg-primary" },
    ...(needed > 0
      ? [{ label: "Goals", value: needed, swatch: "bg-foreground/75" }]
      : []),
    ...(short > 0
      ? [{ label: "Short", value: short, swatch: "bg-destructive" }]
      : []),
  ];

  const gap = { stroke: "hsl(var(--card))", strokeWidth: 2 };

  return (
    <figure className="rounded-lg border border-border bg-card p-4">
      <figcaption>
        <p
          className="text-base font-semibold text-foreground"
          data-testid="flow-title"
        >
          {title}
        </p>
        <p className="text-xs text-muted-foreground">
          A typical month, from the last 3
        </p>
      </figcaption>
      <div className="mt-2 w-full" role="img" aria-label={title}>
        <ResponsiveContainer width="100%" height={rows.length * 36 + 8}>
          <BarChart
            data={rows}
            layout="vertical"
            barCategoryGap={6}
            margin={{ top: 0, right: 8, bottom: 0, left: 0 }}
          >
            <XAxis type="number" hide domain={[0, "dataMax"]} />
            <YAxis
              type="category"
              dataKey="name"
              width={84}
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 12, fill: "hsl(var(--foreground))" }}
            />
            <Tooltip
              cursor={false}
              formatter={(value: number, name: string) => [money(value), name]}
              contentStyle={{
                background: "hsl(var(--card))",
                border: "1px solid hsl(var(--border))",
                borderRadius: 8,
                fontSize: 12,
              }}
            />
            <Bar
              dataKey="offset"
              stackId="flow"
              fill="transparent"
              tooltipType="none"
              isAnimationActive={false}
            />
            <Bar
              dataKey="takeHome"
              name="Take-home pay"
              stackId="flow"
              fill={GREY}
              fillOpacity={0.25}
              radius={4}
              isAnimationActive={false}
              {...gap}
            />
            <Bar
              dataKey="fixed"
              name="Fixed bills"
              stackId="flow"
              fill={GREY}
              fillOpacity={0.6}
              isAnimationActive={false}
              {...gap}
            />
            <Bar
              dataKey="flexible"
              name="Flexible spending"
              stackId="flow"
              fill={GREY}
              fillOpacity={0.4}
              isAnimationActive={false}
              {...gap}
            />
            <Bar
              dataKey="leftover"
              name="Left over"
              stackId="flow"
              fill="hsl(var(--primary))"
              isAnimationActive={false}
              {...gap}
            />
            <Bar
              dataKey="goals"
              name="Goals"
              stackId="flow"
              fill="hsl(var(--foreground))"
              fillOpacity={0.75}
              isAnimationActive={false}
              {...gap}
            />
            <Bar
              dataKey="short"
              name="Short"
              stackId="flow"
              fill="hsl(var(--destructive))"
              isAnimationActive={false}
              {...gap}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {key.map((item) => (
          <li
            key={item.label}
            className="flex items-center gap-1.5 text-xs text-muted-foreground"
          >
            <span className={cn("h-2.5 w-2.5 rounded-sm", item.swatch)} />
            {item.label}
            <span className="font-medium tabular-nums text-foreground">
              {money(item.value)}
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
