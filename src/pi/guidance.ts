import type { ToolNamespace } from '@earendil-works/pi-coding-agent';

/** Must-follow rules, in the system prompt while the full tools are active. Each names its tool. */
export const FULL_GUIDELINES = [
  'Copy comfy_generate workflow names exactly with their folder (folder/name); call comfy_workflow_inputs once for a workflow whose params you do not know.',
  'Pass comfy_generate only the params the request needs; never invent a param, choice or file name, and set seed only to repeat or vary a result.',
  'For comfy_generate use aspect_ratio ("16:9") and size ("1K", "2K", "4K") rather than computing pixel params.',
  'Write a comfy_generate prompt for a new image as a full caption in English: subject, setting, composition, lighting and style in concrete words, expanding a short request; for an edit say what changes, then name what must stay unchanged; put text that must appear in the image in double quotes.',
  'If a comfy_generate result ignored the request, run it again with another seed before changing anything else; do not retry more than twice without asking the user.',
  'After comfy_generate, read a saved file only when you need to look at it; tell the user the path and the seed.',
];

export const SIMPLE_GUIDELINES = [
  'Use generate_image once per requested image. For a new image write the prompt as a full caption in English (subject, setting, composition, lighting, style), expanding a short request; for an edit pass the file in image and say what changes, then name what must stay unchanged; put text that must appear in the image in double quotes.',
  'After generate_image, read a saved file only when you need to look at it.',
];

/** Longer guidance for codemode scripts (`describeNamespace("comfy")`). */
const INSTRUCTIONS = `Image generation with the user's ComfyUI apps (App Mode workflows).

Picking an app: comfy_workflow_inputs lists every app with its params. An app marked [missing: file] lacks a model or node: prefer another; never pass a model file of another family.

Results: comfy_generate resolves to { files, app, seeds, width?, height?, seconds, notes }. files are absolute paths of the saved images; notes say what the app did differently from the request (for example a size limited by the workflow, or a size that follows the input image). Pass a file from files in images to edit it further.

Batches: ComfyUI runs one job at a time. Promise.all over several comfy_generate calls is fine: they wait in ComfyUI's queue and the timeout starts only when a job starts. Use Promise.allSettled to keep the images of the calls that worked.

Params: aspect_ratio ("W:H") and size ("1K", "2K", "4K") set the app's own size inputs; an explicit param of the same input wins. Unset params keep the values the app's author saved. A wrong value is answered with the allowed ones.

Quality: the same seed gives the same result. A result that ignored the request or an edit that came back unchanged usually depends on the seed: try another seed first, then a more concrete prompt, then more steps.

Errors: "is not responding" means ComfyUI is off: stop and tell the user. The same error twice: stop and tell the user; do not vary other params to get around it. "no result after" means ComfyUI is still working: do not queue the same job again.`;

export const COMFY_NAMESPACE: ToolNamespace = {
  name: 'comfy',
  description: "Generate and edit images with the user's ComfyUI apps",
  instructions: INSTRUCTIONS,
};
