import { useId } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type ActivityPoint = {
  label: string;
  reports: number;
  actions: number;
};

export type CategoryPoint = {
  name: string;
  value: number;
  color: string;
};

export type StatusSlice = {
  name: string;
  value: number;
  color: string;
};

const tooltipStyle = {
  background: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  boxShadow: "var(--elev-pop)",
  fontSize: 12.5,
  color: "var(--popover-foreground)",
  padding: "8px 10px",
} as const;

const tooltipLabelStyle = {
  color: "var(--muted-foreground)",
  fontSize: 11.5,
  marginBottom: 2,
} as const;

const tooltipItemStyle = {
  fontSize: 12.5,
  padding: 0,
} as const;

const axisTick = { fontSize: 11, fill: "var(--muted-foreground)" } as const;

export function ActivityChart({ data }: { data: ActivityPoint[] }) {
  const gradientId = useId().replaceAll(":", "");
  return (
    <div className="h-[240px] w-full" role="img" aria-label="Reports filed and admin actions over the last seven days">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id={`${gradientId}-reports`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-2)" stopOpacity={0.28} />
              <stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id={`${gradientId}-actions`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.24} />
              <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={axisTick}
            interval={0}
            dy={4}
          />
          <YAxis
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            tick={axisTick}
            width={34}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            labelStyle={tooltipLabelStyle}
            itemStyle={tooltipItemStyle}
            cursor={{ stroke: "var(--border)", strokeDasharray: "3 3" }}
          />
          <Area
            type="monotone"
            dataKey="reports"
            name="Reports filed"
            stroke="var(--chart-2)"
            strokeWidth={1.8}
            fill={`url(#${gradientId}-reports)`}
            activeDot={{ r: 3 }}
          />
          <Area
            type="monotone"
            dataKey="actions"
            name="Admin actions"
            stroke="var(--chart-1)"
            strokeWidth={1.8}
            fill={`url(#${gradientId}-actions)`}
            activeDot={{ r: 3 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CategoryBars({ data }: { data: CategoryPoint[] }) {
  return (
    <div
      className="w-full"
      style={{ height: Math.max(190, data.length * 34 + 24) }}
      role="img"
      aria-label="Reports grouped by category"
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 10, left: 0, bottom: 0 }}>
          <XAxis type="number" hide allowDecimals={false} />
          <YAxis
            type="category"
            dataKey="name"
            width={118}
            tickLine={false}
            axisLine={false}
            tick={{ ...axisTick, fontSize: 11.5 }}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            labelStyle={tooltipLabelStyle}
            itemStyle={tooltipItemStyle}
            cursor={{ fill: "var(--muted)", opacity: 0.5 }}
          />
          <Bar dataKey="value" name="Reports" radius={[0, 4, 4, 0]} barSize={15}>
            {data.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StatusDonut({ data, total }: { data: StatusSlice[]; total: number }) {
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="relative h-[170px] w-[170px] shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius={54}
              outerRadius={74}
              paddingAngle={2}
              stroke="var(--card)"
              strokeWidth={2}
            >
              {data.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={tooltipStyle}
              labelStyle={tooltipLabelStyle}
              itemStyle={tooltipItemStyle}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[26px] font-semibold leading-none tabular-nums">{total}</span>
          <span className="mt-1 text-[12px] uppercase tracking-wide text-muted-foreground">jobs</span>
        </div>
      </div>
      <ul className="min-w-[140px] flex-1 space-y-2">
        {data.map((entry) => (
          <li key={entry.name} className="flex items-center gap-2 text-[14px]">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: entry.color }} />
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{entry.name}</span>
            <span className="font-mono text-[13.5px] tabular-nums text-foreground">{entry.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
