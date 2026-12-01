/**
 * report-info.ts - what the surveyor types for a report: the details of
 * one survey (saved with it) and the company profile (saved once for the
 * whole app). Small and import-free, so the schema and the survey defaults
 * can use it; the report itself is built in report.ts.
 */

/**
 * Which measurements a report covers (0.12+). Empty lists mean "any":
 * within a list any value matches, and every list that has values must
 * match. Only the report changes; the survey's points are never touched.
 */
export interface ReportFilter {
  /** networks the device was connected to */
  ssids: string[];
  /** access points (ap-association.ts keys: "ap:<marker id>", "name:…", "bssid:…") */
  aps: string[];
  /** BSSIDs (12 lowercase hex digits) */
  bssids: string[];
  /** 2.4, 5, 6 */
  bands: number[];
  channels: number[];
  /** MHz; 0 picks the measurements whose width was not reported */
  widths: number[];
  /** dBm, inclusive; null for no limit */
  rssiMin: number | null;
  rssiMax: number | null;
  /**
   * normal roaming or a locked access point. Measurements don't record an
   * access point lock yet, so every one counts as normal roaming.
   */
  mode: "all" | "roaming" | "locked";
}

/** The parts of the report that can be left out (0.12+) */
export interface ReportLayers {
  /** the signal heat map */
  signal: boolean;
  /** the access point locations map and table */
  locations: boolean;
  /** the access point association map */
  association: boolean;
  /** the roaming map and table */
  roaming: boolean;
  /** one coverage map per access point (from the nearby scans) */
  apCoverage: boolean;
  /** link rates and throughput by access point, BSSID and band */
  performance: boolean;
}

export const REPORT_LAYER_KEYS = [
  "signal",
  "locations",
  "association",
  "roaming",
  "apCoverage",
  "performance",
] as const satisfies readonly (keyof ReportLayers)[];

/** Most values a filter list may hold */
export const REPORT_FILTER_MAX = 200;

export function defaultReportFilter(): ReportFilter {
  return {
    ssids: [],
    aps: [],
    bssids: [],
    bands: [],
    channels: [],
    widths: [],
    rssiMin: null,
    rssiMax: null,
    mode: "all",
  };
}

/** What reports had before 0.12: the four maps, no new sections */
export function defaultReportLayers(): ReportLayers {
  return {
    signal: true,
    locations: true,
    association: true,
    roaming: true,
    apCoverage: false,
    performance: false,
  };
}

/** Details of one survey's report, saved with the survey. */
export interface ReportInfo {
  client: string;
  site: string;
  address: string;
  surveyor: string;
  /** YYYY-MM-DD, or empty for the day of the last measurement */
  surveyDate: string;
  summary: string;
  recommendations: string;
  notes: string;
  /** the table of every measurement at the end; on unless turned off */
  includeMeasurements: boolean;
  /** which measurements the report covers */
  filter: ReportFilter;
  /** which maps and sections it has */
  layers: ReportLayers;
}

export const REPORT_SHORT_FIELDS = [
  "client",
  "site",
  "address",
  "surveyor",
] as const;
export const REPORT_LONG_FIELDS = [
  "summary",
  "recommendations",
  "notes",
] as const;
/** Longest client, site, address or surveyor, in characters. */
export const REPORT_SHORT_MAX = 200;
/** Longest summary, recommendations or notes, in characters. */
export const REPORT_LONG_MAX = 10_000;

export function defaultReportInfo(): ReportInfo {
  return {
    client: "",
    site: "",
    address: "",
    surveyor: "",
    surveyDate: "",
    summary: "",
    recommendations: "",
    notes: "",
    includeMeasurements: true,
    filter: defaultReportFilter(),
    layers: defaultReportLayers(),
  };
}

/** The company on every report, kept once for the whole app. */
export interface ReportProfile {
  companyName: string;
  /** a PNG or JPEG as a data URL, or null */
  logo: string | null;
}

export const COMPANY_NAME_MAX = 120;
/** Largest logo file, in bytes (it is stored as a data URL). */
export const LOGO_MAX_BYTES = 512 * 1024;
/** What a stored logo looks like. */
export const LOGO_DATA_URL = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/;

export function defaultReportProfile(): ReportProfile {
  return { companyName: "", logo: null };
}
