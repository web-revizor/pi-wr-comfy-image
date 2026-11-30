# Troubleshooting

**`ComfyUI at http://127.0.0.1:8188 is not responding - start it`.** Start ComfyUI; the plugin does not. The workflows stay
listed from the cache meanwhile.

**`ComfyUI at http://127.0.0.1:8188 did not answer within 60 s`** — ComfyUI is running but one request got no answer
(it is busy loading a model, or hangs). Check ComfyUI's console; if a job was already sent, the plugin took it off
ComfyUI, so a retry does not run it twice.

**`Simple mode saved.` / `Full tools saved.` `This session was started with a tool list that leaves them out…`** — pi was started with
`--tools` and that list does not name the plugin's tools, so pi keeps them off. The mode is saved and applies in a
session started without `--tools`, or with the tools in its list (`generate_image`, or `comfy_workflow_inputs` and
`comfy_generate`).

**A workflow is missing.** Only App Mode workflows with an image output count: open the workflow, switch to App Mode,
pick inputs and an output, save it. Check `exclude` in the config. New workflows are picked up by
`comfy_workflow_inputs` or at the next pi start.

**`No ComfyUI workflow "x". Available: …`** — a wrong name, or a workflow saved after the list was read: run
`comfy_workflow_inputs` once.

**`unknown input "x"; allowed: …`** — the name is not exposed in App Mode; use a name from `comfy_workflow_inputs`,
or the full `<nodeId>.<widget>` key from its `verbose` listing.

**`<name>: must be one of …`, `<name>: must be ≤ …`, `<name>: must be a number`** — the value is outside the input's
choices or range; the message gives the allowed values or the bound.

**`this workflow exposes no prompt input`** — the workflow has no multi-line text input in App Mode, or `promptInput`
in the config names a key App Mode does not expose.

**`this workflow takes N image(s), got more`** — pass at most as many images as the workflow has image inputs.

**`<file>: not a png, jpg, webp or gif image`** — input images must be one of these formats.

**`<file>: only images inside the project folder can be used`** — input images are read only from the folder pi runs
in (links that lead out of it included), so a prompt cannot send other files from your disk to ComfyUI. Copy the image
into the project and pass that path.

**`"<node>" (#id): Value not in list …`** — ComfyUI rejected the prompt (`node_errors`): usually a model file that is not
installed or a value outside a list. The node title tells which. `/comfy-install-workflows` lists the missing model
files of the bundled workflows with download links.

**`"<node>": node type "X" is not installed in ComfyUI`** — the workflow uses a node this server does not have: a
missing custom node, or a ComfyUI older than the workflow needs (the bundled ones need ≥ 0.38).

**`Not installed in ComfyUI: <file>`** — the workflow needs a model file you do not have; nothing was queued. Install it,
or pass another file of the same family if a param selects it (`comfy_workflow_inputs` with `verbose: true`).

**`Stop. Tell the user: …`** — the workflow failed twice in a row, so calls to it are refused for 2 minutes. Fix the
reason given and try again after that, or `/reload`.

**`no result after 600 s - ComfyUI keeps prompt <id>`** — the job ran longer than `timeoutMs` and keeps running in
ComfyUI; raise `timeoutMs` in the config. Time spent waiting in ComfyUI's queue does not count.

**`still in ComfyUI's queue after 30 min - removed prompt <id> from the queue`** — other jobs kept ComfyUI busy for
longer than `queueTimeoutMs`; the job was taken out of the queue. Check ComfyUI's queue for a stuck job, or raise
`queueTimeoutMs` in the config (`0` waits without a limit). With `could not remove prompt <id> from the queue: …`
ComfyUI did not take the job out: remove it from ComfyUI's queue yourself.

**`This workflow offers these aspect ratios: …`** / **`This workflow has a fixed size; leave out size.`** — the
workflow does not expose that aspect ratio or any size input. Use a listed ratio, or leave the field out.

**`cancelled (prompt <id>)`** — pi aborted the call; the plugin cancels only its own job (`/api/jobs/<id>/cancel`).
