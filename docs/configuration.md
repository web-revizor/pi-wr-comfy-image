# Configuration

`~/.pi/agent/wr-comfy-image.json` — optional; every field has a default. A broken file is reported at pi startup, and
then the tools and the `/comfy-install-workflows` command are not registered.

```json
{
  "url": "http://127.0.0.1:8188",
  "exclude": ["old/**", "*_draft*"],
  "timeoutMs": 600000,
  "queueTimeoutMs": 1800000,
  "promptInput": { "my_workflow": "12.text" }
}
```

| Key              | Default                 | Meaning                                                                                                                                                 |
| ---------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `url`            | `http://127.0.0.1:8188` | ComfyUI server; a remote one works the same                                                                                                             |
| `exclude`        | `[]`                    | globs on the file path under `workflows/`, including `.app.json`, case-insensitive: `*` within a folder, `**` across folders (`drafts/*`, `x.app.json`) |
| `timeoutMs`      | `600000`                | how long one generation may take; after that the plugin stops waiting                                                                                   |
| `queueTimeoutMs` | `1800000`               | how long a generation may wait in ComfyUI's queue behind other jobs (30 min); after that it is taken out of the queue and fails. `0`: no limit          |
| `promptInput`    | `{}`                    | workflow name → the `<nodeId>.<widget>` key of an exposed input the prompt goes to (keys: `comfy_workflow_inputs` with `verbose: true`)                 |
| `mode`           | `full`                  | `full` or `simple`: which tools the agent gets (below); `simple` when only a `simple` block is set                                                      |
| `simple`         | —                       | the two workflows of simple mode (below)                                                                                                                |

## Simple mode

For small models. The agent gets one tool, `generate_image(prompt, image?, aspect_ratio?, size?)`, instead of
`comfy_workflow_inputs` and `comfy_generate`, so it has little to get wrong. Off by default.

`/comfy-mode simple` turns it on (the first time it asks for the workflows), `/comfy-mode full` brings the full tools
back, and `/comfy-mode` alone asks. The change applies at once and is saved, so the next sessions start the same way.
`/comfy-simple` always asks for the workflows again; `/comfy-simple off` is the same as `/comfy-mode full`. By hand:

```json
{
  "mode": "simple",
  "simple": {
    "text": "pi-wr-comfy-image/qwen21_t2i",
    "edit": "pi-wr-comfy-image/qwen21_edit"
  }
}
```

`text` runs without an image, `edit` with one; either can be left out. `aspect_ratio` and `size` are offered only when
the `text` workflow has inputs for them, and `aspect_ratio` lists the ratios it has. Other params stay as saved in the
workflow, and the seed is new on every run if the workflow randomizes it.

![Requests to a small model in simple mode, and the images it made](https://raw.githubusercontent.com/web-revizor/pi-wr-comfy-image/main/docs/images/simple-mode.jpg)

The same small free model on the same requests, two runs each:

| Request            | Tool calls, full tools | Failed calls, full tools | Tool calls, simple mode | Failed calls, simple mode |
| ------------------ | ---------------------- | ------------------------ | ----------------------- | ------------------------- |
| Watercolor picture | 4 and 3                | 0 and 0                  | 1 and 1                 | 0 and 0                   |
| Edit a photo       | 6 and 3                | 1 and 0                  | 1 and 1                 | 0 and 0                   |

## Images in the terminal

The generated image shows under the tool call in terminals that can display images (Kitty or iTerm2 protocol, e.g.
WezTerm, Kitty, iTerm2); elsewhere you see its path, size and seed. While a job runs, the footer shows its place in
ComfyUI's queue and the seconds.

With [pi-cc-extensions](https://www.npmjs.com/package/pi-cc-extensions) in its default mode, tool calls are drawn as its
own cards. To see this plugin's view, add the tools to its `excludeRenderers` in `~/.pi/agent/pi-cc-extensions.json`:

```json
{ "excludeRenderers": ["generate_image", "comfy_generate"] }
```

## Prompt input

`promptInput` is for a workflow whose first multi-line text input is not the prompt. The key must be one App Mode
exposes; otherwise the workflow has no prompt input.

## Which workflows are offered

Every `*.app.json` under ComfyUI's `user/default/workflows/` (read over its API) that is saved in App Mode with an image
output picked as its output (`SaveImage`, `PreviewImage`, `SaveImageAdvanced`, any output node taking images), minus
`exclude`. Video and audio workflows are skipped. The workflow name is the path without `.app.json`.

Generated images are saved in the session's project under `.pi/images/`.

The list is cached in `~/.pi/agent/cache/wr-comfy-image.json`, so the workflows are listed when ComfyUI is down. It is
read again when pi starts with ComfyUI up, by `comfy_workflow_inputs`, after `/comfy-install-workflows`, and by the
first `comfy_generate` when pi started with ComfyUI down. `comfy_generate` runs only listed workflows: a workflow saved
later needs one of these first (`comfy_workflow_inputs` is the quickest). A listed workflow is read fresh on every
generation, so edits in ComfyUI apply immediately.

The plugin never starts or stops ComfyUI.
