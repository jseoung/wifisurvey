/**
 * report-images.ts - the maps in the report, drawn in the browser with the
 * access point map's renderer (ap-map-draw.ts): the signal heat map with
 * the access points, where the access points are, which one served the
 * device where, and the roaming events. Every access point is shown,
 * whatever is hidden on the Heat maps tab.
 */
import {
  apPalette,
  inMeasuredOrder,
  summarizeAps,
  type RoamEvent,
} from "./ap-association";
import { renderApMap, SIGNAL_SCALE_KEY } from "./ap-map-draw";
import { AP_LAYER_TITLES, defaultApView, type ApLayer } from "./ap-view";
import type { ReportImage, ReportInput } from "./report";
import type { HeatmapSettings, SurveyPoint } from "./types";

const CAPTIONS: Record<ReportImageKey, string> = {
  signal:
    "Signal strength over the floor plan, spread from the measurements, with the access points.",
  locations:
    "The access points, and the measurements coloured by the access point the device was connected to.",
  association:
    "Areas served by each access point, from the BSSID the device was connected to at each measurement.",
  roaming:
    "Where the device changed access point, band or radio, numbered in the order measured, with the route walked.",
};

type ReportImageKey = keyof ReportInput["images"];
const LAYERS: Record<ReportImageKey, ApLayer> = {
  signal: "signal",
  locations: "locations",
  association: "association",
  roaming: "roaming",
};

function imageSize(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () =>
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error("could not read the image"));
    img.src = src;
  });
}

/** What the report's maps are drawn from (report-filter.ts) */
export interface ReportMapInput {
  /** the measurements the report covers */
  points: readonly SurveyPoint[];
  /** the roaming events to or from them */
  events: readonly RoamEvent[];
  /** the coverage maps to draw: each access point's readings */
  coverage: { key: string; name: string; points: readonly SurveyPoint[] }[];
}

/** Draw the report's maps; a map that can't be drawn is left out. */
export async function renderReportImages(
  settings: HeatmapSettings,
  input: ReportMapInput,
  radius: number,
): Promise<{
  images: ReportInput["images"];
  coverageImages: Record<string, ReportImage>;
}> {
  const { accessPoints, apMapping } = settings;
  const { points, events } = input;
  const palette = apPalette(points, accessPoints, apMapping);
  const view = defaultApView();
  const draw = async (
    layer: ApLayer,
    ps: readonly SurveyPoint[],
    evs: readonly RoamEvent[],
    title: string,
    caption: string,
  ): Promise<ReportImage | null> => {
    if (!ps.length) return null;
    const summary = summarizeAps(ps, accessPoints, apMapping, evs, palette);
    const src = await renderApMap({
      layer,
      view: { ...view, layer },
      width: settings.dimensions.width,
      height: settings.dimensions.height,
      floorplanSrc: settings.floorplanImagePath,
      floorplanName: settings.floorplanImageName,
      points: ps,
      ordered: inMeasuredOrder(ps),
      accessPoints,
      apMapping,
      palette,
      events: evs,
      summary: summary.aps,
      unknown: summary.unknown,
      radius,
      gradient: settings.gradient,
      minOpacity: settings.minOpacity,
      maxOpacity: settings.maxOpacity,
      signalScale: settings.heatmapRanges?.[SIGNAL_SCALE_KEY],
      focus: null,
    });
    if (!src) return null;
    const size = await imageSize(src).catch(() => null);
    if (!size) return null;
    return { title, caption, src, ...size };
  };

  const images: ReportInput["images"] = {};
  for (const key of Object.keys(LAYERS) as ReportImageKey[]) {
    const layer = LAYERS[key];
    const image = await draw(
      layer,
      points,
      events,
      AP_LAYER_TITLES[layer],
      CAPTIONS[key],
    );
    if (image) images[key] = image;
  }
  const coverageImages: Record<string, ReportImage> = {};
  for (const ap of input.coverage) {
    const image = await draw(
      "signal",
      ap.points,
      [],
      `Coverage of ${ap.name}`,
      `The signal of ${ap.name} where it was heard, spread from those measurements.`,
    );
    if (image) coverageImages[ap.key] = image;
  }
  return { images, coverageImages };
}
