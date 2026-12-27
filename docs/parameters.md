# Parameters

`comfy_generate` takes these arguments:

| Argument       | Goes to                                                                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `workflow`     | the workflow name (path under ComfyUI's `workflows/` without `.app.json`); a name without its folder works when only one workflow has it |
| `prompt`       | the prompt input — the first multi-line text input App Mode exposes, or `promptInput` from the config                                    |
| `images`       | input image files for the `LoadImage` inputs, in App Mode order (see below)                                                              |
| `aspect_ratio` | `"W:H"`, e.g. `"16:9"`: the workflow's own aspect input (see [Size](#size))                                                              |
| `size`         | `"1K"`, `"2K"` or `"4K"`: the workflow's own size input (see [Size](#size))                                                              |
| `params`       | any other input App Mode exposes, by name                                                                                                |

```json
{
  "workflow": "pi-wr-comfy-image/qwen21_t2i",
  "prompt": "a lighthouse on a cliff at sunset, oil painting",
  "aspect_ratio": "16:9",
  "size": "1K",
  "params": { "seed": 42 }
}
```

`images` takes files inside the project: paths relative to it, or absolute paths in it such as the ones a previous
result returns (`.pi/images/…`); png, jpg, webp or gif. An image from elsewhere has to be copied into the project
first. More images than the workflow has
image inputs are refused; an image input you do not fill keeps the file saved in the workflow (`example.png` in the
bundled edit workflows).

## Param names

Each exposed input gets a short name:

- the widget name when it is specific and unique in the workflow: `steps`, `aspect_ratio`, `megapixels`, `unet_name`;
- otherwise the node title, cut at its first `:`, `(`, `,`, `—` or `;`, in lowercase snake_case: "Seed" → `seed`, "📐 Output long side (px)" → `output_long_side`;
- when two titles give the same name, more of the title is used, then the node id (`same_7`, `same_8`); a name that
  would be `prompt`, `images`, `workflow` or `params` is treated the same way.

The names are as good as your node titles: short, distinct titles make short, distinct params. English titles work
best: small models type ASCII names more reliably. The full key
`<nodeId>.<widget>` (`28.value`, `104:99.scale_by` inside a subgraph) is always accepted as well, and so is the bare
widget name when only one exposed input has it.

## Values

- Choices match the full value, its short form or a unique prefix, ignoring case: `"16:9"` finds "16:9 (Widescreen)".
- Numbers and booleans may be quoted (`"1024"`, `"false"`).
- Unknown names, wrong types, numbers outside min/max and values outside the choices are refused with the allowed
  names, choices or bound (`steps: must be ≤ 10000`), before anything is queued.
- Inputs you do not set keep the value saved in the workflow.

## Size

`aspect_ratio` and `size` are the same for every workflow, so the agent does not need to know how a workflow sets its
size. They fill inputs the workflow exposes:

| The workflow exposes                                                                   | `aspect_ratio`                   | `size`                             |
| -------------------------------------------------------------------------------------- | -------------------------------- | ---------------------------------- |
| a choice of ratios (`ResolutionSelector`'s `aspect_ratio`, an `aspect` with `16:9`, …) | picks the choice with that ratio | —                                  |
| `megapixels`                                                                           | —                                | 1K = 1, 2K = 4, 4K = 16 megapixels |
| `long_side`                                                                            | —                                | 1K = 1024, 2K = 2048, 4K = 4096 px |
| `width` and `height` on one node                                                       | splits the area in that ratio    | 1024², 2048², 4096² pixels         |

Values are rounded to the input's step and kept within its range; the reply says when a value was limited. A workflow that enlarges the image after generating it (a hires step) gives a bigger file; the reply always gives the size of the saved image. A ratio the
workflow does not offer is refused with the ones it has. A workflow without such inputs refuses the field, unless it
takes an input image: then the size follows that image and the reply says so. A param that sets the same input wins
over `aspect_ratio` and `size`. The `comfy_generate` description shows which workflows accept them.

## Seeds

An integer input saved with the `randomize` control gets a new value on every run unless you set it (`increment` and
`decrement` are not applied: the saved value is used). Inputs whose title or key contains "seed" are reported in the
reply with the value used, so a result can be reproduced by passing it back.

## Reply

Text only — the images themselves are not attached, so they cost no tokens; the agent reads a file when it needs to look:

```
Saved 1 image(s):
- F:\my-project\.pi\images\pi-wr-comfy-image_qwen21_t2i-20261017-114204.png
1360x768
seed: 42
33 s
Read a file to look at it.
```

In pi's terminal you see the image itself under the call, and the footer shows the job's place in ComfyUI's queue while
it waits.

## Scripts (codemode)

With pi's [codemode](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/codemode.md) turned on (`pi --tools +codemode`), a script calls the same tools as
`tools.comfy_generate({...})` and gets an object instead of the text: `{ files, app, seeds, width?, height?, seconds,
notes }`. Several calls in `Promise.all` are fine: ComfyUI runs them one after another, and each one's timeout starts
when its job starts. `describeNamespace("comfy")` returns the usage notes for scripts.

## What the agent knows without asking

The `comfy_generate` description carries one line per workflow, so a plain request needs a single call:

```
pi-wr-comfy-image/qwen21_t2i: prompt; params: seed, steps, aspect_ratio, megapixels
pi-wr-comfy-image/qwen21_edit: prompt, 1 image; params: seed, steps, resolution
```

A workflow saved in ComfyUI later shows up in `comfy_workflow_inputs` right away, and the description follows it.

## Discovering params

`comfy_workflow_inputs` (optional `workflow`, `verbose`):

```
pi-wr-comfy-image/qwen21_t2i
  prompt: text
  seed: int 0.. (random each run)
  steps: int 1..10000 (= 25)
  aspect_ratio: "1:1" | "2:3" | "3:2" | "3:4" | "4:3" | "9:16" | "16:9" | "21:9" (= "1:1")
  megapixels: float 0.1..16 (= 1)
  (2 model file params not shown: leave as saved, or call with verbose)
```

Params that pick a model file are left out to keep the list short, and still work. `verbose: true` shows them and adds
the node titles, the full keys and every choice.
