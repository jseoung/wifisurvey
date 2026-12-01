/**
 * report.ts - the survey report: what it says, as plain data.
 *
 * buildReport() turns a survey, the details typed on the Report tab and
 * the company profile into a ReportModel: a cover and sections of simple
 * blocks (text, lists, formatted text, tables, facts, images). The preview and PDF
 * (report-html.ts) and the Word file (report-docx.ts) both render that one
 * model, so they always say the same thing. The images are drawn in the
 * browser (report-images.ts) and passed in. No DOM and no Zod here.
 */
import {
  findIssues,
  identifyAp,
  inMeasuredOrder,
  apPalette,
  rssiOf,
  ROAM_FLAG_TITLES,
  ROAM_KIND_TITLES,
  summarizeAps,
  WEAK_SIGNAL_DBM,
  type Findings,
} from "./ap-association";
import { accessPointName } from "./access-points";
import { formatMacAddress } from "./utils";
import type { AccessPoint, ApMapping, SurveyPoint } from "./types";

import { type ReportInfo, type ReportProfile } from "./report-info";
import { parseRichText, richTextIsEmpty, type RichBlock } from "./rich-text";
import {
  apCoverage,
  coverageAps,
  describeFilter,
  filterOptions,
  performanceBy,
  reportScope,
  type PerformanceRow,
  type Spread,
} from "./report-filter";

export * from "./report-info";

/* ---------- the model ---------- */

export interface ReportImage {
  title: string;
  caption: string;
  /** a PNG data URL */
  src: string;
  width: number;
  height: number;
}

export type ReportBlock =
  | { kind: "text"; text: string; muted?: boolean }
  | { kind: "list"; items: string[] }
  /** what the surveyor typed, with its formatting (rich-text.ts) */
  | { kind: "rich"; blocks: RichBlock[] }
  | { kind: "facts"; rows: [string, string][] }
  | {
      kind: "table";
      head: string[];
      rows: string[][];
      /** "right" for number columns */
      align?: ("left" | "right")[];
    }
  | { kind: "image"; image: ReportImage };

export interface ReportSection {
  id: string;
  heading: string;
  /** start on a new page when printed */
  newPage?: boolean;
  blocks: ReportBlock[];
}

export interface ReportModel {
  title: string;
  /** the site, else the floor plan name */
  subtitle: string;
  companyName: string;
  logo: string | null;
  /** client, site, date, surveyor, … on the cover */
  cover: [string, string][];
  sections: ReportSection[];
  /** a short line for the page footer */
  footer: string;
}

/* ---------- numbers ---------- */

export interface SignalStats {
  points: number;
  avg: number | null;
  min: number | null;
  max: number | null;
  /** at or above -67 dBm (green on the signal map) */
  good: number;
  /** below WEAK_SIGNAL_DBM (red) */
  weak: number;
}

/** The good (green) side of the signal scale, in dBm. */
export const GOOD_SIGNAL_DBM = -67;

export function signalStats(points: readonly SurveyPoint[]): SignalStats {
  const values = points
    .map((p) => rssiOf(p.wifiData))
    .filter((v): v is number => v !== null);
  if (!values.length) {
    return {
      points: points.length,
      avg: null,
      min: null,
      max: null,
      good: 0,
      weak: 0,
    };
  }
  return {
    points: points.length,
    avg: Math.round(values.reduce((a, b) => a + b, 0) / values.length),
    min: Math.min(...values),
    max: Math.max(...values),
    good: values.filter((v) => v >= GOOD_SIGNAL_DBM).length,
    weak: values.filter((v) => v < WEAK_SIGNAL_DBM).length,
  };
}

const pct = (n: number, of: number) =>
  of ? `${Math.round((n / of) * 100)}%` : "–";
const dbm = (v: number | null) => (v === null ? "–" : `${v} dBm`);
const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** The survey date as YYYY-MM-DD: the one typed, else the last measurement's day. */
export function reportDate(
  info: Pick<ReportInfo, "surveyDate">,
  points: readonly SurveyPoint[],
): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(info.surveyDate)) return info.surveyDate;
  const last = Math.max(0, ...points.map((p) => p.timestamp || 0));
  if (!last) return "";
  const d = new Date(last);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** "24 November 2026" for a YYYY-MM-DD date, in the local language. */
export function formatReportDate(ymd: string): string {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return ymd;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

/* ---------- findings and recommendations ---------- */

/** What deserves a look, as sentences (also on the access point map). */
export function findingsText(findings: Findings): string[] {
  const items: string[] = [];
  if (findings.lateRoams.length) {
    items.push(
      `${plural(findings.lateRoams.length, "roam", "roams")} only after the signal was weak (${findings.lateRoams.map((e) => `#${e.n}`).join(", ")}): the device may be holding on too long.`,
    );
  }
  if (findings.pingPongs.length) {
    items.push(
      `${plural(findings.pingPongs.length, "roam went", "roams went")} straight back to the access point just left (${findings.pingPongs.map((e) => `#${e.n}`).join(", ")}): the coverage overlaps a lot there.`,
    );
  }
  if (findings.distantAp.length) {
    items.push(
      `${plural(findings.distantAp.length, "measurement was", "measurements were")} connected to a distant access point with a weak signal while another marker is much closer.`,
    );
  }
  if (findings.weakPoints) {
    items.push(
      `${plural(findings.weakPoints, "measurement has", "measurements have")} a weak signal (below ${WEAK_SIGNAL_DBM} dBm).`,
    );
  }
  return items;
}

/**
 * Suggested recommendations from the findings, as a starting point the
 * surveyor edits. Empty when nothing stands out.
 */
export function suggestRecommendations(
  findings: Findings,
  stats: SignalStats,
): string {
  const lines: string[] = [];
  if (stats.weak) {
    lines.push(
      `- Improve coverage where the signal is below ${WEAK_SIGNAL_DBM} dBm (red on the signal map): add an access point or mesh node there, or move one closer.`,
    );
  }
  if (findings.lateRoams.length || findings.distantAp.length) {
    lines.push(
      "- Help devices roam sooner: enable fast roaming (802.11k/v/r) if the equipment supports it, and consider a minimum signal (RSSI) threshold so weak clients move to a nearer access point.",
    );
  }
  if (findings.pingPongs.length) {
    lines.push(
      "- Reduce overlap where devices bounce between access points: lower the transmit power of the access points involved or move them further apart.",
    );
  }
  if (findings.unknownBssid) {
    lines.push(
      "- Some measurements have no BSSID, so the access point serving them is unknown. On macOS, allow Location access for the app before the next survey.",
    );
  }
  return lines.join("\n");
}

/* ---------- building the report ---------- */

export interface ReportInput {
  info: ReportInfo;
  profile: ReportProfile;
  floorplanName: string;
  /**
   * the measurements in use (switched-off ones are left out), before the
   * report's filter (info.filter), which buildReport applies
   */
  points: readonly SurveyPoint[];
  accessPoints: readonly AccessPoint[];
  apMapping: readonly ApMapping[];
  /** the maps, by what they show, drawn from the filtered measurements */
  images: Partial<
    Record<"signal" | "locations" | "association" | "roaming", ReportImage>
  >;
  /** the coverage map of each access point, by its key (report-filter.ts) */
  coverageImages?: Record<string, ReportImage>;
}

const band = (b: number) => (b ? `${b} GHz` : "–");
const mbps = (bps: number | undefined | null) =>
  typeof bps === "number" && Number.isFinite(bps)
    ? (bps / 1_000_000).toFixed(1)
    : "–";

/**
 * Typed text (summary, recommendations, notes) as report blocks: nothing
 * when it is empty, else its paragraphs and lists with their formatting.
 * Plain text from before 0.11.1 reads the same: lines starting with "- "
 * are bullets.
 */
export function typedText(text: string): ReportBlock[] {
  const blocks = parseRichText(text);
  return richTextIsEmpty(blocks) ? [] : [{ kind: "rich", blocks }];
}

const spreadText = (s: Spread | null, digits = 0) =>
  s
    ? s.n > 1
      ? `${s.avg.toFixed(digits)} (${s.min.toFixed(digits)}–${s.max.toFixed(digits)})`
      : s.avg.toFixed(digits)
    : "not recorded";

function performanceTable(rows: PerformanceRow[], first: string): ReportBlock {
  const withDetail = rows.some((r) => r.detail);
  return {
    kind: "table",
    head: [
      first,
      ...(withDetail ? ["Details"] : []),
      "Measurements",
      "Channel width",
      "Link rate, send (Mbps)",
      "Link rate, receive (Mbps)",
      "Download (Mbps)",
      "Upload (Mbps)",
    ],
    rows: rows.map((r) => [
      r.label,
      ...(withDetail ? [r.detail || "–"] : []),
      String(r.count),
      r.widths.length
        ? r.widths.map((w) => `${w} MHz`).join(", ")
        : "not reported",
      spreadText(r.txRate),
      spreadText(r.rxRate),
      spreadText(r.download, 1),
      spreadText(r.upload, 1),
    ]),
    align: [
      "left",
      ...(withDetail ? (["left"] as const) : []),
      "right",
      "left",
      "right",
      "right",
      "right",
      "right",
    ],
  };
}

export function buildReport(input: ReportInput): ReportModel {
  const { info, profile, accessPoints, apMapping, images } = input;
  const layers = info.layers;
  const options = filterOptions(input.points, accessPoints, apMapping);
  const scope = reportScope(input.points, info.filter, accessPoints, apMapping);
  const points = scope.points;
  const scopeLines = describeFilter(info.filter, options);
  const palette = apPalette(points, accessPoints, apMapping);
  const events = scope.events;
  const aps = summarizeAps(points, accessPoints, apMapping, events, palette);
  const findings = findIssues(points, accessPoints, apMapping, events);
  const stats = signalStats(points);
  const date = reportDate(info, points);
  const markers = new Map(accessPoints.map((ap) => [ap.id, ap]));
  const site = info.site.trim();

  const cover: [string, string][] = [];
  const add = (label: string, value: string) => {
    if (value.trim()) cover.push([label, value.trim()]);
  };
  add("Client", info.client);
  add("Site", site);
  add("Address", info.address);
  add("Survey date", date ? formatReportDate(date) : "");
  add("Surveyor", info.surveyor);
  add("Prepared by", profile.companyName);
  add("Floor plan", input.floorplanName);
  if (scope.filtered) {
    add(
      "Report covers",
      `${points.length} of ${scope.total} measurements (${scopeLines.join("; ")})`,
    );
  }

  const sections: ReportSection[] = [];

  /* summary */
  const roams = events.filter((e) => e.kind === "roam").length;
  const facts: [string, string][] = [
    [
      "Measurements",
      scope.filtered
        ? `${stats.points} of ${scope.total} (filtered)`
        : String(stats.points),
    ],
    ["Average signal", dbm(stats.avg)],
    [
      "Weakest / strongest",
      stats.min === null ? "–" : `${stats.min} / ${stats.max} dBm`,
    ],
    [
      `Good signal (${GOOD_SIGNAL_DBM} dBm or better)`,
      `${stats.good} (${pct(stats.good, stats.points)})`,
    ],
    [
      `Weak signal (below ${WEAK_SIGNAL_DBM} dBm)`,
      `${stats.weak} (${pct(stats.weak, stats.points)})`,
    ],
    [
      "Access points serving the device",
      String(aps.aps.filter((a) => a.count > 0).length),
    ],
    ["Roams between access points", String(roams)],
    [
      "Band or radio changes",
      String(events.filter((e) => e.kind !== "roam").length),
    ],
  ];
  if (aps.unknown) {
    facts.push(["Measurements without a BSSID", String(aps.unknown)]);
  }
  // the app can't lock to an access point while measuring yet
  facts.push(["Survey mode", "Normal roaming (no access point lock recorded)"]);
  const found = findingsText(findings);
  const scopeBlocks: ReportBlock[] = scope.filtered
    ? [
        { kind: "text", text: "Report scope" },
        {
          kind: "list",
          items: [
            `This report covers ${points.length} of the survey's ${scope.total} measurements: those matching every line below. The figures, maps, tables and findings are from these measurements only.`,
            ...scopeLines,
          ],
        },
      ]
    : [];
  if (scope.filtered && !points.length) {
    sections.push({
      id: "summary",
      heading: "Summary",
      blocks: [
        ...typedText(info.summary),
        ...scopeBlocks,
        {
          kind: "text",
          text: "No measurement matches the report filters, so there are no figures, maps or findings.",
          muted: true,
        },
      ],
    });
    return finish(info, profile, input.floorplanName, site, cover, sections);
  }
  sections.push({
    id: "summary",
    heading: "Summary",
    blocks: [
      ...typedText(info.summary),
      ...scopeBlocks,
      { kind: "facts", rows: facts },
      { kind: "text", text: "Findings" },
      found.length
        ? { kind: "list", items: found }
        : {
            kind: "text",
            text: "Nothing stood out: no late or ping-pong roams and no weak spots.",
            muted: true,
          },
    ],
  });

  /* coverage */
  if (layers.signal && images.signal) {
    sections.push({
      id: "coverage",
      heading: "Signal coverage",
      newPage: true,
      blocks: [
        { kind: "image", image: images.signal },
        {
          kind: "text",
          text: `Green is ${GOOD_SIGNAL_DBM} dBm or better, yellow down to ${WEAK_SIGNAL_DBM} dBm, red below. Each colour is spread from the measurements around it; the white discs are the access points.`,
          muted: true,
        },
      ],
    });
  }

  /* access points */
  const apRows = aps.aps.map((a) => {
    const marker = a.markerId ? markers.get(a.markerId) : undefined;
    const bssids = [
      ...new Set([
        ...(marker?.bssids ?? []).map((b) =>
          b.endsWith("*") ? b : formatMacAddress(b),
        ),
        ...a.bssids.map((b) => formatMacAddress(b)),
      ]),
    ];
    const ssids = [...new Set([marker?.ssid ?? "", ...a.ssids])].filter(
      Boolean,
    );
    const bands = [...new Set([...(marker?.bands ?? []), ...a.bands])].sort(
      (x, y) => x - y,
    );
    const channels = [
      ...new Set([...(marker?.channels ?? []), ...a.channels]),
    ].sort((x, y) => x - y);
    return [
      a.name,
      marker?.model ?? "",
      ssids.join(", ") || "–",
      bssids.join("\n") || "–",
      bands.map(band).join(", ") || "–",
      channels.join(", ") || "–",
      `${a.count} (${a.percent}%)`,
      dbm(a.avgRssi),
      a.minRssi === null ? "–" : `${a.minRssi} / ${a.maxRssi}`,
      String(a.roamingEvents),
    ];
  });
  const apBlocks: ReportBlock[] = [];
  if (layers.locations && images.locations)
    apBlocks.push({ kind: "image", image: images.locations });
  if (apRows.length) {
    // the model only when some access point has one
    const withModel = apRows.some((r) => r[1]);
    const drop = (row: string[]) =>
      withModel ? row : row.filter((_, i) => i !== 1);
    apBlocks.push({
      kind: "table",
      head: drop([
        "Access point",
        "Model",
        "Network (SSID)",
        "BSSIDs",
        "Bands",
        "Channels",
        "Measurements",
        "Average",
        "Weakest / strongest (dBm)",
        "Roaming events",
      ]),
      rows: apRows.map(drop),
      align: drop([
        "left",
        "left",
        "left",
        "left",
        "left",
        "left",
        "right",
        "right",
        "right",
        "right",
      ]) as ("left" | "right")[],
    });
    const notes = accessPoints
      .filter((ap) => ap.note)
      .map((ap) => `${accessPointName(ap)}: ${ap.note}`);
    if (notes.length) apBlocks.push({ kind: "list", items: notes });
  } else {
    apBlocks.push({
      kind: "text",
      text: "No access points were marked, and no measurement reported a BSSID.",
      muted: true,
    });
  }
  sections.push({
    id: "access-points",
    heading: "Access points",
    newPage: true,
    blocks: apBlocks,
  });

  /* association and roaming */
  const roamBlocks: ReportBlock[] = [];
  if (layers.association && images.association) {
    roamBlocks.push({ kind: "image", image: images.association });
    roamBlocks.push({
      kind: "text",
      text: "Each area is shaded in the colour of the access point the device was connected to there (its BSSID, not the strongest one nearby). Lines separate areas served by different access points; dashed lines are estimates between measurements.",
      muted: true,
    });
  }
  if (layers.roaming && images.roaming && events.length) {
    roamBlocks.push({ kind: "image", image: images.roaming });
  }
  if (layers.roaming && events.length) {
    const pointName = new Map(points.map((p) => [p.id, p.label || p.id]));
    roamBlocks.push({
      kind: "table",
      head: [
        "#",
        "What happened",
        "From → to",
        "Where",
        "Signal before → after",
        "Band, channel",
        "Notes",
      ],
      rows: events.map((e) => [
        String(e.n),
        ROAM_KIND_TITLES[e.kind],
        `${e.from.name} → ${e.to.name}`,
        `${pointName.get(e.fromPointId) ?? e.fromPointId} → ${pointName.get(e.toPointId) ?? e.toPointId}`,
        `${dbm(e.rssiBefore)} → ${dbm(e.rssiAfter)}`,
        `${band(e.bandBefore)} ch ${e.channelBefore || "?"} → ${band(e.bandAfter)} ch ${e.channelAfter || "?"}`,
        e.flags.map((f) => ROAM_FLAG_TITLES[f]).join("; "),
      ]),
    });
  } else if (layers.roaming && aps.identified) {
    roamBlocks.push({
      kind: "text",
      text: "The device stayed on one access point and band for the whole survey.",
      muted: true,
    });
  }
  if (roamBlocks.length) {
    sections.push({
      id: "roaming",
      heading: "Access point association and roaming",
      newPage: true,
      blocks: roamBlocks,
    });
  }

  /* coverage of each access point, from the nearby scans */
  if (layers.apCoverage) {
    const coverBlocks: ReportBlock[] = [
      {
        kind: "text",
        text: options.hasScans
          ? "Each map shows one access point's signal wherever it was heard: the connected reading where the device was on it, else the scan of access points nearby taken with the measurement (its strongest radio that matches the report filters). Measurements that didn't hear it, or have no scan, are left off its map: its signal there is not known."
          : "No measurement in this survey has a scan of the access points nearby (Settings → Access points nearby), so each map only shows where the device was connected to that access point.",
        muted: true,
      },
    ];
    for (const ap of coverageAps(
      points,
      info.filter,
      options,
      accessPoints,
      apMapping,
    )) {
      const c = apCoverage(
        input.points,
        ap.key,
        ap.name,
        info.filter,
        accessPoints,
        apMapping,
      );
      const image = input.coverageImages?.[ap.key];
      coverBlocks.push({ kind: "text", text: ap.name });
      if (image && c.heard) coverBlocks.push({ kind: "image", image });
      coverBlocks.push({
        kind: "facts",
        rows: [
          ["Heard at", `${c.heard} of ${input.points.length} measurements`],
          ["Not heard (scan without it)", String(c.notHeard)],
          ["Not known (no scan)", String(c.unknown)],
          ...(c.estimated
            ? ([
                [
                  "Signal values",
                  "some estimated from a percentage (Linux scan)",
                ],
              ] as [string, string][])
            : []),
        ],
      });
    }
    sections.push({
      id: "ap-coverage",
      heading: "Coverage by access point",
      newPage: true,
      blocks: coverBlocks,
    });
  }

  /* link rates and throughput */
  if (layers.performance) {
    const anySpeed = points.some(
      (p) => p.iperfData?.tcpDownload || p.iperfData?.tcpUpload,
    );
    sections.push({
      id: "performance",
      heading: "Link rates and throughput",
      newPage: true,
      blocks: [
        {
          kind: "text",
          text: 'The link rate is the rate the computer and access point negotiated, as the operating system reported it at the measurement: the most the connection could carry, not what got through. Download and upload are the throughput actually measured with iperf3. Each cell is the average with the lowest and highest in brackets. "Not recorded" means no measurement in that group has the value (Windows doesn\'t report the channel width; the receive rate is recorded from version 0.12 on Windows and Linux).',
          muted: true,
        },
        ...(anySpeed
          ? []
          : ([
              {
                kind: "text",
                text: "Throughput wasn't measured: these measurements are signal only.",
                muted: true,
              },
            ] as ReportBlock[])),
        { kind: "text", text: "By access point" },
        performanceTable(
          performanceBy(points, "ap", accessPoints, apMapping),
          "Access point",
        ),
        { kind: "text", text: "By BSSID" },
        performanceTable(
          performanceBy(points, "bssid", accessPoints, apMapping),
          "BSSID",
        ),
        { kind: "text", text: "By band" },
        performanceTable(
          performanceBy(points, "band", accessPoints, apMapping),
          "Band",
        ),
      ],
    });
  }

  /* measurements: the table can be left out; the figures above stay */
  const ordered = inMeasuredOrder(points);
  const speed = ordered.some(
    (p) => p.iperfData?.tcpDownload || p.iperfData?.tcpUpload,
  );
  // only when some measurement recorded them
  const width = ordered.some((p) => p.wifiData.channelWidth > 0);
  const linkRate = ordered.some(
    (p) => p.wifiData.txRate > 0 || (p.wifiData.rxRate ?? 0) > 0,
  );
  const rate = (n: number | undefined) =>
    n && n > 0 ? String(Math.round(n)) : "–";
  if (info.includeMeasurements !== false)
    sections.push({
      id: "measurements",
      heading: "Measurements",
      newPage: true,
      blocks: [
        {
          kind: "table",
          head: [
            "Point",
            "Signal",
            "Signal (dBm)",
            "Access point",
            "Network",
            "Band",
            "Channel",
            ...(width ? ["Width"] : []),
            ...(linkRate ? ["Link rate send / receive (Mbps)"] : []),
            ...(speed ? ["Download (Mbps)", "Upload (Mbps)"] : []),
          ],
          rows: ordered.map((p) => {
            const w = p.wifiData;
            const ap = identifyAp(w.bssid, accessPoints, apMapping);
            return [
              p.label || p.id,
              w.signalStrength ? `${w.signalStrength}%` : "–",
              dbm(rssiOf(w)),
              ap ? ap.name : "not reported",
              w.ssid || "–",
              band(w.band),
              w.channel ? String(w.channel) : "–",
              ...(width
                ? [w.channelWidth ? `${w.channelWidth} MHz` : "–"]
                : []),
              ...(linkRate ? [`${rate(w.txRate)} / ${rate(w.rxRate)}`] : []),
              ...(speed
                ? [
                    mbps(p.iperfData?.tcpDownload?.bitsPerSecond),
                    mbps(p.iperfData?.tcpUpload?.bitsPerSecond),
                  ]
                : []),
            ];
          }),
          align: [
            "left",
            "right",
            "right",
            "left",
            "left",
            "left",
            "right",
            ...(width ? (["right"] as const) : []),
            ...(linkRate ? (["right"] as const) : []),
            ...(speed ? (["right", "right"] as const) : []),
          ],
        },
      ],
    });

  /* recommendations and notes */
  return finish(info, profile, input.floorplanName, site, cover, sections);
}

/** The typed sections at the end, the title and the footer */
function finish(
  info: ReportInfo,
  profile: ReportProfile,
  floorplanName: string,
  site: string,
  cover: [string, string][],
  sections: ReportSection[],
): ReportModel {
  const recs = typedText(info.recommendations);
  if (recs.length) {
    sections.push({
      id: "recommendations",
      heading: "Recommendations",
      newPage: true,
      blocks: recs,
    });
  }
  const notes = typedText(info.notes);
  if (notes.length) {
    sections.push({
      id: "notes",
      heading: "Additional notes",
      newPage: !recs.length,
      blocks: notes,
    });
  }

  const footerParts = [
    profile.companyName.trim(),
    info.client.trim(),
    site || floorplanName,
  ].filter(Boolean);

  return {
    title: "Wi-Fi survey report",
    subtitle: site || floorplanName,
    companyName: profile.companyName.trim(),
    logo: profile.logo,
    cover,
    sections,
    footer: footerParts.join(" · "),
  };
}
