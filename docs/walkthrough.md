# Five-minute Loom walkthrough

Open the hosted app and the repository before recording. Keep a terminal on the backend test result. Use the following Markdown sections as speaking notes. The timestamps total five minutes, including clicks. On Loom Starter, let the timer reach 5:00. Play the recording once and check that a signed-out reviewer can open its share link.

## 0:00–0:40 · Start with the driver’s decision

Show the example. “A driver leaving Chicago with 32,000 pounds of cargo has three routes to Indianapolis. The shortest option is I-65. The planner recommends the western route, which takes about 41 minutes longer and avoids 75 High-risk miles in this scenario.”

Point out the Example trip label. Explain that the truck routes are real road geometries and the weather is illustrative, chosen so the tradeoff is reproducible.

## 0:40–1:30 · Follow a checkpoint

Select I-65. Click an orange checkpoint and read its mile, arrival time and risk. Open the full checkpoint table to show the wind in mph and rain and snowfall in inches per hour. Explain why the forecast at the driver’s expected arrival can differ from the weather when the driver leaves Chicago.

Show the route exposure bar. Explain that a segment takes the higher risk of its bounding checkpoints, and that the final partial segment contributes only its actual length.

## 1:30–2:10 · Inspect the forecast corridor

Move the slider forward 12 hours and then to 48. Toggle the weather layer off and back on. The roads stay selected and the checkpoint readings stay tied to arrival. Explain that the corridor samples are already in the response and scrubbing updates a small map texture. If showing DevTools, filter Network to Fetch/XHR and demonstrate one scrub with no additional requests.

## 2:10–3:00 · Run a live trip

Open **Plan a trip**. Use Chicago and Indianapolis, a departure about one hour from now, and 25-mile spacing. Demonstrate the place suggestions by reselecting one endpoint. Choose 40,001 lb, click **Compare live routes**, and inspect one returned checkpoint. Describe the actual weather on screen. On a calm day the eligible routes can tie on weather, making travel time decisive.

Rehearse this segment after the production TomTom key is active. A provider error is visible in the app and the previous result stays available. Use the real result in the recording.

## 3:00–4:00 · Explain one design decision in code

Open `backend/routing/domain.py`. Walk through the strict load comparisons. A reading of 45 mph at exactly 30,000 lb remains Severe. One pound more changes it to No Travel. Point out the cutoff for heavy loads at 35 mph.

Show the ranking tuple. Severe miles come first, High miles second, average risk third and trip duration fourth. An option with missing coverage is ineligible, and the interface can show “No eligible route.”

## 4:00–5:00 · Show evidence and limits

Open `backend/tests/test_domain.py` and the CI result. Show the boundary test you just described and the checkpoint test that crosses midnight. Mention the browser test that exercises every slider position and observes outbound requests.

Close on the live app. Explain the practical limits: forecasts are sampled, trip estimates depend on routing data, and a provider may return fewer than three distinct truck paths. Show the README’s local setup so a reviewer can reproduce the result.

## Submission links

- Code: [GitHub repository](https://github.com/dani-nawaz/weather-aware-truck-routing)
- Hosted app: [Haulcast](https://haulcast-route-planner.vercel.app)
- Loom: add the share link after recording your narration.
