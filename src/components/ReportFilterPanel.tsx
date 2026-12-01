"use client";
/**
 * The Report tab's "What the report covers": which measurements (by
 * network, access point, BSSID, band, channel, width, signal and survey
 * mode) and which maps and sections. Saved with the survey's report
 * details; the measurements themselves are never changed.
 */
import React, { useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  defaultReportFilter,
  type ReportFilter,
  type ReportInfo,
  type ReportLayers,
} from "@/lib/report-info";
import {
  filterIsActive,
  type FilterChoice,
  type FilterOptions,
} from "@/lib/report-filter";
import { cn } from "@/lib/utils";

type ListKey = "ssids" | "aps" | "bssids" | "bands" | "channels" | "widths";

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value)
    ? list.filter((v) => v !== value)
    : [...list, value];
}

function Chips<T extends string | number>({
  group,
  label,
  choices,
  selected,
  onToggle,
}: {
  group: string;
  label: string;
  choices: FilterChoice<T>[];
  selected: T[];
  onToggle: (value: T) => void;
}) {
  if (!choices.length) return null;
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {choices.map((c) => {
          const on = selected.includes(c.value);
          return (
            <button
              key={String(c.value)}
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(c.value)}
              title={c.detail}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs transition-colors",
                on
                  ? "border-brand bg-brand-soft text-foreground"
                  : "border-border text-muted-foreground hover:text-foreground",
              )}
              data-testid={`report-filter-${group}-${c.value}`}
            >
              {c.label}
              <span className="tabular text-muted-foreground">{c.count}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** A dBm limit typed as text, saved when it is a whole number or empty */
function DbmField({
  id,
  label,
  value,
  placeholder,
  onCommit,
}: {
  id: string;
  label: string;
  value: number | null;
  placeholder: string;
  onCommit: (v: number | null) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    if (text === null) return;
    const t = text.trim();
    const n = Number(t);
    if (t === "") onCommit(null);
    else if (Number.isInteger(n) && n >= -120 && n <= 0) onCommit(n);
    setText(null);
  };
  return (
    <label className="grid gap-1 text-xs text-muted-foreground" htmlFor={id}>
      {label}
      <Input
        id={id}
        inputMode="numeric"
        className="h-8 w-24"
        placeholder={placeholder}
        value={text ?? (value === null ? "" : String(value))}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
        data-testid={id}
      />
    </label>
  );
}

const LAYER_ROWS: {
  key: keyof ReportLayers;
  label: string;
  help: string;
}[] = [
  {
    key: "signal",
    label: "Signal heat map",
    help: "The signal strength over the floor plan.",
  },
  {
    key: "locations",
    label: "Access point locations map",
    help: "Where the access points are, with the measurements coloured by the one they were connected to. The access point table stays.",
  },
  {
    key: "association",
    label: "Access point association map",
    help: "The areas each access point served.",
  },
  {
    key: "roaming",
    label: "Roaming map and table",
    help: "Where the device changed access point, band or radio.",
  },
  {
    key: "apCoverage",
    label: "Coverage map per access point",
    help: "One map per access point the filter names (or every one connected to), from the scans of access points nearby. Up to 12.",
  },
  {
    key: "performance",
    label: "Link rates and throughput",
    help: "Negotiated link rates and measured download and upload speed, by access point, BSSID and band.",
  },
];

export function ReportFilterPanel({
  filter,
  layers,
  includeMeasurements,
  options,
  matching,
  total,
  onChange,
}: {
  filter: ReportFilter;
  layers: ReportLayers;
  includeMeasurements: boolean;
  options: FilterOptions;
  matching: number;
  total: number;
  onChange: (change: Partial<ReportInfo>) => void;
}) {
  const setFilter = (change: Partial<ReportFilter>) =>
    onChange({ filter: { ...filter, ...change } });
  const flip = <K extends ListKey>(key: K, value: ReportFilter[K][number]) =>
    setFilter({ [key]: toggle(filter[key] as unknown[], value) });
  const active = filterIsActive(filter);
  const badRange =
    filter.rssiMin !== null &&
    filter.rssiMax !== null &&
    filter.rssiMin > filter.rssiMax;

  return (
    <section className="space-y-4 border-t pt-5" data-testid="report-filter">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">What the report covers</h2>
          <p
            className="text-xs text-muted-foreground"
            data-testid="report-filter-count"
          >
            {active
              ? `${matching} of ${total} measurements match. Only the report changes; the survey keeps every measurement.`
              : `All ${total} measurements. Pick values below to report on part of them.`}
          </p>
        </div>
        {active && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onChange({ filter: defaultReportFilter() })}
            data-testid="report-filter-clear"
          >
            <X className="h-3.5 w-3.5" />
            Clear
          </Button>
        )}
      </div>

      <Chips
        group="ssid"
        label="Network"
        choices={options.ssids}
        selected={filter.ssids}
        onToggle={(v) => flip("ssids", v)}
      />
      <Chips
        group="ap"
        label="Access point"
        choices={options.aps}
        selected={filter.aps}
        onToggle={(v) => flip("aps", v)}
      />
      <Chips
        group="band"
        label="Band"
        choices={options.bands}
        selected={filter.bands}
        onToggle={(v) => flip("bands", v)}
      />
      <Chips
        group="channel"
        label="Channel"
        choices={options.channels}
        selected={filter.channels}
        onToggle={(v) => flip("channels", v)}
      />
      <Chips
        group="width"
        label="Channel width"
        choices={options.widths}
        selected={filter.widths}
        onToggle={(v) => flip("widths", v)}
      />

      {options.bssids.length > 0 && (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">BSSID</legend>
          <ul className="max-h-48 space-y-0.5 overflow-y-auto rounded-md border p-1.5">
            {options.bssids.map((c) => (
              <li key={c.value}>
                <label className="flex cursor-pointer items-baseline gap-2 rounded px-1 py-0.5 text-xs hover:bg-accent">
                  <input
                    type="checkbox"
                    checked={filter.bssids.includes(c.value)}
                    onChange={() => flip("bssids", c.value)}
                    className="translate-y-0.5 accent-[hsl(var(--brand))]"
                    data-testid={`report-filter-bssid-${c.value}`}
                  />
                  <span className="font-mono">
                    {c.label.toLowerCase().replace(/-/g, ":")}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    {c.detail}
                  </span>
                  <span className="tabular text-muted-foreground">
                    {c.count}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Signal (dBm)</legend>
        <div className="flex items-end gap-2">
          <DbmField
            id="report-filter-rssi-min"
            label="From"
            value={filter.rssiMin}
            placeholder={options.rssi ? String(options.rssi.min) : "-90"}
            onCommit={(v) => setFilter({ rssiMin: v })}
          />
          <DbmField
            id="report-filter-rssi-max"
            label="To"
            value={filter.rssiMax}
            placeholder={options.rssi ? String(options.rssi.max) : "-30"}
            onCommit={(v) => setFilter({ rssiMax: v })}
          />
        </div>
        {badRange && (
          <p className="mt-1 text-xs text-destructive">
            &quot;From&quot; is stronger than &quot;To&quot;: no measurement can
            match.
          </p>
        )}
      </fieldset>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Survey mode</legend>
        <select
          className="h-8 rounded-md border border-input bg-background px-2 text-sm"
          value={filter.mode}
          onChange={(e) =>
            setFilter({ mode: e.target.value as ReportFilter["mode"] })
          }
          data-testid="report-filter-mode"
        >
          <option value="all">All measurements</option>
          <option value="roaming">Normal roaming</option>
          <option value="locked">Locked to an access point</option>
        </select>
        <p className="mt-1 text-xs text-muted-foreground">
          Measurements don&apos;t record an access point lock yet, so every
          measurement is normal roaming.
        </p>
      </fieldset>

      <fieldset className="space-y-2.5 border-t pt-4">
        <legend className="pt-4 text-sm font-medium">Maps and sections</legend>
        {LAYER_ROWS.map((row) => (
          <label key={row.key} className="flex items-start gap-2.5 text-sm">
            <Switch
              checked={layers[row.key]}
              onCheckedChange={(on) =>
                onChange({ layers: { ...layers, [row.key]: on } })
              }
              className="mt-0.5"
              data-testid={`report-layer-${row.key}`}
            />
            <span>
              {row.label}
              <span className="block text-xs text-muted-foreground">
                {row.help}
                {row.key === "apCoverage" && !options.hasScans
                  ? " This survey has no scans yet, so the maps only show where the device was connected."
                  : ""}
              </span>
            </span>
          </label>
        ))}
        <label className="flex items-start gap-2.5 text-sm">
          <Switch
            id="report-include-measurements"
            checked={includeMeasurements}
            onCheckedChange={(on) => onChange({ includeMeasurements: on })}
            data-testid="report-include-measurements"
            className="mt-0.5"
          />
          <span>
            Include detailed measurements
            <span className="block text-xs text-muted-foreground">
              The table of every measurement at the end. The maps, figures and
              findings stay either way.
            </span>
          </span>
        </label>
      </fieldset>
    </section>
  );
}
