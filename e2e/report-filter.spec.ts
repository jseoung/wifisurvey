/**
 * The Report tab's filter and section switches: the preview covers only
 * the matching measurements and says so, the survey keeps every point,
 * and the Word file is named after the filter.
 */
import { readFileSync } from "node:fs";
import { test, expect } from "./fixtures";
import { gotoTab, readSurvey, uploadFloorplan } from "./helpers";

test("a filtered report covers the matching measurements only", async ({
  page,
}) => {
  const name = await uploadFloorplan(page);
  await gotoTab(page, "floorplan");
  await page.getByTestId("add-sample-points").click();
  await readSurvey(page, name, (s) => s.surveyPoints.length === 24);

  await gotoTab(page, "report");
  const preview = page.frameLocator('[data-testid="report-preview"]');
  await expect(preview.locator("#measurements tbody tr")).toHaveCount(24, {
    timeout: 30_000,
  });
  await expect(page.getByTestId("report-filter-count")).toContainText(
    "All 24 measurements",
  );

  // only the stronger half of the points
  await page.getByTestId("report-filter-rssi-min").fill("-60");
  await page.getByTestId("report-filter-rssi-min").press("Enter");
  // the panel follows at once; the save may take a moment on a cold server
  await expect(page.getByTestId("report-filter-count")).toContainText(
    "of 24 measurements match",
    { timeout: 30_000 },
  );
  const survey = await readSurvey(
    page,
    name,
    (s) => s.report?.filter?.rssiMin === -60,
  );
  const matching = survey.surveyPoints.filter(
    (p: { wifiData: { rssi: number } }) => p.wifiData.rssi >= -60,
  ).length;
  expect(matching).toBeGreaterThan(0);
  expect(matching).toBeLessThan(24);
  await expect(page.getByTestId("report-filter-count")).toContainText(
    `${matching} of 24 measurements match`,
  );
  await expect(preview.locator("#measurements tbody tr")).toHaveCount(matching);
  await expect(preview.locator(".cover")).toContainText(
    `${matching} of 24 measurements (Signal: -60 dBm or stronger)`,
  );
  // the survey still has every point
  expect(survey.surveyPoints).toHaveLength(24);

  // the band chip and the link rate / throughput section
  await page.getByTestId("report-filter-band-5").click();
  await expect(page.getByTestId("report-filter-band-5")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByTestId("report-layer-performance").click();
  await expect(preview.locator("#performance")).toContainText(
    "Link rates and throughput",
  );
  await expect(preview.locator("#performance")).toContainText("negotiated");

  // leave the signal map out
  await page.getByTestId("report-layer-signal").click();
  await expect(preview.locator("#coverage")).toHaveCount(0);

  const download = page.waitForEvent("download");
  await page.getByTestId("report-download-docx").click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/-wifi-survey-report-5GHz\.docx$/);
  expect(
    readFileSync((await file.path())!)
      .subarray(0, 2)
      .toString(),
  ).toBe("PK");

  // clearing the filter brings every measurement back
  await page.getByTestId("report-filter-clear").click();
  await expect(preview.locator("#measurements tbody tr")).toHaveCount(24);
});
