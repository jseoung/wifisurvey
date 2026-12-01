/**
 * report-filter.ts - which measurements a report covers (ReportFilter in
 * report-info.ts), and the figures that only the report needs: coverage of
 * one access point from the nearby scans, and link rates and throughput by
 * access point, BSSID and band.
 *
 * Everything here works on copies: the survey's points are never changed.
 * A value a measurement did not record is left out of every figure and
 * shown as not recorded; nothing is estimated to fill a gap.
 */
import {
  connectedBssid,
  detectRoaming,
  identifyAp,
  rssiOf,
  type RoamEvent,
} from "./ap-association";
import { accessPointName } from "./access-points";
import type { ReportFilter } from "./report-info";
import type { AccessPoint, ApMapping, SurveyPoint } from "./types";
import { formatMacAddress, rssiToPercentage } from "./utils";

/* ---------- which measurements ---------- */

export function filterIsActive(f: ReportFilter): boolean {
  return (
    f.ssids.length > 0 ||
    f.aps.length > 0 ||
    f.bssids.length > 0 ||
    f.bands.length > 0 ||
    f.channels.length > 0 ||
    f.widths.length > 0 ||
    f.rssiMin !== null ||
    f.rssiMax !== null ||
    f.mode !== "all"
  );
}

/** A BSS (connected or heard) against the radio-level parts of a filter */
interface Bss {
  ssid: string;
  bssid: string;
  band: number;
  channel: number;
  channelWidth: number;
}

function bssMatches(b: Bss, f: ReportFilter): boolean {
  if (f.ssids.length && !f.ssids.includes(b.ssid)) return false;
  if (f.bssids.length && !f.bssids.includes(b.bssid)) return false;
  if (f.bands.length && !f.bands.includes(b.band)) return false;
  if (f.channels.length && !f.channels.includes(b.channel)) return false;
  if (f.widths.length && !f.widths.includes(b.channelWidth || 0)) return false;
  return true;
}

/** Does this measurement (its connection) pass the filter? */
export function pointMatches(
  p: SurveyPoint,
  f: ReportFilter,
  accessPoints: readonly AccessPoint[],
  apMapping: readonly ApMapping[],
): boolean {
  // no measurement records an access point lock yet: all are normal roaming
  if (f.mode === "locked") return false;
  const w = p.wifiData;
  const bssid = connectedBssid(w) ?? "";
  if (
    !bssMatches(
      {
        ssid: w.ssid,
        bssid,
        band: w.band,
        channel: w.channel,
        channelWidth: w.channelWidth,
      },
      f,
    )
  ) {
    return false;
  }
  if (f.aps.length) {
    const id = identifyAp(w.bssid, accessPoints, apMapping);
    if (!id || !f.aps.includes(id.key)) return false;
  }
  if (f.rssiMin !== null || f.rssiMax !== null) {
    const r = rssiOf(w);
    if (r === null) return false;
    if (f.rssiMin !== null && r < f.rssiMin) return false;
    if (f.rssiMax !== null && r > f.rssiMax) return false;
  }
  return true;
}

export interface ReportScope {
  /** the measurements the report covers */
  points: SurveyPoint[];
  /** the roaming events to or from them, found over every measurement */
  events: RoamEvent[];
  /** how many measurements there were before filtering */
  total: number;
  filtered: boolean;
}

/**
 * The measurements a report covers. Roaming is detected over all of them
 * first, so leaving measurements out never makes up a roam between two
 * that weren't next to each other; the events kept are those that start
 * or end at a measurement in the report.
 */
export function reportScope(
  points: readonly SurveyPoint[],
  f: ReportFilter,
  accessPoints: readonly AccessPoint[],
  apMapping: readonly ApMapping[],
): ReportScope {
  const all = detectRoaming(points, accessPoints, apMapping);
  if (!filterIsActive(f)) {
    return {
      points: [...points],
      events: all,
      total: points.length,
      filtered: false,
    };
  }
  const kept = points.filter((p) =>
    pointMatches(p, f, accessPoints, apMapping),
  );
  const ids = new Set(kept.map((p) => p.id));
  return {
    points: kept,
    events: all.filter((e) => ids.has(e.fromPointId) || ids.has(e.toPointId)),
    total: points.length,
    filtered: true,
  };
}

/* ---------- what can be chosen ---------- */

export interface FilterChoice<T> {
  value: T;
  label: string;
  /** measurements connected to it */
  count: number;
  /** extra detail, e.g. the access point of a BSSID */
  detail?: string;
}

export interface FilterOptions {
  ssids: FilterChoice<string>[];
  aps: FilterChoice<string>[];
  bssids: FilterChoice<string>[];
  bands: FilterChoice<number>[];
  channels: FilterChoice<number>[];
  widths: FilterChoice<number>[];
  /** weakest and strongest signal measured, dBm */
  rssi: { min: number; max: number } | null;
  /** some measurement has a scan of the access points nearby */
  hasScans: boolean;
}

const bandLabel = (b: number) => `${b} GHz`;
const widthLabel = (w: number) => (w ? `${w} MHz` : "Not reported");

/**
 * What the filter can be set to, from the survey: the networks, access
 * points, BSSIDs, bands, channels and widths measurements were connected
 * to, with how many. Marked access points are offered even when nothing
 * connected to them, and BSSIDs of the surveyed networks only heard in
 * the nearby scans too (for their coverage maps).
 */
export function filterOptions(
  points: readonly SurveyPoint[],
  accessPoints: readonly AccessPoint[],
  apMapping: readonly ApMapping[],
): FilterOptions {
  const count = <T>(
    m: Map<T, FilterChoice<T>>,
    value: T,
    make: () => FilterChoice<T>,
    n = 1,
  ) => {
    const c = m.get(value) ?? make();
    c.count += n;
    m.set(value, c);
  };
  const ssids = new Map<string, FilterChoice<string>>();
  const aps = new Map<string, FilterChoice<string>>();
  const bssids = new Map<string, FilterChoice<string>>();
  const bands = new Map<number, FilterChoice<number>>();
  const channels = new Map<number, FilterChoice<number>>();
  const widths = new Map<number, FilterChoice<number>>();
  let min = Infinity;
  let max = -Infinity;
  let hasScans = false;

  const apOf = (bssid: string) => identifyAp(bssid, accessPoints, apMapping);
  for (const ap of accessPoints) {
    count(
      aps,
      `ap:${ap.id}`,
      () => ({ value: `ap:${ap.id}`, label: accessPointName(ap), count: 0 }),
      0,
    );
  }
  for (const p of points) {
    const w = p.wifiData;
    if (w.ssid)
      count(ssids, w.ssid, () => ({ value: w.ssid, label: w.ssid, count: 0 }));
    const b = connectedBssid(w);
    if (b) {
      const id = apOf(b)!;
      count(aps, id.key, () => ({ value: id.key, label: id.name, count: 0 }));
      count(bssids, b, () => ({
        value: b,
        label: formatMacAddress(b),
        count: 0,
        detail: [
          id.source !== "bssid" ? id.name : "",
          w.ssid,
          w.band ? bandLabel(w.band) : "",
        ]
          .filter(Boolean)
          .join(" · "),
      }));
    }
    if (w.band)
      count(bands, w.band, () => ({
        value: w.band,
        label: bandLabel(w.band),
        count: 0,
      }));
    if (w.channel)
      count(channels, w.channel, () => ({
        value: w.channel,
        label: String(w.channel),
        count: 0,
      }));
    const width = w.channelWidth || 0;
    count(widths, width, () => ({
      value: width,
      label: widthLabel(width),
      count: 0,
    }));
    const r = rssiOf(w);
    if (r !== null) {
      min = Math.min(min, r);
      max = Math.max(max, r);
    }
    if (p.nearby && !p.nearby.error) hasScans = true;
  }
  // BSSIDs of the surveyed networks that were only heard nearby
  const surveyed = new Set(ssids.keys());
  for (const p of points) {
    for (const ap of p.nearby?.error ? [] : (p.nearby?.aps ?? [])) {
      if (!surveyed.has(ap.ssid) || bssids.has(ap.bssid)) continue;
      const id = apOf(ap.bssid)!;
      bssids.set(ap.bssid, {
        value: ap.bssid,
        label: formatMacAddress(ap.bssid),
        count: 0,
        detail: [
          id.source !== "bssid" ? id.name : "",
          ap.ssid,
          ap.band ? bandLabel(ap.band) : "",
          "heard nearby only",
        ]
          .filter(Boolean)
          .join(" · "),
      });
      if (id.source !== "bssid" && !aps.has(id.key)) {
        aps.set(id.key, { value: id.key, label: id.name, count: 0 });
      }
    }
  }
  const byLabel = <T>(m: Map<T, FilterChoice<T>>) =>
    [...m.values()].sort((a, b) =>
      a.label.localeCompare(b.label, undefined, { numeric: true }),
    );
  const byValue = (m: Map<number, FilterChoice<number>>) =>
    [...m.values()].sort((a, b) => (a.value || 1e9) - (b.value || 1e9));
  return {
    ssids: byLabel(ssids),
    aps: byLabel(aps),
    bssids: [...bssids.values()].sort(
      (a, b) => b.count - a.count || a.label.localeCompare(b.label),
    ),
    bands: byValue(bands),
    channels: byValue(channels),
    widths: byValue(widths),
    rssi: min <= max ? { min, max } : null,
    hasScans,
  };
}

/**
 * The filter in words, one line per part that is set, for the report:
 * "Band: 5 GHz", "Access point: Office, Hall".
 */
export function describeFilter(
  f: ReportFilter,
  options: FilterOptions,
): string[] {
  const names = <T>(
    values: T[],
    choices: FilterChoice<T>[],
    fallback: (v: T) => string,
  ) =>
    values
      .map((v) => choices.find((c) => c.value === v)?.label ?? fallback(v))
      .join(", ");
  const lines: string[] = [];
  if (f.ssids.length) lines.push(`Network: ${f.ssids.join(", ")}`);
  if (f.aps.length)
    lines.push(
      `Access point: ${names(f.aps, options.aps, (k) => k.replace(/^\w+:/, ""))}`,
    );
  if (f.bssids.length)
    lines.push(`BSSID: ${f.bssids.map(formatMacAddress).join(", ")}`);
  if (f.bands.length)
    lines.push(
      `Band: ${[...f.bands]
        .sort((a, b) => a - b)
        .map(bandLabel)
        .join(", ")}`,
    );
  if (f.channels.length)
    lines.push(`Channel: ${[...f.channels].sort((a, b) => a - b).join(", ")}`);
  if (f.widths.length)
    lines.push(
      `Channel width: ${[...f.widths]
        .sort((a, b) => a - b)
        .map(widthLabel)
        .join(", ")}`,
    );
  if (f.rssiMin !== null || f.rssiMax !== null) {
    lines.push(
      f.rssiMin !== null && f.rssiMax !== null
        ? `Signal: ${f.rssiMin} to ${f.rssiMax} dBm`
        : f.rssiMin !== null
          ? `Signal: ${f.rssiMin} dBm or stronger`
          : `Signal: ${f.rssiMax} dBm or weaker`,
    );
  }
  if (f.mode === "roaming") lines.push("Survey mode: normal roaming");
  if (f.mode === "locked") lines.push("Survey mode: locked access point");
  return lines;
}

/** A short name for a file: "5GHz-Office", or "" with no filter */
export function filterFileSuffix(
  f: ReportFilter,
  options: FilterOptions,
): string {
  const parts = [
    ...f.bands.map((b) => `${b}GHz`),
    ...f.aps.map((k) => options.aps.find((c) => c.value === k)?.label ?? ""),
    ...f.bssids.map((b) => b.slice(-6)),
    ...f.ssids,
    ...f.channels.map((c) => `ch${c}`),
    ...f.widths.map((w) => (w ? `${w}MHz` : "")),
  ].filter(Boolean);
  return parts.slice(0, 4).join("-");
}

/* ---------- coverage of one access point ---------- */

export interface ApCoverage {
  key: string;
  name: string;
  /**
   * one copy per measurement where the access point was heard, its
   * wifiData set to that access point's strongest reading there
   */
  points: SurveyPoint[];
  heard: number;
  /** measurements whose scan did not hear it (not mapped) */
  notHeard: number;
  /** measurements with no scan and not connected to it (unknown, not mapped) */
  unknown: number;
  /** some value used came from a percentage */
  estimated: boolean;
}

/**
 * Where one access point (all its BSSIDs that pass the filter's network,
 * BSSID, band, channel and width parts) was heard, and how strongly: the
 * connected reading where the device was on it, else the nearby scan. A
 * measurement that didn't hear it, or has no scan, is not mapped: its
 * signal there is not known.
 */
export function apCoverage(
  points: readonly SurveyPoint[],
  key: string,
  name: string,
  f: ReportFilter,
  accessPoints: readonly AccessPoint[],
  apMapping: readonly ApMapping[],
): ApCoverage {
  const out: ApCoverage = {
    key,
    name,
    points: [],
    heard: 0,
    notHeard: 0,
    unknown: 0,
    estimated: false,
  };
  const isThisAp = (bssid: string) =>
    identifyAp(bssid, accessPoints, apMapping)?.key === key;
  for (const p of points) {
    const w = p.wifiData;
    const b = connectedBssid(w);
    const r = rssiOf(w);
    let best: (Bss & { rssi: number; estimated: boolean }) | null = null;
    if (b && r !== null && isThisAp(b)) {
      const conn = {
        ssid: w.ssid,
        bssid: b,
        band: w.band,
        channel: w.channel,
        channelWidth: w.channelWidth,
      };
      if (bssMatches(conn, f))
        best = { ...conn, rssi: r, estimated: !(w.rssi < 0) };
    }
    const scan = p.nearby && !p.nearby.error ? p.nearby : null;
    if (!best && scan) {
      for (const ap of scan.aps) {
        if (!isThisAp(ap.bssid) || !bssMatches(ap, f)) continue;
        if (!best || ap.rssi > best.rssi) {
          best = { ...ap, estimated: scan.rssiSource === "estimated" };
        }
      }
    }
    if (best) {
      out.heard++;
      if (best.estimated) out.estimated = true;
      out.points.push({
        ...p,
        wifiData: {
          ...w,
          ssid: best.ssid,
          bssid: best.bssid,
          rssi: best.rssi,
          signalStrength: rssiToPercentage(best.rssi),
          band: best.band,
          channel: best.channel,
          channelWidth: best.channelWidth,
        },
      });
    } else if (scan) {
      out.notHeard++;
    } else {
      out.unknown++;
    }
  }
  return out;
}

/**
 * The access points to map one by one: those the filter names (directly
 * or through a BSSID), else every one the report's measurements connected
 * to. At most `max`.
 */
export function coverageAps(
  scope: readonly SurveyPoint[],
  f: ReportFilter,
  options: FilterOptions,
  accessPoints: readonly AccessPoint[],
  apMapping: readonly ApMapping[],
  max = 12,
): { key: string; name: string }[] {
  const keys: string[] = [...f.aps];
  for (const b of f.bssids) {
    const id = identifyAp(b, accessPoints, apMapping);
    if (id) keys.push(id.key);
  }
  if (!keys.length) {
    for (const p of scope) {
      const id = identifyAp(p.wifiData.bssid, accessPoints, apMapping);
      if (id) keys.push(id.key);
    }
  }
  const name = (k: string) =>
    options.aps.find((c) => c.value === k)?.label ??
    (k.startsWith("bssid:")
      ? formatMacAddress(k.slice(6))
      : k.replace(/^\w+:/, ""));
  return [...new Set(keys)]
    .slice(0, max)
    .map((key) => ({ key, name: name(key) }));
}

/* ---------- link rate and throughput ---------- */

export interface Spread {
  avg: number;
  min: number;
  max: number;
  /** how many measurements it is from */
  n: number;
}

function spread(values: number[]): Spread | null {
  if (!values.length) return null;
  return {
    avg: values.reduce((a, b) => a + b, 0) / values.length,
    min: Math.min(...values),
    max: Math.max(...values),
    n: values.length,
  };
}

export interface PerformanceRow {
  label: string;
  detail: string;
  count: number;
  /** channel widths reported, MHz; empty when none was */
  widths: number[];
  /** negotiated link rates the OS reported, Mbps */
  txRate: Spread | null;
  rxRate: Spread | null;
  /** measured TCP throughput (iperf3), Mbps */
  download: Spread | null;
  upload: Spread | null;
}

export type PerformanceGrouping = "ap" | "bssid" | "band";

/**
 * Link rates and throughput per access point, BSSID or band. A value is
 * only taken from measurements that recorded it; a group where none did
 * has null (not recorded).
 */
export function performanceBy(
  points: readonly SurveyPoint[],
  by: PerformanceGrouping,
  accessPoints: readonly AccessPoint[],
  apMapping: readonly ApMapping[],
): PerformanceRow[] {
  const groups = new Map<
    string,
    { label: string; detail: string; points: SurveyPoint[] }
  >();
  for (const p of points) {
    const w = p.wifiData;
    let key: string;
    let label: string;
    let detail = "";
    if (by === "band") {
      key = String(w.band || 0);
      label = w.band ? bandLabel(w.band) : "Band not reported";
    } else {
      const b = connectedBssid(w);
      const id = identifyAp(w.bssid, accessPoints, apMapping);
      if (!b || !id) {
        key = "none";
        label = "BSSID not reported";
      } else if (by === "ap") {
        key = id.key;
        label = id.name;
      } else {
        key = b;
        label = formatMacAddress(b);
        detail = [
          id.source !== "bssid" ? id.name : "",
          w.band ? bandLabel(w.band) : "",
          w.channel ? `ch ${w.channel}` : "",
        ]
          .filter(Boolean)
          .join(" · ");
      }
    }
    const g = groups.get(key) ?? { label, detail, points: [] };
    g.points.push(p);
    groups.set(key, g);
  }
  const mbps = (bps: number | null | undefined) =>
    typeof bps === "number" && Number.isFinite(bps) ? bps / 1_000_000 : null;
  const values = (
    ps: SurveyPoint[],
    get: (p: SurveyPoint) => number | null | undefined,
  ) =>
    ps
      .map(get)
      .filter(
        (v): v is number =>
          typeof v === "number" && Number.isFinite(v) && v > 0,
      );
  return [...groups.values()]
    .map((g) => ({
      label: g.label,
      detail: g.detail,
      count: g.points.length,
      widths: [
        ...new Set(
          g.points.map((p) => p.wifiData.channelWidth).filter((w) => w > 0),
        ),
      ].sort((a, b) => a - b),
      txRate: spread(values(g.points, (p) => p.wifiData.txRate)),
      rxRate: spread(values(g.points, (p) => p.wifiData.rxRate)),
      download: spread(
        g.points
          .map((p) => mbps(p.iperfData?.tcpDownload?.bitsPerSecond))
          .filter((v): v is number => v !== null),
      ),
      upload: spread(
        g.points
          .map((p) => mbps(p.iperfData?.tcpUpload?.bitsPerSecond))
          .filter((v): v is number => v !== null),
      ),
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
