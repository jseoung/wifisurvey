/**
 * The Report tab: the details are saved (the survey's with the survey, the
 * company once for the app), the preview shows them, and the Word file
 * downloads. Printing to PDF opens the system dialog, which a test can't
 * drive; it prints the same page as the preview.
 */
import { readFileSync } from "node:fs";
import { test, expect } from "./fixtures";
import { uploadFloorplan, gotoTab, readSurvey } from "./helpers";

test("a report is filled in, previewed and downloaded for Word", async ({
  page,
}) => {
  const name = await uploadFloorplan(page);
  await gotoTab(page, "floorplan");
  await page.getByTestId("add-sample-points").click();
  await readSurvey(page, name, (s) => s.surveyPoints.length === 24);

  await gotoTab(page, "report");
  await expect(page.getByTestId("report-tab")).toBeVisible();

  await page.getByTestId("report-company").fill("Example Networks");
  await page.getByTestId("report-company").blur();
  await page.getByTestId("report-client").fill("Acme <Dental>");
  await page.getByTestId("report-site").fill("Head office");
  await page.getByTestId("report-surveyor").fill("J. Tech");
  await page.getByTestId("report-suggest").click();

  // the survey's details are saved with it, the company once for the app
  const survey = await readSurvey(
    page,
    name,
    (s) => s.report?.surveyor === "J. Tech" && s.report?.site === "Head office",
  );
  expect(survey.report.client).toBe("Acme <Dental>");
  await expect
    .poll(async () => (await page.request.get("/api/report-profile")).json())
    .toMatchObject({ companyName: "Example Networks", logo: null });

  // the preview shows what was typed, escaped
  const preview = page.frameLocator('[data-testid="report-preview"]');
  await expect(preview.locator(".cover")).toContainText("Acme <Dental>", {
    timeout: 30_000,
  });
  await expect(preview.locator(".cover")).toContainText("Example Networks");
  await expect(preview.locator("#measurements tbody tr")).toHaveCount(24);
  await expect(preview.locator("#coverage img")).toHaveCount(1);

  // the Word file
  const download = page.waitForEvent("download");
  await page.getByTestId("report-download-docx").click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("Head_office-wifi-survey-report.docx");
  const bytes = readFileSync((await file.path())!);
  expect(bytes.subarray(0, 2).toString()).toBe("PK");
  expect(bytes.length).toBeGreaterThan(10_000);

  // after a reload the details are still there
  await page.reload();
  await page.getByTestId("floorplan-picker").click();
  await page.getByRole("menuitem", { name }).click();
  await gotoTab(page, "report");
  await expect(page.getByTestId("report-client")).toHaveValue("Acme <Dental>");
  await expect(page.getByTestId("report-company")).toHaveValue(
    "Example Networks",
  );
});

test("the report profile refuses a logo that isn't a PNG or JPEG", async ({
  page,
}) => {
  const res = await page.request.put("/api/report-profile", {
    data: { companyName: "X", logo: "data:image/svg+xml;base64,AAAA" },
  });
  expect(res.status()).toBe(400);
});

/** What Word puts on the clipboard: lists are paragraphs with mso-list. */
const WORD_HTML = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta name=Generator content="Microsoft Word 15"><style>p.MsoNormal{margin:0in;font-size:11.0pt;font-family:"Calibri",sans-serif}</style></head><body lang=EN-US>
<!--StartFragment--><p class=MsoNormal><span style='font-size:14.0pt;color:red'>Survey of the <b>ground floor</b> and <i>basement</i>, <u>urgent</u>.</span><o:p></o:p></p>
<p class=MsoListParagraphCxSpFirst style='text-indent:-.25in;mso-list:l0 level1 lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>·<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp;&nbsp; </span></span></span><![endif]>Move the AP<o:p></o:p></p>
<p class=MsoListParagraphCxSpLast style='margin-left:1.0in;text-indent:-.25in;mso-list:l0 level2 lfo1'><![if !supportLists]><span style='font-family:"Courier New"'><span style='mso-list:Ignore'>o<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span></span><![endif]>Above the <b>desk</b><o:p></o:p></p>
<p class=MsoListParagraphCxSpFirst style='text-indent:-.25in;mso-list:l1 level1 lfo2'><![if !supportLists]><span><span style='mso-list:Ignore'>1.<span>&nbsp;&nbsp; </span></span></span><![endif]>First step<o:p></o:p></p>
<p class=MsoListParagraphCxSpLast style='text-indent:-.25in;mso-list:l1 level1 lfo2'><![if !supportLists]><span><span style='mso-list:Ignore'>2.<span>&nbsp;&nbsp; </span></span></span><![endif]>Second step<o:p></o:p></p>
<p class=MsoNormal><img src="https://example.com/x.png"><a href="javascript:alert(1)">link text</a><o:p></o:p></p><!--EndFragment--></body></html>`;

test.describe("report text formatting", () => {
  let name: string;
  test.beforeEach(async ({ page }) => {
    name = await uploadFloorplan(page);
    await gotoTab(page, "floorplan");
    await page.getByTestId("add-sample-points").click();
    await readSurvey(page, name, (s) => s.surveyPoints.length === 24);
    await gotoTab(page, "report");
  });

  test("typing with the toolbar and keys saves the formatting", async ({
    page,
  }) => {
    const notes = page.getByTestId("report-notes");
    await notes.click();
    await page.keyboard.type("Plain then ");
    await page.keyboard.press("ControlOrMeta+b");
    await page.keyboard.type("bold");
    await page.keyboard.press("ControlOrMeta+b");
    await page.keyboard.type(" and ");
    await page.getByTestId("report-notes-italic").click();
    await page.keyboard.type("italic");
    await page.getByTestId("report-notes-italic").click();
    await page.keyboard.press("Enter");
    await page.getByTestId("report-notes-insertUnorderedList").click();
    await page.keyboard.type("Bullet");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.type("Nested");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.type("Back out");
    await page.keyboard.press("Shift+Enter");
    await page.keyboard.type("same item");

    const survey = await readSurvey(page, name, (s) =>
      s.report?.notes?.includes("same item"),
    );
    expect(survey.report.notes).toBe(
      "Plain then **bold** and *italic*\n\n- Bullet\n  - Nested\n- Back out\n  same item",
    );

    const preview = page.frameLocator('[data-testid="report-preview"]');
    await expect(preview.locator("#notes strong")).toHaveText("bold");
    await expect(preview.locator("#notes em")).toHaveText("italic");
    await expect(preview.locator("#notes ul ul li")).toHaveText("Nested");
    await expect(preview.locator("#notes > .rich > ul > li")).toHaveCount(2);

    // after a reload the editor shows it formatted again
    await page.reload();
    await page.getByTestId("floorplan-picker").click();
    await page.getByRole("menuitem", { name }).click();
    await gotoTab(page, "report");
    await expect(notes.locator("strong")).toHaveText("bold");
    await expect(notes.locator("ul ul li")).toHaveText("Nested");
  });

  test("pasting from Word keeps lists, bold, italic and underline only", async ({
    page,
  }) => {
    const summary = page.getByTestId("report-summary");
    await summary.click();
    await summary.evaluate((el, html) => {
      const data = new DataTransfer();
      data.setData("text/html", html);
      data.setData("text/plain", "plain fallback");
      el.dispatchEvent(
        new ClipboardEvent("paste", {
          clipboardData: data,
          bubbles: true,
          cancelable: true,
        }),
      );
    }, WORD_HTML);

    const survey = await readSurvey(page, name, (s) =>
      s.report?.summary?.includes("Second step"),
    );
    expect(survey.report.summary).toBe(
      [
        "Survey of the **ground floor** and *basement*, ++urgent++.",
        "",
        "- Move the AP",
        "  - Above the **desk**",
        "1. First step",
        "1. Second step",
        "",
        "link text",
      ].join("\n"),
    );
    // nothing but the supported tags reached the editor
    const tags = await summary.evaluate((el) =>
      [...new Set([...el.querySelectorAll("*")].map((e) => e.tagName))].sort(),
    );
    for (const tag of tags) {
      expect([
        "B",
        "BR",
        "EM",
        "I",
        "LI",
        "OL",
        "P",
        "STRONG",
        "U",
        "UL",
      ]).toContain(tag);
    }
    await expect(summary.locator("img, a, span[style]")).toHaveCount(0);

    const preview = page.frameLocator('[data-testid="report-preview"]');
    await expect(preview.locator("#summary ol li")).toHaveCount(2, {
      timeout: 30_000,
    });
    await expect(preview.locator("#summary u")).toHaveText("urgent");
  });

  test("the detailed measurements table can be left out", async ({ page }) => {
    const toggle = page.getByTestId("report-include-measurements");
    const preview = page.frameLocator('[data-testid="report-preview"]');
    await expect(toggle).toBeChecked();
    await expect(preview.locator("#measurements tbody tr")).toHaveCount(24, {
      timeout: 30_000,
    });

    await toggle.click();
    await expect(toggle).not.toBeChecked();
    await expect(preview.locator("#measurements")).toHaveCount(0);
    // the figures and findings stay
    await expect(preview.locator("#summary")).toContainText("Measurements");
    await expect(preview.locator("#summary")).toContainText("24");
    await readSurvey(
      page,
      name,
      (s) => s.report?.includeMeasurements === false,
    );
    expect(
      (await readSurvey(page, name, () => true)).surveyPoints,
    ).toHaveLength(24);

    // saved with the survey
    await page.reload();
    await page.getByTestId("floorplan-picker").click();
    await page.getByRole("menuitem", { name }).click();
    await gotoTab(page, "report");
    await expect(
      page.getByTestId("report-include-measurements"),
    ).not.toBeChecked();
  });
});
