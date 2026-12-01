# Brewing Bad: Hobbs Café Replay

**▶ Play it online:** https://smritis21.github.io/Brewing-Bad/

A pixel-art replay game for the generative-agent runs in **Agentic LLM Assignment 4**. It replays the saved
simulations step by step. You can watch Bernard Lowe (café manager), Dolores Abernathy and Maeve Millay (baristas)
wake up, walk to Hobbs Café, work and talk. Every line of dialogue is the exact text saved in the run.

Nothing in a replay calls a language model. The game only reads files that were converted from the assignment ZIP.

---

## 1. Start it on Windows

**Requirements:** a current version of Edge, Chrome or Firefox. Nothing else is needed to play, and the converted data is already included.

1. Unzip `cafe_replay_game.zip` anywhere, for example `Documents\cafe_replay_game`.
2. Double-click **`Start Cafe Replay.bat`**, or double-click **`index.html`**.

The game runs from local files and needs no server or internet connection. The data files are plain JavaScript,
so browsers allow them on `file://` pages.

If an unusual browser or policy blocks local files, double-click **`Start Cafe Replay (local server).bat`**.
It needs Python 3 and serves the folder at <http://127.0.0.1:8765>. Close the black window to stop it.

### Rebuilding the data (optional)

The `data/` folder was generated from `Agentic_LLM_Assignment_4_Final_Nov2026.zip`. To rebuild it, for example after
adding a run, install Python 3.8 or later from python.org and tick *Add python.exe to PATH*. Then do one of the following:

* drag the assignment ZIP onto **`Convert runs.bat`**, or
* in PowerShell, inside this folder:

```powershell
python converter\convert_runs.py "..\Agentic_LLM_Assignment_4_Final_Nov2026.zip"
```

The converter reads the ZIP directly and never extracts or modifies it. It uses only the Python standard library
and takes a few seconds. It prints one line per run and writes `data/conversion_report.json`.

---

## 2. Choosing a run and using the controls

Click **▤ Choose run** to pick one of the eight recorded runs. Each card shows the exercise, model, condition,
recorded period, number of steps and number of conversations. **Every run is a separate timeline.** Switching runs
resets playback to the run's first step, and runs are never joined together.

| Control | What it does |
|---|---|
| ▶ / ❚❚ (Space) | Play / pause |
| ↺ (Home) | Restart; **End** jumps to the last recorded step |
| Timeline | Drag to scrub. Orange bars are conversations, the hatched block is the unrecorded sleep gap and the green tick is 08:00 |
| ◀ talk / talk ▶ (`[` `]`) | Previous / next conversation |
| ⏮ evt / evt ⏭ (`,` `.`) | Previous / next event of the types switched on in History |
| ← → | ±1 simulated minute (Shift: ±10 min) |
| Speed (`-` `=`) | 1×, 2×, 5×, 10×, 30×, 60×, 120×, 300×, 600× |
| Condensed (C) | Fast-forwards quiet stretches (see §4) |
| Café / Town (V), Follow (F), − + (Z X), mouse wheel, drag | Camera |
| Click a character, or 1 2 3 | Open the Character panel for Bernard / Dolores / Maeve |
| ⚙ Display | Expressions on/off (E), recorded emoji, recorded path trail, speech bubbles, reduced motion, larger text |
| ? Legend & keys | Explains recorded, inferred and unavailable elements |

**Side panel**

* **Conversation**: the current or most recent conversation, with every line, the speaker and the line playing now.
  Click a line to jump to it. Below the lines is each agent's saved summary of the conversation and its valence rating.
* **History**: a list of every event in time order: conversations, activity changes, thoughts, perceptions, server
  sessions, the unrecorded gap, staging and the end of the run. You can filter and search it. Earlier items stay
  in the list. Click an item to jump there.
* **Character**: the recorded activity, target object, emoji, tile, conversation partner, recent memories with
  valence, saved daily plan, personality fields and agent settings. It also shows the pose and face drawn on screen and why each was chosen.
* **Run info**: the run folder, model, condition, recorded interval, final checkpoint, server sessions taken from the
  logs (failed calls and how each session ended), gaps, memory-only chats and the sources of the metadata.

When playback reaches the last saved step, it stops and an **End of recorded run** card appears.

Accessibility: every playback action has a keyboard shortcut, and focus outlines are visible. Dialogue is announced to screen readers
at speeds up to 10×. The game follows the system *reduced motion* setting, which you can override in ⚙ Display.
There is also a larger-text option.

---

## 3. What data each replay uses

All paths are inside the assignment ZIP under `assignment4/`.

| Run (ID) | Exercise · condition | Text model | Recorded period (13 Feb 2023, simulated) | Steps | Conversations | Server sessions (steps) |
|---|---|---|---|---|---|---|
| `ex1_repeat_v1` | Ex 1 · Bernard v1, trait adjectives | qwen3.5:9b | 00:00:00 – 10:29:50 | 1266 | 7 | 4: 0→594, 595→725 (1 failed call), 726 (no step), 726→1265 |
| `ex1_repeat_v2` | Ex 1 · Bernard v2, habitual behaviour | qwen3.5:9b | 00:00:00 – 10:29:50 | 1266 | 10 | 1: 0→1265 |
| `ex1_repeat_v3` | Ex 1 · Bernard v3, example dialogue | qwen3.5:9b | 00:00:00 – 10:29:50 | 1266 | 9 | 2: 0→588, 589→1265 |
| `ex2_v1_fixed_qwen` | Ex 2 · Model A | qwen3.5:9b | 00:00:00 – 10:29:50 | 1266 | 8 | 3 |
| `ex2_v1_fixed_openai` | Ex 2 · Model B (also the Ex 4 baseline) | gpt-4o-mini | 00:00:00 – 10:29:50 | 1266 | 17 + 1 memory-only | 3 |
| `ex3_negbias_gpt4o_mini_run1` | Ex 3 · negativity bias on Dolores | gpt-4o-mini | 00:00:00 – 13:59:50 | 2526 | 32 | 3 |
| `ex3_negbias_qwen25_new` | Ex 3 · exploratory appendix run | qwen25-capped (qwen2.5:7b) | 00:00:00 – 12:54:00 | 2131 | 18 | 3, with 26 failed calls; the log ends without a stop message |
| `ex4_v1_openai_planning` | Ex 4 · revised planning prompt | gpt-4o-mini | 00:00:00 – 08:29:50 | 546 | 4 | 1 |

For each run the converter reads:

* `simulation/<run>/movement/<step>.json` for every step. This gives each agent's **tile**, **activity
  description and target address**, **emoji** and **conversation** (an array of `[speaker, text]`) for that
  10-second step. It is the main source for the replay.
* `simulation/<run>/personas/<agent>/bootstrap_memory/associative_memory/nodes.json`: the events, thoughts and
  chats with creation time, **valence** and poignancy, the daily-plan thought, and the transcript stored with each chat memory.
* `simulation/<run>/personas/<agent>/bootstrap_memory/scratch.json`: the personality fields (`innate`, `learned`)
  and agent settings (`valence_w`, `negativity_bias`, `asymetric_encoding`).
* `simulation/<run>/reverie/meta.json`: the final checkpoint.
* The run's `run.jsonl` server logs under `logs/`, `logs_negbias/`, `logs_ex4/` or the appendix: session start and
  end steps, successful and failed model calls, retries, and how each session ended. The converter streams these files, so large logs are fine.
* The tile map `maze/the_spiral/matrix/` (140 × 100 tiles): walls, buildings, rooms and object cells.
* Exercise labels, models and conditions come from `converter/run_catalogue.json`. That file copies them from the launchers,
  `SUBMISSION_README.md`, `experiments/ex1_repeat/` and the report, and lists its sources for each run.

Checks done during conversion: every step file from 0 to the last step exists, and both participants' copies of a conversation are merged. Each
conversation is matched to the chat memories that contain exactly the same lines. 209 of the 210 chat memories match;
the exception is described in §6.

---

## 4. Recorded, inferred and unavailable

The interface marks information with **RECORDED** (green), **INFERRED** (amber) and **UNAVAILABLE** (grey) tags.

### Recorded: read directly from the saved run
* Each agent's tile at every 10-second step, and therefore where they are and which room they are in.
* Activity text, target object/address and emoji. Who an agent is talking to (`@ <persona> Name`).
* The **exact words and speaker of every conversation line**, and the steps during which the conversation is shown.
* Memories (events, thoughts, chats) with their creation times and the model's valence and poignancy ratings,
  and whether asymmetric encoding expanded a description.
* Daily plans, personality fields, agent settings, server sessions, failed calls and how each session ended.

### Inferred: visual decisions
* **Walking** between recorded tiles. Agents move at most one tile per step in all runs (checked), so movement is
  interpolated in a straight line between adjacent tiles. Facing comes from the direction of movement, or from the
  partner's position during a conversation.
* **Line-by-line timing inside a conversation.** The simulator stores a whole conversation as one block that stays
  attached to both agents while they chat, for example 09:36:50–09:38:50. Per-line timestamps do not exist. The game
  shows the conversation from its first to its last recorded step and gives each line a share of that span in
  proportion to its length. In 208 of the 209 matched chat memories, the memory is created 10 seconds after the block
first appears; in the remaining one, it is created 40 seconds after. This confirms where each conversation sits on the timeline.
* **Poses** (walk, sit, work, brew, talk, sleep) are chosen from the target object, for example *cafe customer
  seating* → sit, *cooking area* → brew, and *bed* plus "sleep" in the activity → sleep.
* **Facial expressions** come only from valence ratings: ≥ +3 smile, −1 to −4 concerned, ≤ −5 furrowed brows
  (with crossed arms), otherwise neutral. During a conversation the agent's own saved rating of that conversation is used. Otherwise
  the latest rated memory from the previous 15 simulated minutes is used. With no rated memory the face is neutral. Faces are
  **never** derived from personality text; an automated test checks this. A valence rating is generated by the model
  and is evidence, not a measured emotion. The Character panel shows the rating behind the current face, and
  E turns faces off.
* When two agents share a tile they are drawn 4 px apart so both stay visible.
* **Art**: textures, furniture artwork (counter, espresso machine, pastry case, tables), café decorations, wall
  pictures, windows, doors and the awning. Room and object positions come from the map. The art is original and generated in code,
  with no image files and no copied game assets.
* **Doors** open when a recorded position is within one tile of a doorway. The doorway cells are found from the map.
* **The café opening.** No door-opening event is recorded. The saved daily plans say work starts at 08:00, so the
  café sign changes from SHUT to OPEN at 08:00. A banner and a history entry label this as **visual staging**.
* Night tint by the simulated clock.

### Unavailable: not in the data
* Per-line timestamps inside conversations (see above).
* **00:00:20 – 06:59:30.** In every run the server skipped the agents' sleep and wrote no step files for this period.
  The replay announces the gap and jumps across it, and the timeline shows it hatched. Nothing is drawn as happening during it.
* Anything after a run's last saved step. For the Qwen 2.5 run the final checkpoint is 12:54:10, but the last
  completed step is 12:54:00 and the log stops mid-call.
* Customers: the scenario has only the three agents, so no customers are shown.
* Positions finer than one tile.

There is **no fictional demo mode**. Everything shown in the scene comes from a recorded run.

---

## 5. Playback speed: literal and condensed

Playback is measured in recorded steps. One step is 10 simulated seconds.

* **Literal speeds** are exact multiples of simulated time. At **1×**, 10 simulated seconds take 10 real seconds.
  At **2×**, six simulated hours take three real hours. At 60×, one real second is one simulated minute. The footer shows how long the run, and the remainder from the current point, take at the chosen speed.
  The playback clock uses real elapsed time, so literal speeds stay correct even on a slow computer.
* **Condensed** is a separate storytelling option. Any stretch of at least one simulated minute in which nobody moves,
  talks or changes activity is played in at most 1.5 real seconds. Everything else plays at the chosen literal speed.
  Conversations are never sped up, and the order of events is unchanged. A ⏩ CONDENSED badge shows while a quiet stretch
  is being shortened.
* The unrecorded sleep gap is always crossed in the time of one step, because no data exists for it.

---

## 6. Known limitations and data notes

* **One chat memory has no matching movement record.** In `ex2_v1_fixed_openai`, Maeve's `node_181` (09:39:30, with
  Dolores) is saved in her memory but never appears in any movement file, and Dolores has no matching memory. It is
  listed in History and Run info with its full text and marked *memory-only*. It is not staged in the scene.
* `ex1_repeat_v1` was resumed after failed task decompositions; see Run info for the four sessions. The movement files
  are still continuous from step 0 to 1265.
* `ex3_negbias_qwen25_new` is the exploratory appendix run. Its object-selection prompt changed mid-run, and its logs
  record 26 failed model calls and no retrieval scores.
* Valence is a model-generated rating, and expressions are only a visual reading of it.
* The map labels are the simulator's own names, so Maeve's dorm room is spelled "Meave Millay's room" as in the map files.
* Furniture artwork follows the map's object cells. Solid cells inside the café that are not tagged as objects are
  drawn as the counter or tables, which is a visual interpretation.
* The early prototype `cafe_base.html` mentioned in the brief was not provided. This game was built from scratch.
* Visual review was done in the Claude desktop browser pane at 1440×900 and 1280×720. That pane delivers very few animation frames, so animation smoothness was not judged there.

---

## 7. Data format (for adding runs later)

`data/index.js` sets `window.CAFE_REPLAY.index`, a list of `{id, file, exercise, title, condition, model, firstTime, lastTime, steps, conversations}`.
Each `data/runs/<id>.js` sets `window.CAFE_REPLAY.runs[id]` to an object with schema **`cafe-replay/1`**:

| Field | Content |
|---|---|
| `meta` | `exercise, title, condition, model, embedding, notes[], source[]` from the catalogue |
| `sourcePaths` | `{simulation, logs}` inside the ZIP |
| `agents` | the agent names |
| `times[i]` | simulated seconds since 00:00 for step *i* |
| `gaps` | `[stepBefore, stepAfter, timeBefore, timeAfter]` wherever consecutive steps are not 10 s apart |
| `positions[agent]` | flat `[x0, y0, x1, y1, …]` tiles, one pair per step |
| `activities[agent]` | change list `[step, activity, address, emoji]` |
| `conversations` | `{id, start, end, participants, lines: [[speaker, text]], memory: {agent: {node, created, valence, summary, with}}}` |
| `memoryOnlyChats` | chat memories with no movement record |
| `memories[agent]` | `[createdSeconds, type, valence, poignancy, description, nodeId, expandedFlag]` |
| `plans`, `config` | daily-plan thought and the `scratch.json` fields |
| `sessions` | per log file: `firstStep, lastStep, firstSim, lastSim, wallStart, wallEnd, okCalls, failedCalls, retries, ending` |
| `finalCheckpoint` | `reverie/meta.json` time and step |

`data/map.js` holds the five map layers (`collision`, `sector`, `arena`, `game_object`, `spawning_location`) as
index arrays plus name tables.

**To add a run:** add an entry to `converter/run_catalogue.json` with `simulation` and `logs` folder paths inside the ZIP, then
run the converter again. Any simulation folder in the standard reverie format with `movement/`, `personas/` and `reverie/`
works. A missing folder or a gap in the step files is reported as `MISSING` or `SKIPPED` and does not stop the other runs from converting.

---

## 8. Tests

```powershell
node --test tests
python -m unittest discover -s tests -p "test_*.py"
```

* `tests/engine.test.js` (Node 18+, no packages): labels and recorded ranges for all 8 runs, the sleep gap,
  chronological event order, speaker attribution, a report excerpt (Ex 1 v1, 09:37 Maeve/Bernard), exact literal
  speeds (2× = 10 sim-s in 5 real s; 6 h at 2× = 3 h), condensed mode, next/previous navigation, the end clamp,
  pacing that gives every line a non-empty interval, expressions that ignore personality text, malformed-data messages,
  and a check that no dialogue line is displayed outside recorded conversation spans.
* `tests/test_against_zip.py` re-reads the **original ZIP** and checks **every step of every run**: clock, all three
  agents' tiles, activity text, emoji, and that every chat in the movement files equals the staged conversation with the
  same speakers and words. It also checks chat memories against conversations, final checkpoints, log endings and
  failed-call counts. Converter error handling is tested too: a missing ZIP, a non-assignment ZIP, a missing step file and a missing run folder.

Set `CAFE_ZIP` if the ZIP is not at `..\Agentic_LLM_Assignment_4_Final_Nov2026.zip`.

---

## 9. Project structure

```
index.html                 page shell
css/style.css              pixel UI theme
js/replay-engine.js        replay logic: timing, state, events, pacing, expressions, validation (no DOM; unit-tested)
js/world-render.js         renders the real tile map with procedural block textures, doors and the OPEN sign
js/characters.js           procedural character sprites, poses and faces
js/app.js                  loading, render loop, camera, panels, controls
data/                      converted runs (generated)
converter/convert_runs.py  ZIP → data converter (standard library only)
converter/run_catalogue.json  run labels with sources
tests/                     Node and Python tests
*.bat                      Windows launchers
```
