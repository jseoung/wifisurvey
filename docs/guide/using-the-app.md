---
title: Using the app
description: Every tab and setting: floor plans, measuring, heat maps and colour scales, survey points, reports.
order: 3
---

# Using the app

wifi-heatmapper has five sections, shown as tabs in the header: **Floor
plan** (where the app opens), **Heat maps**, **Survey points**, **Report**
and **Settings**.

The bar above every tab shows the survey you are working on:

* **Floor plan** – the image you click on. Pick a saved one from the menu, or
  **Upload your floor plan** (PNG, JPEG or WebP; a photo of a sketch works
  fine). Each floor plan keeps its own survey in
  `data/surveys/<name>.json`. The app starts on "Demo flat.png", a demo
  plan with sample measurements; upload your own to start a real survey.
* **Measuring** – **Signal only** or **Signal and speed** (with the speed test
  server's address). Choosing speed without a server set takes you to
  Settings to enter one.
* **Points** and when the last one was measured. In a speed survey a warning
  appears when no server is set or the newest point was saved without speed.

The header also has a light/dark switch and an "i" button that opens the
About dialog with the version, OS and iperf3 details. The **?** in the
bottom-right corner opens the guide for the tab you are on, what's new, and
**Report a problem**, which fills in a bug report for you (see the
[FAQ](faq.md#something-went-wrong-how-do-i-report-it)).

There is no separate tutorial: a hint on the floor plan says what to do
next. Click where you are standing, then walk to another room and click
again, and after a few spots it points you to the heat maps. It disappears
once the survey has a dozen points. In the desktop app on macOS, **About
WiFi Heatmapper** in the app menu opens the same About dialog.

## Settings

![Settings](../images/settings.png)

Settings has three parts: **Measurement**, **This survey**, and an
**Advanced** group (access point names, usage counts). The heat map colours
are on the [Heat maps](#heat-maps) tab.

* **Survey file** – where this floor plan's survey is saved, with
  **Download** for a copy.
* **Delete this floor plan** – removes the image and its survey, after
  asking.
* **Settings from another survey** – **Copy settings from…** copies settings
  of another floor plan's survey into this one. Pick the survey, then tick
  what to copy:
  * **Speed settings** (ticked to start with) – what to measure, the speed
    test server, the test duration and extra iperf3 options;
  * **Access point names**;
  * **Heat map look** – spot size, opacity, colours and the fixed colour
    scales set on the Heat maps tab. The spot size is in floor-plan pixels,
    so it fits best between images of a similar size.

  The points, the floor plan image and its size are never copied, and
  neither is the sudo password.
* **What to measure** – **Signal only** (nothing to set up, about 2 seconds
  per spot) or **Signal and speed** (needs iperf3 on this computer and on a
  second one, about 6 to 10 seconds per spot). Each survey keeps its own
  choice. A new survey starts with the speed settings (what to measure,
  server, duration and extra iperf3 options) of the survey you saved last, and says so
  under **Measurement**: "Speed settings copied from …". The very first
  survey starts with signal only. See
  [signal only or with speed?](getting-started.md#signal-only-or-with-speed)
  The settings below appear only for speed:
  * **Speed test server (uses iperf3)** – the address of the second computer,
    which runs `iperf3 -s`: `192.168.1.10`, `nas.local`, `host:port` or
    `[IPv6]:port`.
  * **Test connection** and the checklist under it – whether iperf3 is
    installed on this computer and whether the server answers, plus a
    reminder to wire the server to the router.
  * **Test duration** – seconds per test, 5 by default. Below 3 the
    numbers read low and jump around.
  * **Jitter and lost packets** – also runs fixed-rate (UDP) tests in both
    directions, for jitter and lost packets. Off for new surveys; it doubles
    the time per spot.
  * **Advanced: iperf3 options** – extra iperf3 options for each test,
    separated by spaces, such as `-P 4` (four parallel streams). The app
    sets the server, port, duration, download/upload and TCP/UDP itself; the
    field shows the whole command. Surveys from before 0.8 stored whole
    commands; their extra options are kept, and a command with shell syntax
    (pipes, `;`, redirects) is replaced by the defaults.
* **Access points nearby** – off to start with. When on, each measurement
  also scans for every access point this computer can see and saves them
  with the point: network name (empty for a hidden network), BSSID, signal
  in dBm, channel, band, Wi-Fi standard and security, as the system reports
  them (Windows' scan doesn't report the channel width, so it is left
  unknown). The scan runs before the speed test, so it doesn't slow it
  down, and adds a few seconds per spot (about 4 on Windows). Windows and
  macOS report the signal in dBm; on Linux it comes as a percentage, so the
  dBm values are marked as estimated (≈). If a scan fails, the point is
  still saved, with the reason. Points measured before you switch it on
  have no scan. Each survey keeps its own choice, and **Copy settings
  from…** copies it with the speed settings.
* **sudo password** – needed only where reading the signal needs it: on
  macOS without the Wi-Fi helper (running from source) and on Linux when
  `iw` is refused. You don't have to set it up front: when a measurement
  needs it, the measurement panel asks for it and measures the same spot
  again. The app's server holds it in memory for as long as the
  app runs, so measurements an [AI agent](mcp.md) starts can use it too. It
  is never written to disk, never sent back to the page, and gone when the
  app restarts; emptying the field forgets it. Not shown on Windows, in
  Docker, in mock mode, or when the Wi-Fi helper makes it unnecessary.
* **Access point names** – optional names for access points, by MAC address
  (BSSID), shown instead of the address in point details, the table and the
  CSV export. End a MAC
  address with `*` (for example `aa:bb:cc:dd:ee:*`) to name every BSSID that
  starts with it, such as the per-band BSSIDs of one access point. An exact
  MAC address wins over a prefix, and a longer prefix wins over a shorter one.
* **Usage counts** – turns the anonymous usage counts (installs, app starts,
  number of measurements) on or off for this computer, shows the exact event
  that is sent and when the last one went out, and says why they are off if
  an environment variable or mock mode turns them off. See
  [Privacy and usage counts](privacy.md).

## Floor plan

![Floor plan](../images/floorplan.png)

Stand where you want to measure and click that spot. On macOS, if the Wi-Fi
helper can't see network names yet, a note above the plan offers **Allow
Location access**: macOS shares the network name and access point only with
apps that have Location access (your location itself is not used).

A pulsing dot marks the
spot while the measurement runs; the panel in the corner shows progress and
has a Cancel button. In a signal-only survey it shows the signal and "Speed:
not measured (signal only)"; with speed it shows download / upload (and the
fixed-rate UDP results, if they are on) as they come in. When it finishes, the dot is
coloured by signal strength and labelled with the percentage.

The app's server takes the measurement and saves the point, so closing or
reloading the page while it runs doesn't lose it: open the app again and
the point is there (a page opened meanwhile shows the progress too).
Cancel stops at once, even in the middle of a speed test, and nothing is
saved. One measurement runs at a time; other open pages of the same survey
show its progress, and so does a measurement an [AI agent](mcp.md) starts.

If the survey measures speed but the speed test could not run (iperf3 not
installed, no server, server not answering), the point is still saved: the
panel says **Saved without speed**, gives the reason and stays open until you
dismiss it. See [when the speed test can't run](throughput.md#when-the-speed-test-cant-run).

Click a dot to see its details (signal, noise and signal-to-noise ratio
where measured, network, access point and speed), switch it off (it is then ignored by the heat
maps) or delete it. If the survey scans for
[access points nearby](#settings), the details end with **Access points
nearby** and how many were seen; click it for the list, strongest first,
with each one's network, name (or BSSID), channel and signal. Hover over
one for its BSSID, security, standard and channel width.

**Name a point** to find it again: click its name at the top of the
details (`Point_1` until you name it), type a name such as "Kitchen" or
"Desk upstairs" and press Enter, or click elsewhere. Escape cancels; an
empty name goes back to the id. Names are up to 60 characters. The name is
shown instead of the id in the details, the points table and the CSV; the
id stays as it is. The measured values can't be edited: a point shows what
was measured.

**Mark your access points.** Click **Add access point**, then click
where the router or mesh node is, or open a measured point's details and
click **Mark as access point** to put a marker on that spot, filled in with
the network, BSSID, band and channel it was connected to there. A white
ceiling access point, drawn like a UniFi U6 Pro seen from below, marks it
here and on every heat map. Its light ring is in the access point's own
colour (the same one its area has on the
[access point map](#access-point-map)). Click the marker to name it
("Living room", "Upstairs") and fill in what you know: manufacturer and
model, network name (SSID), its BSSIDs, bands, channels and a note, such
as how high it hangs. Everything saves when you click elsewhere.

List every BSSID the access point uses (one per band or network), or a
prefix ending in `*` such as `9e:05:d6:96:e8:*`; measurements connected to
any of them count as this access point. When a measurement's BSSID already
belongs to a marker, its details offer **Show access point** to open that
marker, and **Move access point here** to put the marker on this spot.

Drag a marker to move it, or click **Remove** in its details. Escape
cancels placing one. **Show access points** hides or shows the markers, and
the legend under the plan lists them. A marker never changes the signal
heat maps: if you move or add an access point, measure the spots around it
again.

On Linux, measurements use the first connected managed Wi-Fi interface,
ignoring monitor, AP and P2P devices. If the link is disconnected or its
signal information is incomplete, the measurement reports an error instead
of saving an empty reading.

**Zoom and pan.** The plan first shows whole, fitted to the window's
width and height, so a tall plan doesn't run off the screen. To look
closer:

* the buttons in the plan's top-right corner zoom out, zoom in (up to
  800%) and go back to the whole plan (**Fit to view**); the number
  between them is the zoom, where 100% is the whole plan;
* hold Ctrl (⌘ on a Mac) and turn the mouse wheel, or pinch on a trackpad
  or touch screen, to zoom in or out where the pointer is. The wheel alone
  scrolls the page as usual;
* drag the plan to move around it. A drag never measures or selects a
  point; only a click that stays put does. Dragging an access point
  marker moves the marker instead;
* after clicking the plan (or tabbing to it), **+** and **-** zoom, **0**
  fits and the arrow keys move around.

Dots and their labels keep their size on screen at any zoom. The zoom is
not saved: it goes back to the whole plan when you pick another floor
plan or reload the page.

In mock mode, "Add sample points" fills the plan with synthetic points.

## Heat maps

![Heat maps](../images/heatmaps.png)

Tick the measurements you want to see. By default, signal strength uses a
0–100% scale; other measurements run from 0 to each map's maximum.

The **Speed** maps (download speed, upload speed and the fixed-rate UDP
tests) appear once at least one point has a speed reading. Until then a line
under the list says the survey measures signal only, with a link to
Settings. **Speed detail** picks what each speed map shows: speed in Mbps,
jitter (variation in delay), lost or received packets, or resent data
(retransmits).

**Signal-to-noise ratio** (RSSI minus the noise floor, in dB; 0–50 dB by
default, higher is better) uses only points with a noise reading. macOS and
Linux drivers that report noise in `iw dev <interface> survey dump` record it;
Windows does not, so the option is greyed out for surveys without noise.

Under **Colour scales** (folded away until you open it), turn on a fixed scale for a map and edit its
**Lower** and **Upper** values. Each map has independent bounds: download,
upload and the two fixed-rate (UDP) tests do not share ranges, even for the
same parameter. Signal strength has its own range too. The first time you
enable a fixed scale, it freezes that map's current automatic range. While a
field is empty or invalid, the last valid range stays active. Use identical ranges in your before and after
surveys to compare them. Ranges are saved with each survey.

Speed bounds use Mbps, jitter uses ms, packet values use counts, and
signal bounds use percent even when its legend shows dBm. The map, legend
and downloaded PNG all use the chosen range. Values outside it use the
endpoint colours; measurements are unchanged. Green represents higher
values, so lower jitter, packet loss and retransmits are better even though
they appear toward the red end. Turn off the fixed scale to restore automatic
scaling. Your saved bounds are retained while off, including across reloads;
turning it on again restores them rather than freezing a new automatic range.

**Colours and opacity** opens the colour stops for signal strength (0% =
-100 dBm, 100% = -40 dBm) and how much the overlay covers the floor plan at
the strongest and weakest signal. By default the map is red below 40%
(-76 dBm), yellow up to 55% (-67 dBm) and green from there; see
[Signal strength in percent and dBm](how-it-works.md#signal-strength-in-percent-and-dbm)
for why. **Reset to default** brings back these colours after you change
them.

**Show readings at points** puts each measurement's value on the spot where
it was taken. The units follow the map: percent or dBm for signal strength,
dB for signal-to-noise ratio, Mbps for speed, and so on. Each map labels its
own reading, so the numbers match its colours. The label sits on a translucent
version of the point's dot colour from the floor plan, at 50% opacity by
default. Under the switch, **Text size** makes the numbers smaller or larger,
**Background opacity** changes how much of the map shows through, and **Text
colour** sets the number's colour. Turn it off to keep the map clean;
downloaded PNGs include the labels when it is on.

![Readings at points](../images/heatmap-reading-labels.png)

**Radius** controls how far each point's influence reaches. It starts at an
automatic value based on how spread out your points are; drag it until
neighbouring spots merge into one surface.

Hover a map to enlarge or download it. Downloaded PNGs include the legend and
a caption with the floor plan name, point count and date. An enlarged map
zooms and pans like the floor plan: the buttons in its corner, Ctrl (⌘) +
wheel or a pinch, dragging, and **+** / **-** / **0**.

### Access point map

Below the heat maps, the **access point map** shows which access point the
device was connected to at each spot, and where it roamed from one to
another. It uses the BSSID each measurement was actually connected to, never
the strongest one nearby: several access points often broadcast the same
network name, and a device doesn't always use the closest one.

![Access point map](../images/ap-map.png)

**Layer** picks what it shows:

* **Signal strength**: the signal heat map with the access point markers.
* **Access point association**: each access point's area, lightly shaded in
  its colour, with lines between areas served by different access points.
* **Signal with association boundaries**: the signal heat map with those
  lines and the measurements on top.
* **Roaming events**: where the device changed access point, band or radio,
  numbered in the order measured, with the route you walked.
* **Access point locations**: the markers, and which access point each
  measurement used.

An area is the part of the plan nearest to measurements on that access
point, out to the heat map **Radius**. Further out there is no data, so
nothing is shaded. Where the nearest measurements are more than half the
radius away, the shading fades and the boundary is dashed: that line is an
estimate between measurements, not something measured. The dots are where
you actually measured; a hollow grey dot had no BSSID.

**Shading** sets how strongly the areas are coloured, and the switches show
or hide the boundaries, measurements, roaming events and markers. The
choices are saved with the survey, and the map downloads as a PNG like the
others.

A roaming event is drawn as an arrow from the last reading on the old access
point to the first on the new one. A round badge is a roam to another access
point; a square one is a band change (5 GHz to 2.4 GHz, say) or another radio
on the same access point. A BSSID counts as the same access point when a
marker lists it, when it has the same name under **Access point names**, or
when two unnamed BSSIDs differ only in their last or first byte, which
usually means two radios of one device. The event list below the map gives
each one's access points, signal before and after, band, channel and time,
and flags what deserves a look:

* **Late roam**: the signal was already weak (-76 dBm or below) before the
  device moved on. Seen often, the device holds on too long ("sticky
  client").
* **Ping-pong**: it went straight back to the access point it had just left,
  usually where two access points overlap a lot.
* **Long pause between readings**: the device may have reconnected rather
  than roamed.
* **Readings without a BSSID in between**: the exact spot is uncertain.

The **Access points** table lists each one with its colour, BSSIDs, network,
bands, channels, how many measurements used it (and what share of those with
a BSSID), the average, weakest and strongest signal, and its roaming events.
Click an access point's row to highlight its measurements: they get a dark
ring and everything else fades, on any layer, so you can see exactly which
spots it served. Click it again, or **Show all** above the map, to go back.
Untick an access point to leave it off the map. Until you name an access
point, it is shown by its BSSID. **Worth a look** sums up late roams,
ping-pongs, measurements connected to a distant access point while a marked
one was much closer, and weak spots.

Some systems don't report the BSSID: macOS only does when the app has
Location access, and some drivers hide it. Those measurements are counted as
having no BSSID and left out of the areas and the percentages. The app
never guesses which access point served them.

## Survey points

![Survey points](../images/points.png)

Every measurement in the survey. Sort by any column, show more columns
(signal in dBm, channel, Wi-Fi standard, coordinates, and more), filter,
switch points off, delete a selection, or export everything: **Export CSV**
for a spreadsheet, **Export JSON** for the whole survey (points and
settings) exactly as the app saves it. The
**Name** column shows each point's name (its id, such as `Point_3`, until
you name it; the id column is under **Columns**); click it to rename the
point, the same way as in its details. Each access point gets its own
colour in the **Access point** column and in a point's details (the same
colour as its marker and its area on the access point map), so points on the
same access point are easy to spot. The column shows the marker's name when
a marker lists the BSSID, else its name under **Access point names**, else
the BSSID; the CSV's `access_point` column has the name. The CSV has it in the `label` column. The
download and upload columns appear once a point has a speed reading.
Points with a scan of access points nearby add five CSV columns at the
end: `nearby_aps` (how many were seen), `nearby_same_network` (how many of
them belong to the point's network), `best_other_bssid` and
`best_other_rssi_dbm` (the strongest access point of the same network other
than the connected one: where the device could have roamed) and
`nearby_rssi_source` (`measured`, or `estimated` when the signal came as a
percentage); they are empty for points without a scan or whose scan failed.
A test that did not run shows as "—" (an empty cell in the CSV); a test
that ran and got nothing through shows as 0, a real dead spot. The table
shows 25 points a page: **Previous** and **Next** below it move between
pages, and filtering or sorting goes back to the first page.

## Report

![Report](../images/report.png)

The **Report** tab makes a survey report for the client, as a Word file or a
PDF. Fill in the form on the left; the preview on the right shows the report
exactly as it will print, and follows what you type.

* **Your company**: the company name and logo (PNG or JPEG, at most 512 KB)
  at the top of every report. They are entered once and kept for the whole
  app, in `data/report-profile.json`, not in a survey.
* **This survey**: client, site, address, survey date (the day of the last
  measurement until you pick one) and surveyor, saved with the survey.
* **Summary**, **Recommendations** and **Additional notes**: text with
  simple formatting. The toolbar above each box has bold, italic, underline,
  bulleted and numbered lists, and decrease or increase indent; **Ctrl+B**,
  **Ctrl+I** and **Ctrl+U** work too. In a list, **Tab** nests the item
  under the one before (up to six levels) and **Shift+Tab** brings it back.
  **Enter** starts a new paragraph or list item, **Shift+Enter** a new line
  in the same one. Pasting from Word, Outlook or a web page keeps
  paragraphs, lists (Word's too), bold, italic and underline, and drops
  everything else: fonts, sizes, colours, pictures and links (their text
  stays). The formatting is the same in the preview, the PDF and the Word
  file. Text typed in version 0.11.0, with lines starting with `- ` for
  bullets, shows as a bulleted list. **Suggest from the findings** adds
  recommendations for what the survey found (weak spots, late roams,
  ping-pongs, measurements without a BSSID) for you to edit. Sections left
  empty are left out of the report.
* **What the report covers**: report on part of the survey, for example
  one access point, one band or the weak spots only. Pick values in any of
  **Network**, **Access point**, **Band**, **Channel**, **Channel width**
  (including **Not reported**: Windows doesn't report the width) and
  **BSSID**, or type a **Signal** range in dBm. Within a group any picked
  value matches; across groups a measurement must match every group with
  values picked. The numbers next to each value count the measurements
  connected to it. The BSSID list also has the radios of your networks that
  were only heard in the [scans of access points nearby](#settings), for
  their coverage maps. **Survey mode** chooses normal roaming or a locked
  access point; measurements don't record a lock yet, so they are all
  normal roaming. The panel says how many measurements match, and
  **Clear** brings them all back. Every figure, map, table, finding and
  suggested recommendation is then made from the matching measurements
  only; roaming events are still found over the whole survey, so leaving
  measurements out never invents a roam. The cover and the summary state
  what the report covers ("12 of 66 measurements (Band: 5 GHz)"), and the
  file name ends with the filter (`…-wifi-survey-report-5GHz.docx`). The
  survey itself keeps every measurement. To make one report per band or
  per access point, pick it, download, then pick the next.
* **Maps and sections**: switch each map off or on: the **signal heat
  map**, the **access point locations map**, the **access point association
  map** and the **roaming map and table**. Two more sections are off to
  start with:
  * **Coverage map per access point**: one heat map per access point (those
    the filter picks, or every one the measurements connected to; at most
    12), so several can be compared in one report. Each shows that access
    point's signal where it was heard: the connected reading where the
    device was on it, else the scan of access points nearby taken with the
    measurement. Measurements that didn't hear it, or have no scan, are left
    off its map, and the report says how many of each.
  * **Link rates and throughput**: by access point, BSSID and band, the
    channel width, the negotiated send and receive link rates the system
    reported, and the download and upload speed actually measured with
    iperf3, each as average (lowest–highest). The link rate is what the
    connection could carry, not what got through. A value no measurement
    recorded says "not recorded". The receive rate is recorded from 0.12,
    on Windows and Linux.
* **Include detailed measurements**: on by default. Switch it off to leave
  the table of every measurement out of the report (the preview, the PDF
  and the Word file); the maps, figures and findings are the same either
  way, and the measurements stay in the survey.

The filter and these switches are saved with the survey.

The report has a cover page (logo, company, client, site, date, surveyor),
then:

1. **Summary**: your summary, the measurement count, average, weakest and
   strongest signal, how many spots are good (-67 dBm or better) and weak
   (below -76 dBm), access points, roams and band changes, and the findings
   from the [access point map](#access-point-map).
2. **Signal coverage**: the signal heat map with the access points.
3. **Access points**: where they are, and a table with each one's model,
   network (SSID), BSSIDs, bands, channels, measurements, signal and roaming
   events, plus the notes on the markers.
4. **Access point association and roaming**: the association areas and
   boundaries, the roaming events map, and a table of every roaming event.
5. **Coverage by access point** and **Link rates and throughput**, if
   switched on.
6. **Measurements**: every measurement in use, in the order taken, with its
   signal, access point, network, band, channel, channel width and link
   rates where recorded, and speed if measured (unless **Include detailed
   measurements** is off).
7. **Recommendations** and **Additional notes**.

The maps always show every access point, whatever is hidden on the Heat maps
tab, and use the heat maps' radius and colours. Switched-off points are left
out.

**Download Word (.docx)** saves the report for Word, LibreOffice or Google
Docs, where you can still edit it; pages are numbered in the footer.
**Print or save as PDF** opens the print dialog for the preview: choose
**Save as PDF** (or **Microsoft Print to PDF** on Windows) as the printer.

