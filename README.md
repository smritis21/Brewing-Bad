<p align="center">
  <img src="assets/banner.png" alt="Brewing Bad: pixel-art banner showing Dolores, Bernard and Maeve at the Hobbs Café counter, with Bernard saying 'This is unacceptable.'" width="100%">
</p>

<h3 align="center">Three LLM agents run a café. One of them remembers the bad more than the good.<br>Watch every step of it, replayed in pixel art.</h3>

<p align="center">
  <a href="https://smritis21.github.io/Brewing-Bad/"><img alt="Play in your browser" src="https://img.shields.io/badge/%E2%96%B6%20PLAY-in%20your%20browser-c8443a?style=for-the-badge"></a>
  <img alt="No install" src="https://img.shields.io/badge/install-none-6b3d1e?style=for-the-badge">
  <img alt="No LLM calls" src="https://img.shields.io/badge/LLM%20calls-zero-3f4a63?style=for-the-badge">
  <img alt="8 recorded runs" src="https://img.shields.io/badge/recorded%20runs-8-2f6f9e?style=for-the-badge">
</p>

<p align="center"><b>▶ Live: <a href="https://smritis21.github.io/Brewing-Bad/">smritis21.github.io/Brewing-Bad</a></b></p>

---

## What is this?

**Brewing Bad** is a replay viewer for a *generative agents* experiment. Generative agents are LLM-driven characters
that perceive, remember, reflect and plan, in the style of
[Park et al., 2023](https://arxiv.org/abs/2304.03442). Three of them work a shift at **Hobbs Café**:

| | Agent | Role |
|---|---|---|
| 🧑‍💼 | **Bernard Lowe** | Café manager. We wrote his personality so that he is difficult and confrontational. |
| 👩‍🦳 | **Dolores Abernathy** | Barista. In the bias runs she gets the **negativity bias**. |
| 👩🏾 | **Maeve Millay** | Barista. She stays on the standard architecture and is the control. |

The simulation runs on a headless Go server and saves everything as JSON: positions, activities, conversations and
memories with valence ratings. **Brewing Bad turns those files back into a world you can watch.** The agents wake up,
walk to the café, brew, argue and reflect. Every line of dialogue is the exact text the model produced, and nothing
is generated live.

<p align="center">
  <img src="assets/screenshot-bernard-scolds.png" alt="Replay at 09:58: Maeve says 'Good morning, Mr. Lowe' and Bernard replies 'Do not stand there apologizing for existing' with the full conversation in the side panel" width="100%">
  <br><sub><b>09:58, Bernard v2 (habitual-behaviour prompt, qwen3.5:9b).</b> Maeve only says "Good morning, Mr. Lowe," and Bernard tells her off for apologising anyway.</sub>
</p>

## The experiment in 30 seconds

The question: what happens to an agent whose memory favours negative experiences?
With the bias on, Dolores gets two changes:

1. **Valence-weighted retrieval.** Each memory's retrieval score is
   `recency + importance + relevance + V`, where `V` is the memory's scaled emotional intensity.
   For negative memories, `V` is multiplied by **1.5**.
2. **Asymmetric encoding.** Any memory rated **−3 or lower** is rewritten with vivid sensory and bodily detail
   (*"knuckles whitening… heat rising in her cheeks"*).

The feared loop is: negative memory → retrieved more often → negative reflection → stored as a new negative memory → retrieved again → a **spiral**.

**What we found:** the parts of the mechanism worked. Negative memories were expanded about 10× (10 → 125 words)
and re-retrieved hundreds of times. But in our runs Dolores did **not** spiral (Cohen's *d* ≈ 0.04 against Maeve). A busy,
stressful morning more often led her to *positive* coping thoughts than to despair. The replay lets you see the moments
behind those numbers.

<p align="center">
  <img src="assets/screenshot-speech-bubble.png" alt="Replay with a speech bubble above Dolores at the café counter and the conversation transcript in the side panel" width="100%">
</p>

## Runs included

| Run | What it shows | Model |
|---|---|---|
| Exercise 1 · Bernard v1 | Personality from **trait adjectives** only | qwen3.5:9b |
| Exercise 1 · Bernard v2 | Personality from **habitual behaviour** sentences (the harshest Bernard) | qwen3.5:9b |
| Exercise 1 · Bernard v3 | Personality from **example dialogue** | qwen3.5:9b |
| Exercise 2 · Model A | Same Bernard, local model | qwen3.5:9b |
| Exercise 2 · Model B | Same Bernard, API model. He thanks Maeve for being "proactive" | gpt-4o-mini |
| Exercise 3 · Negativity bias | Dolores biased, Maeve control, 00:00 – 14:00 | gpt-4o-mini |
| Exercise 3 · Exploratory | The same condition on a smaller local model | qwen2.5:7b |
| Exercise 4 · Better plans | A revised planning prompt: concrete tasks, walking time, breaks | gpt-4o-mini |

Every run is its own timeline, starting from midnight on 13 February 2023 (simulated).

## Features

- 🎮 **Pixel-art town and café** drawn from the simulator's real 140 × 100 tile map. All art is generated in code, with no image assets.
- 💬 **Conversations with speech bubbles** and a full transcript. Click any line to jump to it.
- 🧠 **Character panel** with recent memories and their valence, the daily plan, the personality fields and the bias settings.
- 😟 **Faces driven only by valence ratings**: smile ≥ +3, concerned −1 to −4, furrowed ≤ −5. They are never driven by the personality text.
- ⏩ **Exact playback speeds** (1× to 600×), plus a *condensed* mode that skips quiet stretches but never speeds up conversations.
- 🏷️ **Honesty labels.** Everything is tagged **RECORDED**, **INFERRED** (for example, walking between tiles) or **UNAVAILABLE** (for example, the server's unrecorded sleep gap).
- ⌨️ Keyboard driven and screen-reader friendly, with reduced-motion and larger-text options.

**Quick keys:** `Space` play/pause · `]` / `[` next / previous conversation · `1 2 3` Bernard / Dolores / Maeve · `C` condensed · `F` follow · `V` café/town view.

## Run it locally

You need no build step and no server. Clone the repository and open `index.html`:

```bash
git clone https://github.com/smritis21/Brewing-Bad.git
cd Brewing-Bad
# Windows: double-click "Start Cafe Replay.bat" or index.html
# any OS:  python -m http.server 8765  →  http://127.0.0.1:8765
```

## How it works

```
simulation run folder (JSON)  ──►  converter/convert_runs.py  ──►  data/runs/*.js  ──►  index.html (canvas)
  movement/<step>.json               standard library only         one file per run      replay engine + renderer
  personas/*/nodes.json              checks every step              (works on file://)
  logs/run.jsonl
```

- `js/replay-engine.js` handles timing, state, events, pacing and expressions. It has no DOM code and is unit-tested.
- `js/world-render.js` draws the tile map, doors and the café's OPEN sign.
- `js/characters.js` draws the procedural sprites, poses and faces.
- `js/app.js` handles loading, the camera, the panels and the controls.

There are two test suites:

- `node --test tests` tests the replay engine. It runs as is.
- `python -m unittest discover -s tests` checks **every step of every run** against the original simulation files: positions, activities, emoji and every line of dialogue. It needs the original assignment ZIP, which is not in this repository.

📖 **The full user guide** covers controls, the data format, what is recorded versus inferred, known data quirks and how to add runs: [`docs/GUIDE.md`](docs/GUIDE.md).

## Credits

- Built for Case Study 4 of the **Agentic LLM** course at LIACS, Leiden University.
- The simulator is [fvdveen/generative_agents](https://github.com/fvdveen/generative_agents). It is based on *Good Agent Gone Bad: When "Bad is Stronger Than Good" in the Memory of Generative Agents* (van der Veen, Moravčíková & van Duijn, 2026).
- The architecture comes from Park et al., *Generative Agents: Interactive Simulacra of Human Behavior* (2023).
- The models were qwen3.5:9b and qwen2.5:7b (through Ollama), gpt-4o-mini (through the OpenAI API) and qwen3-embedding:0.6b for embeddings.

<sub>Valence values are ratings generated by the model, not measured emotions. Faces and poses are visual interpretations of the recorded data.</sub>
