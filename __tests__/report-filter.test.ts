/**
 * Report filters, per access point coverage and link rate / throughput
 * figures (src/lib/report-filter.ts), and how buildReport uses them.
 */
import { describe, expect, it } from "vitest";
import {
  apCoverage,
  coverageAps,
  describeFilter,
  filterFileSuffix,
  filterIsActive,
  filterOptions,
  performanceBy,
  reportScope,
} from "../src/lib/report-filter";
import {
  buildReport,
  defaultReportFilter,
  defaultReportInfo,
  defaultReportProfile,
  type ReportFilter,
  type ReportInfo,
} from "../src/lib/report";
import { parseSurveyFile, settingsPatchSchema } from "../src/lib/schema";
import { getDefaultWifiResults } from "../src/lib/utils";
import type { AccessPoint, SurveyPoint } from "../src/lib/types";

const A24 = "aa0000000124"; // AP "Hall", 2.4 GHz radio
const A5 = "aa0000000105"; // AP "Hall", 5 GHz radio
const B5 = "bb0000000105"; // AP "Office", 5 GHz
const N5 = "cc0000000105"; // a neighbour's network

const markers: AccessPoint[] = [
  { id: "hall", x: 10, y: 10, name: "Hall", bssids: [A24, A5] },
  { id: "office", x: 90, y: 10, name: "Office", bssids: [B5] },
];

let t = 0;
function point(
  id: string,
  bssid: string,
  rssi: number,
  extra: {
    band?: number;
    channel?: number;
    width?: number;
    tx?: number;
    rx?: number;
    down?: number | null;
    up?: number | null;
    nearby?: SurveyPoint["nearby"];
  } = {},
): SurveyPoint {
  const speed = (mbps: number | null | undefined) =>
    mbps === undefined || mbps === null
      ? null
      : {
          bitsPerSecond: mbps * 1_000_000,
          jitterMs: null,
          lostPackets: null,
          packetsReceived: null,
          signalStrength: 0,
        };
  return {
    id,
    x: Number(id.replace(/\D/g, "")) * 10,
    y: 50,
    timestamp: ++t * 1000,
    isEnabled: true,
    wifiData: {
      ...getDefaultWifiResults(),
      ssid: "Corp",
      bssid,
      rssi,
      signalStrength: 2 * (rssi + 100),
      band: extra.band ?? 5,
      channel: extra.channel ?? 36,
      channelWidth: extra.width ?? 80,
      txRate: extra.tx ?? 0,
      ...(extra.rx ? { rxRate: extra.rx } : {}),
    },
    iperfData: {
      tcpDownload: speed(extra.down),
      tcpUpload: speed(extra.up),
      udpDownload: null,
      udpUpload: null,
    },
    ...(extra.nearby ? { nearby: extra.nearby } : {}),
  };
}

const scan = (
  aps: [string, number, number?][],
  rssiSource: "measured" | "estimated" = "measured",
) => ({
  at: 1,
  rssiSource,
  aps: aps.map(([bssid, rssi, band]) => ({
    bssid,
    ssid: bssid === N5 ? "Neighbour" : "Corp",
    rssi,
    channel: band === 2.4 ? 6 : 36,
    band: band ?? 5,
    channelWidth: band === 2.4 ? 20 : 80,
    phyMode: "",
    security: "",
  })),
});

const points: SurveyPoint[] = [
  point("P1", A5, -50, {
    tx: 866,
    rx: 780,
    down: 400,
    up: 300,
    nearby: scan([
      [A5, -49],
      [A24, -45, 2.4],
      [B5, -75],
      [N5, -80],
    ]),
  }),
  point("P2", A5, -60, {
    tx: 650,
    rx: 585,
    down: 300,
    up: 200,
    nearby: scan([
      [A5, -61],
      [B5, -70],
    ]),
  }),
  point("P3", B5, -55, {
    tx: 780,
    down: 350,
    up: 250,
    nearby: scan([
      [B5, -54],
      [A5, -72],
    ]),
  }),
  point("P4", A24, -65, {
    band: 2.4,
    channel: 6,
    width: 20,
    tx: 144,
    down: 60,
    up: 40,
  }),
  point("P5", B5, -72, { width: 0, tx: 0, down: 0, up: null }), // no scan; width/rate unknown
];

const f = (change: Partial<ReportFilter>): ReportFilter => ({
  ...defaultReportFilter(),
  ...change,
});
const scope = (filter: ReportFilter) =>
  reportScope(points, filter, markers, []).points.map((p) => p.id);

describe("reportScope", () => {
  it("covers everything without a filter", () => {
    expect(filterIsActive(defaultReportFilter())).toBe(false);
    expect(scope(defaultReportFilter())).toEqual([
      "P1",
      "P2",
      "P3",
      "P4",
      "P5",
    ]);
  });

  it("filters by band, channel, width, BSSID, access point and network", () => {
    expect(scope(f({ bands: [2.4] }))).toEqual(["P4"]);
    expect(scope(f({ channels: [36] }))).toEqual(["P1", "P2", "P3", "P5"]);
    expect(scope(f({ widths: [80] }))).toEqual(["P1", "P2", "P3"]);
    expect(scope(f({ widths: [0] }))).toEqual(["P5"]); // "not reported"
    expect(scope(f({ bssids: [B5] }))).toEqual(["P3", "P5"]);
    expect(scope(f({ aps: ["ap:hall"] }))).toEqual(["P1", "P2", "P4"]);
    expect(scope(f({ ssids: ["Other"] }))).toEqual([]);
  });

  it("combines parts (all must match) and values (any may)", () => {
    expect(scope(f({ aps: ["ap:hall"], bands: [5] }))).toEqual(["P1", "P2"]);
    expect(scope(f({ bands: [2.4, 5], channels: [6] }))).toEqual(["P4"]);
  });

  it("filters by signal range, inclusive", () => {
    expect(scope(f({ rssiMin: -60 }))).toEqual(["P1", "P2", "P3"]);
    expect(scope(f({ rssiMax: -65 }))).toEqual(["P4", "P5"]);
    expect(scope(f({ rssiMin: -60, rssiMax: -55 }))).toEqual(["P2", "P3"]);
  });

  it("knows no locked measurements yet", () => {
    expect(scope(f({ mode: "roaming" }))).toHaveLength(5);
    expect(scope(f({ mode: "locked" }))).toEqual([]);
  });

  it("keeps roams found over all measurements, never makes new ones", () => {
    const all = reportScope(points, defaultReportFilter(), markers, []);
    const only = reportScope(points, f({ bssids: [B5] }), markers, []);
    // P3 and P5 aren't next to each other, so leaving P4 out adds no roam
    expect(only.events.every((e) => all.events.some((a) => a.n === e.n))).toBe(
      true,
    );
    expect(only.events.length).toBeGreaterThan(0);
    expect(
      only.events.every(
        (e) =>
          ["P3", "P5"].includes(e.fromPointId) ||
          ["P3", "P5"].includes(e.toPointId),
      ),
    ).toBe(true);
  });

  it("never changes the points", () => {
    const before = JSON.stringify(points);
    reportScope(points, f({ bands: [5], rssiMin: -70 }), markers, []);
    apCoverage(
      points,
      "ap:office",
      "Office",
      defaultReportFilter(),
      markers,
      [],
    );
    expect(JSON.stringify(points)).toBe(before);
  });
});

describe("filterOptions and descriptions", () => {
  const options = filterOptions(points, markers, []);

  it("offers what the measurements were connected to, with counts", () => {
    expect(options.aps.map((c) => [c.label, c.count])).toEqual([
      ["Hall", 3],
      ["Office", 2],
    ]);
    expect(options.bands.map((c) => [c.value, c.count])).toEqual([
      [2.4, 1],
      [5, 4],
    ]);
    expect(options.widths.map((c) => [c.label, c.count])).toEqual([
      ["20 MHz", 1],
      ["80 MHz", 3],
      ["Not reported", 1],
    ]);
    expect(options.rssi).toEqual({ min: -72, max: -50 });
    expect(options.hasScans).toBe(true);
  });

  it("offers BSSIDs of the surveyed network that were only heard, not neighbours", () => {
    const values = options.bssids.map((c) => c.value);
    expect(values).toEqual(expect.arrayContaining([A5, A24, B5]));
    expect(values).not.toContain(N5);
  });

  it("describes the filter for the report and the file name", () => {
    const filter = f({ aps: ["ap:office"], bands: [5], rssiMin: -70 });
    expect(describeFilter(filter, options)).toEqual([
      "Access point: Office",
      "Band: 5 GHz",
      "Signal: -70 dBm or stronger",
    ]);
    expect(filterFileSuffix(filter, options)).toBe("5GHz-Office");
  });
});

describe("apCoverage", () => {
  it("uses the connected reading, else the strongest matching radio heard", () => {
    const c = apCoverage(
      points,
      "ap:hall",
      "Hall",
      defaultReportFilter(),
      markers,
      [],
    );
    // P1 connected to A5 (-50), P2 (-60), P3 heard A5 at -72, P4 connected
    // to A24, P5 has no scan and was on another AP
    expect(c.points.map((p) => [p.id, p.wifiData.rssi])).toEqual([
      ["P1", -50],
      ["P2", -60],
      ["P3", -72],
      ["P4", -65],
    ]);
    expect(c.heard).toBe(4);
    expect(c.notHeard).toBe(0);
    expect(c.unknown).toBe(1);
    expect(c.estimated).toBe(false);
  });

  it("follows the filter's band", () => {
    const c = apCoverage(
      points,
      "ap:hall",
      "Hall",
      f({ bands: [2.4] }),
      markers,
      [],
    );
    // only the 2.4 GHz radio: heard by P1's scan, connected at P4
    expect(c.points.map((p) => [p.id, p.wifiData.rssi])).toEqual([
      ["P1", -45],
      ["P4", -65],
    ]);
    expect(c.notHeard).toBe(2); // P2 and P3 scanned without it
    expect(c.unknown).toBe(1);
  });

  it("says when a signal came from a percentage", () => {
    const ps = [
      point("P9", B5, -50, { nearby: scan([[A5, -66]], "estimated") }),
    ];
    expect(
      apCoverage(ps, "ap:hall", "Hall", defaultReportFilter(), markers, [])
        .estimated,
    ).toBe(true);
  });

  it("maps the access points the filter names, else those connected to", () => {
    const options = filterOptions(points, markers, []);
    expect(
      coverageAps(points, f({ bssids: [B5] }), options, markers, []).map(
        (a) => a.name,
      ),
    ).toEqual(["Office"]);
    expect(
      coverageAps(points, defaultReportFilter(), options, markers, []).map(
        (a) => a.name,
      ),
    ).toEqual(["Hall", "Office"]);
  });
});

describe("performanceBy", () => {
  it("separates link rates from throughput and leaves unrecorded values out", () => {
    const rows = performanceBy(points, "ap", markers, []);
    const hall = rows.find((r) => r.label === "Hall")!;
    expect(hall.count).toBe(3);
    expect(hall.widths).toEqual([20, 80]);
    expect(hall.txRate).toMatchObject({ min: 144, max: 866, n: 3 });
    expect(hall.rxRate).toMatchObject({ min: 585, max: 780, n: 2 }); // P4 has none
    expect(hall.download?.avg).toBeCloseTo((400 + 300 + 60) / 3);
    const office = rows.find((r) => r.label === "Office")!;
    expect(office.rxRate).toBeNull(); // not recorded
    expect(office.txRate).toMatchObject({ n: 1 }); // P5's 0 is "unknown"
    expect(office.download).toMatchObject({ min: 0, max: 350, n: 2 }); // a measured 0 counts
    expect(office.upload).toMatchObject({ n: 1 });
    expect(office.widths).toEqual([80]);
  });

  it("groups by band and BSSID", () => {
    expect(
      performanceBy(points, "band", markers, []).map((r) => [r.label, r.count]),
    ).toEqual([
      ["5 GHz", 4],
      ["2.4 GHz", 1],
    ]);
    const bssid = performanceBy(points, "bssid", markers, []);
    expect(bssid).toHaveLength(3);
    expect(bssid[0].detail).toMatch(/Hall|Office/);
  });
});

describe("buildReport with a filter", () => {
  const base = (info: Partial<ReportInfo>) =>
    buildReport({
      info: { ...defaultReportInfo(), ...info },
      profile: defaultReportProfile(),
      floorplanName: "Plan.png",
      points,
      accessPoints: markers,
      apMapping: [],
      images: {},
    });

  it("is unchanged without a filter or the new sections", () => {
    const ids = base({}).sections.map((s) => s.id);
    expect(ids).toEqual([
      "summary",
      "access-points",
      "roaming",
      "measurements",
    ]);
  });

  it("states the scope and uses only the matching measurements", () => {
    const model = base({ filter: f({ bands: [2.4] }) });
    expect(model.cover).toContainEqual([
      "Report covers",
      "1 of 5 measurements (Band: 2.4 GHz)",
    ]);
    const summary = model.sections.find((s) => s.id === "summary")!;
    const facts = summary.blocks.find((b) => b.kind === "facts");
    expect(facts && facts.kind === "facts" && facts.rows[0]).toEqual([
      "Measurements",
      "1 of 5 (filtered)",
    ]);
    const table = model.sections.find((s) => s.id === "measurements")!
      .blocks[0];
    expect(table.kind === "table" && table.rows.map((r) => r[0])).toEqual([
      "P4",
    ]);
  });

  it("says so when nothing matches", () => {
    const model = base({ filter: f({ mode: "locked" }) });
    expect(model.sections.map((s) => s.id)).toEqual(["summary"]);
    expect(JSON.stringify(model.sections[0])).toMatch(/No measurement matches/);
  });

  it("adds coverage and performance sections when asked", () => {
    const model = base({
      layers: {
        ...defaultReportInfo().layers,
        apCoverage: true,
        performance: true,
      },
    });
    const ids = model.sections.map((s) => s.id);
    expect(ids).toContain("ap-coverage");
    expect(ids).toContain("performance");
    const perf = JSON.stringify(
      model.sections.find((s) => s.id === "performance"),
    );
    expect(perf).toMatch(/negotiated/);
    expect(perf).toMatch(/not recorded/);
  });

  it("leaves out the roaming table when that layer is off", () => {
    const model = base({
      layers: { ...defaultReportInfo().layers, roaming: false },
    });
    expect(model.sections.map((s) => s.id)).not.toContain("roaming");
  });

  it("adds width and link rate columns when recorded", () => {
    const table = base({}).sections.find((s) => s.id === "measurements")!
      .blocks[0];
    if (table.kind !== "table") throw new Error("no table");
    expect(table.head).toContain("Width");
    expect(table.head).toContain("Link rate send / receive (Mbps)");
    expect(table.rows[0]).toContain("866 / 780");
    expect(table.rows[4]).toContain("– / –");
  });
});

describe("saved filters", () => {
  it("surveys from before 0.12 get no filter and the old maps", () => {
    const s = parseSurveyFile({ report: { client: "X" } }, "Plan.png");
    expect(s.report.filter).toEqual(defaultReportFilter());
    expect(s.report.layers).toMatchObject({
      signal: true,
      apCoverage: false,
      performance: false,
    });
  });

  it("drops bad filter values", () => {
    const s = parseSurveyFile(
      {
        report: {
          filter: {
            bands: [5, 7, "x"],
            bssids: ["AA", B5],
            rssiMin: -500,
            mode: "nope",
          },
          layers: { performance: true, signal: "yes" },
        },
      },
      "Plan.png",
    );
    expect(s.report.filter).toMatchObject({
      bands: [5],
      bssids: [B5],
      rssiMin: null,
      mode: "all",
    });
    expect(s.report.layers).toMatchObject({ performance: true, signal: true });
  });

  it("the API takes a whole valid filter", () => {
    const report = {
      ...defaultReportInfo(),
      filter: f({ bands: [6], widths: [320] }),
    };
    expect(settingsPatchSchema.safeParse({ report }).success).toBe(true);
    expect(
      settingsPatchSchema.safeParse({
        report: { ...report, filter: { ...report.filter, bands: [3] } },
      }).success,
    ).toBe(false);
  });
});
