"use client";

import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatCurrencyCompact, formatMonthLabel } from "@/lib/format";

interface Point {
  month: string;
  tourProfit: number;
  expectedProfit: number;
  totalCost: number;
  cumulativeNet: number | null;
}

/** Monthly tour profit (earned + expected) vs costs, with the running net result. */
export function BusinessHealthChart({ data }: { data: Point[] }) {
  return (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart data={data} margin={{ top: 5, right: 8, left: 0, bottom: 0 }} barCategoryGap="24%">
        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
        <XAxis
          dataKey="month"
          tickFormatter={formatMonthLabel}
          tick={{ fontSize: 11, fill: "#9ca3af" }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tickFormatter={formatCurrencyCompact}
          tick={{ fontSize: 11, fill: "#9ca3af" }}
          axisLine={false}
          tickLine={false}
          width={64}
        />
        <Tooltip formatter={(v) => formatCurrencyCompact(Number(v))} labelFormatter={(l) => formatMonthLabel(String(l))} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <ReferenceLine y={0} stroke="rgba(148,163,184,0.6)" />
        <Bar dataKey="tourProfit" name="Tour profit" stackId="p" fill="hsl(158 64% 32%)" maxBarSize={34} />
        <Bar
          dataKey="expectedProfit"
          name="Expected (booked)"
          stackId="p"
          fill="hsl(158 50% 70%)"
          radius={[4, 4, 0, 0]}
          maxBarSize={34}
        />
        <Bar dataKey="totalCost" name="Costs" fill="hsl(12 76% 58%)" radius={[4, 4, 0, 0]} maxBarSize={34} />
        <Line
          dataKey="cumulativeNet"
          name="Net result so far"
          stroke="hsl(217 91% 55%)"
          strokeWidth={2.5}
          dot={{ r: 3, strokeWidth: 0, fill: "hsl(217 91% 55%)" }}
          connectNulls={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
