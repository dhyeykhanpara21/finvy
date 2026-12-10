import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatCurrency } from "@shared/money";

export function IncomeVsExpenseChart({
  data,
  currency = "INR",
}: {
  data: Array<{ label: string; incomeMinor: number; expenseMinor: number }>;
  currency?: string;
}) {
  const chartData = data.map((d) => ({
    label: d.label,
    income: Math.round(d.incomeMinor / 100),
    expense: Math.round(d.expenseMinor / 100),
  }));

  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
          <XAxis dataKey="label" stroke="#A4A9C4" fontSize={11} tickLine={false} axisLine={false} />
          <YAxis
            stroke="#A4A9C4"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#151A32",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 12,
              fontSize: 12,
              color: "#fff",
            }}
            formatter={(val: number, name: string) => [
              formatCurrency(val * 100, { currency }),
              name === "income" ? "Income" : "Expenses",
            ]}
          />
          <Bar dataKey="income" fill="#168BFF" radius={[6, 6, 0, 0]} maxBarSize={18} />
          <Bar dataKey="expense" fill="#782BFF" radius={[6, 6, 0, 0]} maxBarSize={18} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CategoryDonutChart({
  data,
  totalMinor,
  currency = "INR",
}: {
  data: Array<{ name: string; color: string; amountMinor: number; percentage: number }>;
  totalMinor: number;
  currency?: string;
}) {
  if (data.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center text-sm text-[var(--text-secondary)]">
        No category spending in this range.
      </div>
    );
  }

  return (
    <div className="flex flex-col sm:flex-row items-center gap-4">
      <div className="relative h-44 w-44 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="amountMinor"
              nameKey="name"
              innerRadius={52}
              outerRadius={76}
              paddingAngle={3}
              stroke="none"
            >
              {data.map((entry, idx) => (
                <Cell key={`${entry.name}-${idx}`} fill={entry.color} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xs font-bold tabular-nums">
            {formatCurrency(totalMinor, { currency })}
          </span>
          <span className="text-[10px] text-[var(--text-secondary)]">Total</span>
        </div>
      </div>

      <div className="w-full flex-1 space-y-2">
        {data.slice(0, 5).map((item) => (
          <div key={item.name} className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: item.color }}
              />
              <span className="truncate font-medium">{item.name}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0 tabular-nums">
              <span className="text-[var(--text-secondary)]">{item.percentage}%</span>
              <span className="font-semibold">
                {formatCurrency(item.amountMinor, { currency })}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SpendingTrendChart({
  data,
  currency = "INR",
}: {
  data: Array<{ label: string; expenseMinor: number }>;
  currency?: string;
}) {
  const chartData = data.map((d) => ({
    label: d.label,
    expense: Math.round(d.expenseMinor / 100),
  }));

  return (
    <div className="h-44 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
          <XAxis dataKey="label" stroke="#A4A9C4" fontSize={11} tickLine={false} axisLine={false} />
          <YAxis stroke="#A4A9C4" fontSize={11} tickLine={false} axisLine={false} />
          <Tooltip
            contentStyle={{
              backgroundColor: "#151A32",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 12,
              fontSize: 12,
              color: "#fff",
            }}
            formatter={(val: number) => [formatCurrency(val * 100, { currency }), "Spending"]}
          />
          <Line
            type="monotone"
            dataKey="expense"
            stroke="#24D5F5"
            strokeWidth={2.5}
            dot={{ r: 3.5, fill: "#24D5F5" }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
