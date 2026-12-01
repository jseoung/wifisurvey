/**
 * The scan of access points nearby (src/lib/nearby.ts), how survey files
 * store it (schema.ts), and the CSV columns.
 */
import { describe, expect, it } from "vitest";
import {
  failedNearbyScan,
  strongestOther,
  toNearbyAp,
  toNearbyScan,
} from "../src/lib/nearby";
import {
  NEARBY_MAX,
  addPointSchema,
  parseSurveyFile,
  settingsPatchSchema,
} from "../src/lib/schema";
import { surveyPointsToCsv } from "../src/lib/exportCsv";
import { getDefaultWifiResults } from "../src/lib/utils";
import type { WifiResults } from "../src/lib/types";

const ap = (bssid: string, rssi: number, ssid = "Office"): WifiResults => ({
  ...getDefaultWifiResults(),
  ssid,
  bssid,
  rssi,
  channel: 36,
  band: 5,
  channelWidth: 80,
  phyMode: "11ax",
  security: "WPA3 Personal",
});

describe("toNearbyAp", () => {
  it("keeps what the OS reported, normalized", () => {
    expect(toNearbyAp(ap("AA:BB:CC:DD:EE:01", -61.4))).toEqual({
      bssid: "aabbccddee01",
      ssid: "Office",
      rssi: -61,
      channel: 36,
      band: 5,
      channelWidth: 80,
      phyMode: "11ax",
      security: "WPA3 Personal",
    });
  });

  it("drops entries without a BSSID or a real signal", () => {
    expect(toNearbyAp(ap("", -60))).toBeNull();
    expect(toNearbyAp(ap("000000000000", -60))).toBeNull();
    expect(toNearbyAp(ap("aabbccddee01", 0))).toBeNull(); // no reading
    expect(toNearbyAp(ap("aabbccddee01", NaN))).toBeNull();
  });

  it("leaves unknown values unknown", () => {
    const n = toNearbyAp({
      ...ap("aabbccddee01", -70),
      band: 3,
      channelWidth: 0,
    });
    expect(n?.band).toBe(0);
    expect(n?.channelWidth).toBe(0);
  });
});

describe("toNearbyScan", () => {
  it("one entry per BSSID, strongest first, capped", () => {
    const many = Array.from({ length: NEARBY_MAX + 5 }, (_, i) =>
      ap(`aabbccdd${i.toString(16).padStart(4, "0")}`, -40 - (i % 50)),
    );
    const scan = toNearbyScan(
      {
        SSIDs: [ap("aabbccddee01", -80), ap("aabbccddee01", -50), ...many],
        reason: "",
      },
      123,
    );
    expect(scan.at).toBe(123);
    expect(scan.rssiSource).toBe("measured");
    expect(scan.aps).toHaveLength(NEARBY_MAX);
    expect(scan.aps.filter((a) => a.bssid === "aabbccddee01")).toHaveLength(1);
    const rssis = scan.aps.map((a) => a.rssi);
    expect([...rssis].sort((a, b) => b - a)).toEqual(rssis);
  });

  it("records a scan error instead of access points", () => {
    expect(toNearbyScan({ SSIDs: [], reason: "nmcli failed" }, 1)).toEqual({
      at: 1,
      rssiSource: "measured",
      aps: [],
      error: "nmcli failed",
    });
    expect(failedNearbyScan(new Error("boom"), 2).error).toBe(
      "The scan failed: boom",
    );
  });

  it("marks percentage-based scans as estimated", () => {
    const scan = toNearbyScan(
      { SSIDs: [ap("aabbccddee01", -60)], reason: "", rssiEstimated: true },
      1,
    );
    expect(scan.rssiSource).toBe("estimated");
  });
});

describe("strongestOther", () => {
  const scan = toNearbyScan(
    {
      SSIDs: [
        ap("aabbccddee01", -50),
        ap("aabbccddee02", -55, "Neighbour"),
        ap("aabbccddee03", -60),
      ],
      reason: "",
    },
    1,
  );
  it("is the best AP of the same network except the connected one", () => {
    expect(strongestOther(scan, "Office", "aa:bb:cc:dd:ee:01")?.bssid).toBe(
      "aabbccddee03",
    );
    expect(strongestOther(scan, "Office", "aabbccddee09")?.bssid).toBe(
      "aabbccddee01",
    );
  });
  it("is null without a scan or network", () => {
    expect(strongestOther(undefined, "Office", "aabbccddee01")).toBeNull();
    expect(strongestOther(scan, "", "aabbccddee01")).toBeNull();
  });
});

describe("survey files", () => {
  const point = (extra: object) => ({
    x: 1,
    y: 2,
    id: "Point_1",
    wifiData: ap("aabbccddee01", -50),
    iperfData: {},
    timestamp: 1,
    isEnabled: true,
    ...extra,
  });

  it("reads files from before 0.12 unchanged: no scan, scanning off", () => {
    const s = parseSurveyFile({ surveyPoints: [point({})] }, "Plan.png");
    expect(s.scanNearby).toBe(false);
    expect(s.surveyPoints[0].nearby).toBeUndefined();
  });

  it("keeps a scan and drops its broken entries", () => {
    const s = parseSurveyFile(
      {
        scanNearby: true,
        surveyPoints: [
          point({
            nearby: {
              at: 5,
              rssiSource: "measured",
              aps: [
                toNearbyAp(ap("aabbccddee01", -50)),
                { bssid: "nonsense", rssi: "x" },
              ],
            },
          }),
        ],
      },
      "Plan.png",
    );
    expect(s.scanNearby).toBe(true);
    expect(s.surveyPoints[0].nearby?.aps.map((a) => a.bssid)).toEqual([
      "aabbccddee01",
    ]);
  });

  it("drops a scan that isn't one, keeping the point", () => {
    const s = parseSurveyFile(
      { surveyPoints: [point({ nearby: "garbage" })] },
      "Plan.png",
    );
    expect(s.surveyPoints).toHaveLength(1);
    expect(s.surveyPoints[0].nearby).toBeUndefined();
  });

  it("requests accept a scan and the setting", () => {
    const scan = toNearbyScan(
      { SSIDs: [ap("aabbccddee01", -50)], reason: "" },
      1,
    );
    expect(addPointSchema.safeParse(point({ nearby: scan })).success).toBe(
      true,
    );
    expect(
      addPointSchema.safeParse(point({ nearby: { ...scan, extra: 1 } }))
        .success,
    ).toBe(false);
    expect(settingsPatchSchema.safeParse({ scanNearby: true }).success).toBe(
      true,
    );
  });
});

describe("CSV", () => {
  it("adds the nearby columns, empty for points without a scan", () => {
    const scan = toNearbyScan(
      {
        SSIDs: [
          ap("aabbccddee01", -50),
          ap("aabbccddee03", -63),
          ap("aabbccddee02", -55, "Neighbour"),
        ],
        reason: "",
      },
      1,
    );
    const base = {
      x: 1,
      y: 2,
      wifiData: ap("aabbccddee01", -50),
      iperfData: {
        tcpDownload: null,
        tcpUpload: null,
        udpDownload: null,
        udpUpload: null,
      },
      timestamp: 0,
      isEnabled: true,
    };
    const csv = surveyPointsToCsv(
      [
        { ...base, id: "Point_1", nearby: scan },
        { ...base, id: "Point_2" },
      ],
      [],
    ).split("\n");
    expect(csv[0]).toMatch(
      /,nearby_aps,nearby_same_network,best_other_bssid,best_other_rssi_dbm,nearby_rssi_source$/,
    );
    expect(csv[1]).toMatch(/,3,2,aabbccddee03,-63,measured$/);
    expect(csv[2]).toMatch(/,,,,,$/);
  });
});
