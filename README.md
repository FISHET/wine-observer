# wine-observer

A visualiser for wine exploration.

## Syncing from CellarTracker

1. `npm install`
2. `cp .env.local.example .env.local` and fill it in.
3. `npm run sync`

This writes `data/cellar.csv` (git-ignored). The response is decoded from latin-1
so accents survive, and the password is never logged.

### Credentials

`CT_USER` is your CellarTracker **username, not your email address** — the handle
in your profile URL, `cellartracker.com/list.asp?Table=List&User=<this bit>`.

Special characters in the password need no quoting or escaping.

The export endpoint is unhelpful when authentication fails: it answers
`200 OK` with the plain-text body `You are currently not logged into CellarTracker.`
for a wrong username, a wrong password *and* no credentials at all. There is no
way to tell those apart from the response, so check the pair by signing in at
cellartracker.com in a private window before debugging anything else.

`.env.local` is read by `src/env.ts` rather than Node's `--env-file`, which
truncates a value at the first `#` even with no whitespace before it. A password
of `abc#def` silently became `abc`, which then looks exactly like a wrong
password. Don't swap the loader back without reading that file.

| Command | What it does |
|---|---|
| `npm run sync` | The `List` table → `data/cellar.csv` |
| `npm run sync -- --table Notes` | Tasting notes → `data/notes.csv` |
| `npm run sync -- --table Consumed` | Bottles consumed → `data/consumed.csv` |
| `npm run sync -- --force` | Sync even if the file is under an hour old |
| `npm run dev` | Vite dev server at http://localhost:5173 |
| `npm run build` | Production build into `dist/` |
| `npm start` | The standalone server: built app, API and nightly sync, on port 8080 |
| `npm test` | Unit tests |
| `npm run typecheck` | `tsc --noEmit` |

Tables available: `List`, `Inventory`, `Notes`, `Purchase`, `Pending`, `Consumed`.

GitHub Actions (`.github/workflows/ci.yml`) runs the typecheck, tests and
build on pull requests to `main`, and again on `main` once one is merged. It
keeps `dist/` as a run artefact for 14 days, and it builds the Docker image.
On a pull request the image is only built; on `main` it is pushed to
`ghcr.io/fishet/wine-observer`, tagged `latest` and `sha-<short sha>`.

## The app

| Page | What it shows |
|---|---|
| `/` | Links to the other pages |
| `/cellar` | A sortable table of every wine in stock (the `List` table) |
| `/consumed` | Every wine drunk or tasted, one line per wine and vintage, from CellarTracker and Vivino |
| `/scores` | Every tasting, one line each, with its score and note, from CellarTracker and Vivino |

Click any column heading to sort; click again to reverse it. Blanks always sort
last, and NV wines sort apart from vintages rather than as the year 1001.

Each page loads from a small API (`src/api.ts`) rather than bundling the CSV,
so it builds without one. Before the first sync it says so; hit **Sync** in the
header. **Sync** on `/consumed` or `/scores` pulls `Consumed`, `Notes` and `Purchase` (only for
producers: `Consumed` has no Producer column). A table
synced within the last hour is skipped unless you choose **Sync anyway**,
because CellarTracker ask that the export isn't hammered.

### What counts as consumed

Every CellarTracker check-in: each bottle in `Consumed`, and each tasting note
with no bottle behind it (a tasting, a bottle out). A note is paired with its
bottle by CellarTracker's own link (`iNote`), or failing that, a bottle of the
same wine (`iWine`) drunk on the day or up to three days before the note, so a
note written up the next morning doesn't count as a second bottle.

Check-ins are then grouped into one line per wine and vintage, with a
**Bottles** count.

### What counts as a tasting

`/scores` doesn't group by wine, because a wine tasted several times as it
matures gets a different note and score each time. A tasting is a CellarTracker
note, or a Vivino check-in with a rating or a review. A bare Vivino check-in
only says the wine was drunk, so it counts on `/consumed` but isn't listed here.

A tasting logged in both apps shows as two lines, one per app. Vivino rarely
dates a check-in, so there's no safe way to tell which CellarTracker note it
pairs with. Both lines share the wine's description, though: a Vivino tasting
of a wine CellarTracker knows is described as CellarTracker describes it.

### Vivino

Vivino has no API, so its history is a one-off load. In Vivino, export your
data and save the full wine list as **`data/vivino.csv`**. It's git-ignored,
it's mounted into the container, and it's re-read on each page load, so a newer
export just replaces it. Every row is a check-in, rated or not.

- **Wishlist.** Vivino's full wine list also includes wishlisted wines, and
  there's no export of just the wines drunk. Save the wishlist export as
  **`data/wishlisted.csv`** too. A row that's on the wishlist and has no rating
  and no review is dropped. A rated or reviewed row is kept, because that was a
  real tasting. Each wishlist entry drops at most one row. Rows are matched by
  Vivino's wine link, or by winery, name and vintage when the link is missing.
  Without the file nothing is dropped, and `/consumed` says so.

- **Matching.** Vivino has no CellarTracker id, so a Vivino wine joins a
  CellarTracker line only when the vintages agree and the names match both ways
  round (`src/match.ts`). A generic "Châteauneuf-du-Pape Rouge" won't claim a
  specific cuvée. A blank Vivino vintage only matches an NV wine, because Vivino
  leaves the vintage blank both for NV and for "not recorded". Doubtful pairs are
  left as two lines rather than risk hiding a wine.
- **Counting.** Where both apps have a wine, **Bottles** is the larger of the two
  counts, not the sum, on the basis that a bottle was usually logged in both.
  Hover the count to see each app's figure.
- **Scores.** Vivino rates out of 5. Ratings are converted to the 100-point scale
  as **50 + 10 × stars** (4.0 → 90, 3.5 → 85), which matched the CellarTracker
  scores closely on wines rated in both. Doubling (× 20) read about six points
  low. Hover a Vivino score on `/scores` to see the stars.
- **Grapes.** Vivino has no grape field, only a "Regional wine style" such as
  "French Champagne". **`data/grape-styles.json`** maps each style to the grape
  CellarTracker would use (`"French Champagne": "Champagne Blend"`). It's
  hand-maintained and committed, and it's re-read on each page load. A style that
  isn't in it is shown as it is, and the consumed page lists the ones still to
  map. Hover a grape to see the style it came from. The mapping works by style,
  not by wine, so a Blanc de Blancs Champagne still shows as Champagne Blend. Where
  CellarTracker also has the wine, its own grape wins.

### Regions

The two apps record regions at different depths. CellarTracker gives a region,
a sub-region and an appellation ("Rhône", "Southern Rhône",
"Châteauneuf-du-Pape"). Vivino gives one name, usually the appellation.
**`data/regions.json`** maps any of those names to the region a wine should
count under, such as `"Châteauneuf-du-Pape": "Southern Rhône"`. It's
hand-maintained and committed, and it's re-read on each page load. Each wine is
looked up by its most specific name first: the appellation, then the
sub-region, then the region. A wine that isn't covered keeps its region as
recorded, and `/consumed` lists those regions, most drunk first.

The grouping is used everywhere a region appears. The home page cards use it,
and so does the **Region** column on `/cellar`, `/consumed` and `/scores`.
Hover a region to see what was recorded. Each table also has an
**Appellation** column: the most specific name recorded, which is the
appellation, else the sub-region, else the region. So Vieux Télégraphe reads
"Southern Rhône" and "Châteauneuf-du-Pape" whichever app it came from.

### Settings

**`data/settings.json`** holds the options you can change without touching the
code. It's committed, and it's re-read on each page load, so an edit shows on
the next refresh, with no restart. Any option it leaves out takes its default.
An option the app doesn't know is reported as an error, so a typo doesn't
quietly do nothing.

| Setting | Default | What it does |
|---|---|---|
| `ratings.minWines` | 10 | The fewest scored wines a style, region or grape needs before the home page's Ratings card ranks it. |

The Ratings card averages each wine's tastings first, so a wine tasted several
times counts once, both towards the threshold and in the average.

### Racks and fridges

CellarTracker doesn't know where bottles are, so the app keeps that in
**`data/storage.json`**. Unlike the other JSON files, the app writes it: it's
git-ignored, never baked into the image, and lives in the mounted `data/`
folder, so it survives container updates. Back it up with the CSVs.

- **Racks** have an id, a name, a size (columns by positions) and optional
  column labels ("France 1"). Add or edit them on the Cellar page; saving
  calls `PUT /api/storage/racks/:id`.
- **Placements** are one per bottle: `{ "wineId": "<iWine>", "rack": "rack-a",
  "column": 2, "position": 5 }`. Position 1 is the bottom of a column. No two
  bottles share a slot, and a rack can't shrink past a bottle.
- **Fridges** have shelves, numbered from the top. A shelf is a bin, not a row
  of slots: it has a capacity (bottles as packed, since bottle shape decides
  how many fit), an optional label, and optionally a temperature zone. A fridge
  has up to 4 zones, each with an optional temperature in °C, and an optional
  humidity %. Saving calls `PUT /api/storage/fridges/:id`.
- **Fridge placements** are one per bottle too, but name only the shelf:
  `{ "wineId": "<iWine>", "fridge": "fridge-left", "shelf": 2 }`. A shelf can't
  hold more than its capacity, and a shelf with bottles on it can't be removed
  or cut below them.
- **Moving a bottle** between rack slots and fridge shelves, on one card or
  across cards: drag it, or click it and then click where it should go (this
  works on a touch screen too; Esc, or a click anywhere else, cancels). An empty
  rack slot takes the bottle, and a filled one swaps. On a fridge, a free space,
  or anywhere on the shelf, takes it if the shelf has room; dropping onto a
  bottle there swaps the two. Both call `POST /api/storage/move` with
  `{ from, to }`, each a place: `{ "kind": "rack", "rack", "column", "position" }`
  or `{ "kind": "fridge", "fridge", "shelf", "wineId"? }`, where `wineId` picks
  out one bottle on the shelf. Bond takes no part: wine doesn't move in or out
  of bond this way. (`POST /api/storage/racks/:id/move` still works for moves
  within one rack.)
- Every change to storage is checked as a whole before it's written, with the
  same rules as when the file is read, so no edit can save a doubled-up slot or
  an over-full shelf.
- **Bond accounts** (L&W, BBR, The Wine Society) have just a name: no shelves,
  slots or capacity. A bottle in bond is `{ "wineId": "<iWine>", "bond":
  "bond-lw" }`, plus `"case": "<id>"` while it's still in a case: the bottles of
  a case share the id. The card draws each case as one block in the wine's
  colour, with its bottle count. A case holds 3, 6 or 12 bottles (the file is
  refused otherwise), and is drawn three bottles wide and as many rows of three
  deep as it holds: 3 is one row, 6 two, 12 four. Mixed sizes are packed into
  columns as deep as the section's biggest case, each case going into the first
  column with room, so two 6s and a 12 make [6 over 6][12] rather than leaving
  space under the 6s. The card has two sections, laid out
  alike and side by side: Held and En primeur, each half the card, both always
  shown ("None" when empty). In each, the cases come first, then the odd
  bottles, as many to a row as fit, never sharing a row. Each section is a
  grid of case-width columns, and the bottles span all of them, so a row of
  bottles is always three per case: 2 cases over 6, 3 over 9. Names are
  in the pop-up, which gives a case's value as the whole case with the
  bottle's in brackets ("Value: £448 (£75 a bottle)"), and where **Split into 6 bottles** (once it has arrived: not
  while en primeur) turns a case into odd bottles
  (`POST /api/storage/bonds/:id/cases/:caseId/split`). Clearing a drunk bottle
  takes an odd one before breaking into a case. Saving an account calls
  `PUT /api/storage/bonds/:id`.
- **En primeur:** a wine in a bond account can be marked en primeur, listed as
  `{ "bond": "bond-lw", "wineId": "<iWine>", "expected": "Spring 2027" }` in
  `enPrimeur` (`expected` is free text, or null when not known). The card
  shows these in their own section above the bottles held, one row per wine:
  its cases and bottles, and "Expected …" once a date is set. Clicking one
  opens the pop-up, with **Add date** (or **Change date**) and **Arrived**,
  which removes the mark and leaves the bottles as ordinary ones in the
  account. The calls are
  `PUT` (set or change the release) and `DELETE` (arrived) on
  `/api/storage/bonds/:id/en-primeur/:wineId`.
- **Show in bond**, under the Sync button, is off by default, so the page shows
  what's in the house. Off, it hides the bond cards and the table rows for
  wines with every bottle in bond. Wines partly in the house, or not placed
  anywhere yet, stay. The label gives the bond total and how much is en
  primeur, and the choice is remembered in the browser.
- **The wine pop-up.** Clicking a bottle on any card, or a row in the table,
  opens a pop-up with the wine's style (its colour circle) and country flag,
  then producer, wine and vintage (with a size tag for anything but 75cl),
  grape, drinking window and value (per bottle). From a bottle it also says where that bottle is, and offers **Move
  this bottle** (which picks it up, as a click used to) and, for a drunk one,
  **Clear this slot**. Dragging still moves straight away. Esc, ×, or a click
  outside closes it. A table row stays highlighted while its pop-up is open.
- **Unassigned** bottles are in stock but have no place: a wine's stock less
  its placements, where placements in bond first use up bottles on order. A
  card lists them, below all the other cards, only when there are some, with
  a size tag on any bottle that isn't 75cl ("1.5L"). When more turn up than
  the browser has seen before, a notice at the top names them, with **Show
  them** to scroll to the card. That, or closing the notice, marks them seen. Drag or click one into a rack slot or onto a fridge shelf like any
  other bottle: `POST /api/storage/move` with `{ "from": { "kind":
  "unassigned", "wineId": "<iWine>" }, "to": … }`. Dropping it on a bottle swaps
  them, and the displaced one becomes unassigned. The server refuses a wine
  with nothing left to place.
- **Drunk bottles still placed.** When a placed wine leaves CellarTracker's
  stock, the Cellar page checks the Consumed table (synced with the consumed
  page, and nightly). If it's there, the bottle shows as **drunk**: its colour
  washed out, with a tick, and the date in its tooltip. If not, it's
  **missing**, hatched, worth checking in CellarTracker. Nothing is cleared
  automatically. A notice lists them with **Clear** (and **Clear all drunk**
  when there are several), and clicking the bottle itself offers **Clear this
  slot**. That's the way when only some of a wine's bottles have gone, since
  the app can't know which slot was emptied. Clearing calls
  `POST /api/storage/remove` with `{ places: [...] }`. A bond account's last
  bottle of a wine takes its en primeur mark with it.
- The "more placed than held" check counts bottles on order as well as in
  stock, since en primeur wine sits in bond before it arrives.
- Racks, fridges and bond accounts share one set of ids.
- The Cellar page draws each rack as a grid and each fridge shelf by shelf,
  coloured by style, and the table gains a **Location** column ("Wine rack ·
  France 1 · pos 3" or "Left fridge · Showpieces", with "+2" when more bottles
  of the wine are placed).
- If a wine has more bottles placed than CellarTracker has in stock (one drunk,
  but not yet taken off the rack here), the Cellar page says so.

## Running on the home server

`compose.yaml` runs the standalone server (`src/server.ts`), which serves the
built app and the API and runs the nightly sync, all in one Node process.

The server needs only the image, no checkout. CI publishes it to GitHub
Container Registry on every merge to `main`. The image carries the committed
`data/*.json` (regions, grape styles, settings) in `/app/defaults`, so the
server's folder holds just the credentials and the CSVs:

```
wine-observer/
  .env.local            CT_USER and CT_PASSWORD, as in .env.local.example
  data/
    vivino.csv          copied across by hand, as is wishlisted.csv
    cellar.csv …        written by the sync
```

```sh
docker login ghcr.io -u <github user>   # once; see below
docker run -d --name cellar --restart unless-stopped \
  -p 8080:8080 -e TZ=Europe/London \
  -v "$PWD/data:/app/data" \
  --env-file .env.local \
  ghcr.io/fishet/wine-observer:latest
docker logs -f cellar
```

To update: `docker pull ghcr.io/fishet/wine-observer:latest`, then
`docker rm -f cellar` and the same `docker run`. To run a specific build, use
its `sha-<short sha>` tag instead of `latest`.

- **The JSON comes from the image.** A `regions.json`, `grape-styles.json` or
  `settings.json` placed in the server's `data/` replaces the built-in copy
  whole (nothing is merged), and it then stops picking up changes from new
  images. So leave them out unless you mean to override.
- **Logging in:** the package is private by default. Create a classic personal
  access token with only `read:packages` and use it as the password. Making
  the package public on GitHub removes this step. The image holds no secrets:
  the credentials come from `.env.local` at run time.
- **Locally**, `docker compose up -d --build` builds and runs the same image
  against the checkout's `data/`.

Then open `http://<server>:8080` from the LAN. There is no login, so don't
expose the port beyond the LAN.

- **`.env.local` is passed with `--env-file`, not mounted.** A bind mount
  (`-v`, and even `--mount` on Docker Desktop) silently creates an empty
  *directory* when the file is missing. `--env-file` is read by the docker CLI,
  so a missing file stops the run with an error and nothing is created.
  Docker takes each value literally: `#` is kept, but so are quotes, so don't
  quote values. (`compose.yaml` still mounts it; if a directory ever turns up
  there, the log says `.env.local is a directory, not a file` at startup.)
- **`data/` must be writable by uid 1000**, the container's node user, because
  the sync writes the CSVs there: `chown -R 1000:1000 data` if need be.

### The nightly sync

At `NIGHTLY_SYNC_AT` (default `03:00`, local time per `TZ`) the server syncs the
`List`, `Notes`, `Consumed` and `Purchase` tables:

- A table already **synced since midnight** is skipped, so a manual sync that
  evening counts for the night. The hourly limit still applies too.
- If a table fails, the whole run is **retried once an hour later**, and the page
  shows a warning until the next good run or a manual sync.
- If the server starts after the run time (a reboot, say), it **catches up
  straight away**. Tables synced that day are skipped, so restarts cost nothing.
- The button and the nightly job share one lock per table, so they never fetch
  the same table twice at once.
- `NIGHTLY_SYNC_AT=off` turns it off. Under `npm run dev` there is no nightly
  sync at all.

Without `TZ`, the container would run on UTC and 03:00 would mean 04:00 BST.
The image sets `TZ=Europe/London`.

## Credits

- The close icon on notices (`src/ui/assets/cancel.svg`) is from [SVG Repo](https://www.svgrepo.com/), under CC0, so no attribution is required.
