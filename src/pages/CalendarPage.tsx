import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Calendar as CalendarIcon, Landmark, Repeat, TrendingUp, Zap } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatCurrency } from "@shared/money";
import { formatDisplayDate, getZonedMonthKey } from "@shared/dates";
import { Badge, Card, EmptyState } from "@/components/ui/primitives";

interface CalendarEvent {
  id: string;
  date: string;
  title: string;
  subtitle: string;
  amountMinor: number;
  kind: "emi" | "salary" | "subscription" | "bill" | "recurring";
  status?: string;
}

export default function CalendarPage({ userId }: { userId: string }) {
  const [month, setMonth] = useState(() => getZonedMonthKey());

  const calQuery = useQuery({
    queryKey: ["calendar", userId, month],
    queryFn: () =>
      apiFetch<{ month: string; events: CalendarEvent[] }>(`/api/calendar?month=${month}`),
  });

  const kindTone = (kind: CalendarEvent["kind"]) => {
    if (kind === "salary") return "income";
    if (kind === "emi") return "expense";
    if (kind === "subscription") return "violet";
    return "blue";
  };

  const kindIcon = (kind: CalendarEvent["kind"]) => {
    if (kind === "emi") return Landmark;
    if (kind === "salary") return TrendingUp;
    if (kind === "bill") return Zap;
    return Repeat;
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-bold">Financial Calendar</h1>
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="min-h-[40px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs font-medium"
        />
      </div>

      {calQuery.isLoading ? (
        <div className="h-40 rounded-2xl bg-white/5 animate-pulse" />
      ) : (calQuery.data?.events.length || 0) === 0 ? (
        <EmptyState
          icon={CalendarIcon}
          title="No scheduled events this month"
          description="EMI due dates, salary credits, bills, and subscription renewals will appear here automatically."
        />
      ) : (
        <div className="space-y-3">
          {calQuery.data?.events.map((ev) => {
            const Icon = kindIcon(ev.kind);
            return (
              <Card key={ev.id} className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#168BFF]/15 text-[#168BFF]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold">{ev.title}</p>
                      <Badge tone={kindTone(ev.kind)}>{ev.kind}</Badge>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {formatDisplayDate(ev.date)} • {ev.subtitle}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-bold tabular-nums shrink-0">
                  {formatCurrency(ev.amountMinor)}
                </span>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
