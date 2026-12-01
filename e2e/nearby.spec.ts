/**
 * The scan of access points nearby (Settings → Measurement): off by
 * default; when on, each point saves what the mock scan saw and its
 * details list it. A failed scan is saved as failed and the point kept.
 */
import { test, expect } from "./fixtures";
import { gotoTab, measureAt, readSurvey, uploadFloorplan } from "./helpers";

test("points save and show the access points nearby when the survey scans", async ({
  page,
}) => {
  const name = await uploadFloorplan(page);
  const toggle = page.getByTestId("scan-nearby");
  await expect(toggle).toHaveAttribute("aria-checked", "false");

  // off: the point has no scan
  await gotoTab(page, "floorplan");
  await measureAt(page, 0.3, 0.3);
  let survey = await readSurvey(page, name, (s) => s.surveyPoints.length === 1);
  expect(survey.surveyPoints[0].nearby).toBeUndefined();

  await gotoTab(page, "settings");
  await toggle.click();
  await readSurvey(page, name, (s) => s.scanNearby === true);

  await gotoTab(page, "floorplan");
  await measureAt(page, 0.6, 0.6);
  survey = await readSurvey(page, name, (s) => s.surveyPoints.length === 2);
  const point = survey.surveyPoints[1];
  expect(point.nearby.rssiSource).toBe("measured");
  expect(point.nearby.aps.length).toBeGreaterThanOrEqual(6);
  expect(point.nearby.aps[0].rssi).toBeGreaterThanOrEqual(
    point.nearby.aps.at(-1).rssi,
  );

  // the point's details list them
  const canvas = page.getByTestId("floorplan-canvas");
  const box = (await canvas.boundingBox())!;
  await canvas.click({
    position: {
      x: (box.width * point.x) / survey.dimensions.width,
      y: (box.height * point.y) / survey.dimensions.height,
    },
  });
  const nearby = page.getByTestId("point-nearby");
  await expect(nearby).toContainText("of this network");
  await nearby.locator("summary").click();
  await expect(page.getByTestId("point-nearby-ap")).toHaveCount(
    point.nearby.aps.length,
  );
  await expect(nearby).toContainText("connected");
});

test("a failed scan is saved as failed, with the reading", async ({
  page,
  mock,
}) => {
  await mock.set({ scan: "fail" });
  const name = await uploadFloorplan(page);
  await page.getByTestId("scan-nearby").click();
  await readSurvey(page, name, (s) => s.scanNearby === true);
  await gotoTab(page, "floorplan");
  await measureAt(page, 0.5, 0.5);
  const survey = await readSurvey(
    page,
    name,
    (s) => s.surveyPoints.length === 1,
  );
  expect(survey.surveyPoints[0].wifiData.signalStrength).toBeGreaterThan(0);
  expect(survey.surveyPoints[0].nearby.aps).toEqual([]);
  expect(survey.surveyPoints[0].nearby.error).toMatch(/Mock scan failed/);
});
