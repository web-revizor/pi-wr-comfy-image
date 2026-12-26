// Builds the bundled minimal workflows (workflows/*.app.json) with the ComfyUI
// frontend itself, so the files are exactly what ComfyUI saves. Local only:
// needs a running ComfyUI and an installed Chrome (playwright-core).
// Usage: node scripts/build-workflows.mjs [name]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const base = process.env.COMFY_URL ?? 'http://127.0.0.1:8188';
const outDir = path.resolve('workflows');

const HF = 'https://huggingface.co';
const QWEN21 = {
  unet: {
    name: 'qwen_image_2.1_int8_convrot.safetensors',
    directory: 'diffusion_models',
    url: `${HF}/Comfy-Org/Qwen-Image-2.1/resolve/main/diffusion_models/qwen_image_2.1_int8_convrot.safetensors`,
  },
  clip: {
    name: 'qwen3vl_8b_int8_convrot.safetensors',
    directory: 'text_encoders',
    url: `${HF}/Comfy-Org/Qwen-Image-2.1/resolve/main/text_encoders/qwen3vl_8b_int8_convrot.safetensors`,
  },
  vae: {
    name: 'qwen_image_2.1_vae_bf16.safetensors',
    directory: 'vae',
    url: `${HF}/Comfy-Org/Qwen-Image-2.1/resolve/main/vae/qwen_image_2.1_vae_bf16.safetensors`,
  },
};
const KLEIN4B = {
  unet: {
    name: 'flux-2-klein-4b.safetensors',
    directory: 'diffusion_models',
    url: `${HF}/Comfy-Org/flux2-klein/resolve/main/split_files/diffusion_models/flux-2-klein-4b.safetensors`,
  },
  clip: {
    name: 'qwen_3_4b.safetensors',
    directory: 'text_encoders',
    url: `${HF}/Comfy-Org/flux2-klein/resolve/main/split_files/text_encoders/qwen_3_4b.safetensors`,
  },
  vae: {
    name: 'flux2-vae.safetensors',
    directory: 'vae',
    url: `${HF}/Comfy-Org/flux2-klein/resolve/main/split_files/vae/flux2-vae.safetensors`,
  },
};

const FLUX3_REPO = `${HF}/black-forest-labs/flux-3-image-klein-comfy/resolve/main`;
const KLEIN3 = {
  unet: {
    name: 'flux3-image-klein-int8-convrot.safetensors',
    directory: 'diffusion_models',
    url: `${FLUX3_REPO}/diffusion_models/flux3-image-klein-int8-convrot.safetensors`,
  },
  clip: {
    name: 'qwen3vl_4b_int8_convrot.safetensors',
    directory: 'text_encoders',
    url: `${FLUX3_REPO}/text_encoders/qwen3vl_4b_int8_convrot.safetensors`,
  },
  vae: {
    name: 'flux2-vae.safetensors',
    directory: 'vae',
    url: `${FLUX3_REPO}/vae/flux2-vae.safetensors`,
  },
};

// Text encoder and VAE are byte-identical to the Qwen-Image 2.1 and FLUX files of the same name.
const IDEOGRAM46_REPO = `${HF}/ideogram-ai/Ideogram-4.6-dev-Comfy/resolve/main`;
const IDEOGRAM46 = {
  unet: {
    name: 'ideogram_4.6_int8_convrot.safetensors',
    directory: 'diffusion_models',
    url: `${IDEOGRAM46_REPO}/diffusion_models/ideogram_4.6_int8_convrot.safetensors`,
  },
  clip: QWEN21.clip,
  vae: {
    name: 'flux2-vae.safetensors',
    directory: 'vae',
    url: `${IDEOGRAM46_REPO}/vae/flux2-vae.safetensors`,
  },
  lora: {
    name: 'qwen3vl_8b_ideogram_4.6_magic_prompt_lora_bf16.safetensors',
    directory: 'loras',
    url: `${IDEOGRAM46_REPO}/loras/qwen3vl_8b_ideogram_4.6_magic_prompt_lora_bf16.safetensors`,
  },
};

const MOSS_REPO = `${HF}/Comfy-Org/MOSS-Image/resolve/main`;
const MOSS = {
  unet: {
    name: 'moss_image_sft_int8_convrot.safetensors',
    directory: 'diffusion_models',
    url: `${MOSS_REPO}/diffusion_models/moss_image_sft_int8_convrot.safetensors`,
  },
  clip: {
    name: 'qwen3.5_9b_w4a8_gptq.safetensors',
    directory: 'text_encoders',
    url: `${MOSS_REPO}/text_encoders/qwen3.5_9b_w4a8_gptq.safetensors`,
  },
  vae: {
    name: 'flux2-vae_small.safetensors',
    directory: 'vae',
    url: `${MOSS_REPO}/vae/flux2-vae_small.safetensors`,
  },
  lora: {
    name: 'moss_image_edit_lora_rank_64_bf16.safetensors',
    directory: 'loras',
    url: `${MOSS_REPO}/loras/moss_image_edit_lora_rank_64_bf16.safetensors`,
  },
};

/**
 * One workflow: nodes `{ id, type, title, widgets, model, col, row }`, links
 * `[fromId, outputName, toId, inputName]`, App Mode inputs `[id, widget]` and
 * outputs (node ids).
 */
const loaders = (m, clipType) => [
  {
    id: 1,
    type: 'UNETLoader',
    title: 'Model',
    widgets: { unet_name: m.unet.name },
    model: m.unet,
    col: 0,
    row: 0,
  },
  {
    id: 2,
    type: 'CLIPLoader',
    title: 'Text encoder',
    widgets: { clip_name: m.clip.name, type: clipType },
    model: m.clip,
    col: 0,
    row: 1,
  },
  {
    id: 3,
    type: 'VAELoader',
    title: 'VAE',
    widgets: { vae_name: m.vae.name },
    model: m.vae,
    col: 0,
    row: 2,
  },
];

const qwenTail = (latentFrom) => [
  {
    id: 8,
    type: 'KSampler',
    title: 'Sampler',
    widgets: {
      seed: 0,
      'seed:control': 'randomize',
      steps: 25,
      cfg: 1,
      sampler_name: 'euler',
      scheduler: 'simple',
      denoise: 1,
    },
    col: 3,
    row: 0,
  },
  { id: 9, type: 'VAEDecode', col: 4, row: 0 },
  {
    id: 10,
    type: 'SaveImage',
    title: 'Result',
    widgets: { filename_prefix: 'pi/qwen21' },
    col: 5,
    row: 0,
  },
  [1, 'MODEL', 8, 'model'],
  [5, 'positive', 8, 'positive'],
  [5, 'negative', 8, 'negative'],
  latentFrom,
  [8, 'LATENT', 9, 'samples'],
  [3, 'VAE', 9, 'vae'],
  [9, 'IMAGE', 10, 'images'],
];

const fluxTail = [
  {
    id: 20,
    type: 'ConditioningZeroOut',
    title: 'Empty negative',
    col: 2,
    row: 2,
  },
  {
    id: 21,
    type: 'KSamplerSelect',
    widgets: { sampler_name: 'euler' },
    col: 3,
    row: 1,
  },
  // A titled primitive makes the param `seed`, as in the Qwen workflows.
  {
    id: 28,
    type: 'PrimitiveInt',
    title: 'Seed',
    widgets: { value: 0, 'value:control': 'randomize' },
    col: 2,
    row: 5,
  },
  { id: 22, type: 'RandomNoise', col: 3, row: 2 },
  [28, 'INT', 22, 'noise_seed'],
  { id: 24, type: 'CFGGuider', widgets: { cfg: 1 }, col: 3, row: 0 },
  { id: 25, type: 'SamplerCustomAdvanced', col: 4, row: 0 },
  { id: 26, type: 'VAEDecode', col: 5, row: 0 },
  {
    id: 27,
    type: 'SaveImage',
    title: 'Result',
    widgets: { filename_prefix: 'pi/flux2_klein' },
    col: 6,
    row: 0,
  },
  [1, 'MODEL', 24, 'model'],
  [2, 'CLIP', 5, 'clip'],
  [24, 'GUIDER', 25, 'guider'],
  [21, 'SAMPLER', 25, 'sampler'],
  [22, 'NOISE', 25, 'noise'],
  [23, 'SIGMAS', 25, 'sigmas'],
  [25, 'output', 26, 'samples'],
  [3, 'VAE', 26, 'vae'],
  [26, 'IMAGE', 27, 'images'],
];

// FLUX.3 klein distilled, as in ComfyUI's image_flux3_klein_distilled_* templates.
const flux3Tail = (latentFrom, positive, negative) => [
  {
    id: 8,
    type: 'KSampler',
    title: 'Sampler',
    widgets: {
      seed: 0,
      'seed:control': 'randomize',
      steps: 16,
      cfg: 1,
      sampler_name: 'euler',
      scheduler: 'simple',
      denoise: 1,
    },
    col: 3,
    row: 0,
  },
  { id: 9, type: 'VAEDecode', col: 4, row: 0 },
  {
    id: 10,
    type: 'SaveImage',
    title: 'Result',
    widgets: { filename_prefix: 'pi/flux3_klein' },
    col: 5,
    row: 0,
  },
  [1, 'MODEL', 8, 'model'],
  positive,
  negative,
  latentFrom,
  [8, 'LATENT', 9, 'samples'],
  [3, 'VAE', 9, 'vae'],
  [9, 'IMAGE', 10, 'images'],
];

// Ideogram 4.6 dev, as in ComfyUI's image_ideogram_4_6_* templates: 12 steps, no CFG, Ideogram4Scheduler with the
// 4.6 values.
const ideogram46Tail = (sizeFrom, latentFrom, conditioningFrom, imageTo) => [
  {
    id: 15,
    type: 'Ideogram4Scheduler',
    title: 'Steps',
    widgets: { steps: 12, mu: 1.25, std: 2.25, alpha: 0.25 },
    col: 2,
    row: 3,
  },
  {
    id: 21,
    type: 'KSamplerSelect',
    widgets: { sampler_name: 'euler' },
    col: 3,
    row: 1,
  },
  {
    id: 28,
    type: 'PrimitiveInt',
    title: 'Seed',
    widgets: { value: 0, 'value:control': 'randomize' },
    col: 2,
    row: 5,
  },
  { id: 22, type: 'RandomNoise', col: 3, row: 2 },
  { id: 24, type: 'BasicGuider', col: 3, row: 0 },
  { id: 25, type: 'SamplerCustomAdvanced', col: 4, row: 0 },
  { id: 26, type: 'VAEDecode', col: 5, row: 0 },
  {
    id: 27,
    type: 'SaveImage',
    title: 'Result',
    widgets: { filename_prefix: 'pi/ideogram46' },
    col: 7,
    row: 0,
  },
  [sizeFrom, 'width', 15, 'width'],
  [sizeFrom, 'height', 15, 'height'],
  [28, 'INT', 22, 'noise_seed'],
  [1, 'MODEL', 24, 'model'],
  conditioningFrom,
  [24, 'GUIDER', 25, 'guider'],
  [21, 'SAMPLER', 25, 'sampler'],
  [22, 'NOISE', 25, 'noise'],
  [15, 'SIGMAS', 25, 'sigmas'],
  latentFrom,
  [25, 'output', 26, 'samples'],
  [3, 'VAE', 26, 'vae'],
  imageTo,
];

// The templates' magic prompt branch: the text encoder with Ideogram's LoRA rewrites the prompt into the caption
// the model was trained on, and the encoder without the LoRA encodes it. The switch is lazy, so with "Magic prompt"
// off the rewrite does not run. Its own fixed seed lets ComfyUI reuse the caption while only the image seed changes.
const ideogram46MagicPrompt = (sizeFrom, imageFrom) => [
  {
    id: 30,
    type: 'PrimitiveStringMultiline',
    title: 'Prompt',
    widgets: { value: '' },
    col: 0,
    row: 4,
  },
  {
    id: 31,
    type: 'PrimitiveBoolean',
    title: 'Magic prompt',
    widgets: { value: true },
    col: 0,
    row: 5,
  },
  {
    id: 32,
    type: 'LoraLoader',
    title: 'Magic prompt LoRA (text encoder only)',
    widgets: {
      lora_name: IDEOGRAM46.lora.name,
      strength_model: 0,
      strength_clip: 1,
    },
    model: IDEOGRAM46.lora,
    col: 1,
    row: 5,
  },
  {
    id: 33,
    type: 'Ideogram46MagicPrompt',
    widgets: {
      seed: 42,
      'seed:control': 'fixed',
      max_length: 8192,
      temperature: 0.7,
      top_k: 20,
      top_p: 0.8,
    },
    col: 2,
    row: 5,
  },
  {
    id: 34,
    type: 'ComfySwitchNode',
    title: 'Use the magic prompt caption',
    col: 3,
    row: 5,
  },
  [1, 'MODEL', 32, 'model'],
  [2, 'CLIP', 32, 'clip'],
  [32, 'CLIP', 33, 'clip'],
  [30, 'STRING', 33, 'prompt'],
  [sizeFrom, 'width', 33, 'width'],
  [sizeFrom, 'height', 33, 'height'],
  ...(imageFrom ? [[imageFrom, 'IMAGE', 33, 'images.image1']] : []),
  [30, 'STRING', 34, 'on_false'],
  [33, 'caption', 34, 'on_true'],
  [31, 'BOOLEAN', 34, 'switch'],
  [34, 'output', 5, 'text'],
];

// MOSS-Image SFT, as in ComfyUI's image_moss_image_* templates (text to image without the prompt enhancer).
const mossTail = (sampler, modelFrom, latentFrom, positive, negative) => [
  {
    id: 8,
    type: 'KSampler',
    title: 'Sampler',
    widgets: {
      seed: 0,
      'seed:control': 'randomize',
      ...sampler,
      denoise: 1,
    },
    col: 3,
    row: 0,
  },
  { id: 9, type: 'VAEDecode', col: 4, row: 0 },
  {
    id: 10,
    type: 'SaveImage',
    title: 'Result',
    widgets: { filename_prefix: 'pi/moss' },
    col: 5,
    row: 0,
  },
  modelFrom,
  positive,
  negative,
  latentFrom,
  [8, 'LATENT', 9, 'samples'],
  [3, 'VAE', 9, 'vae'],
  [9, 'IMAGE', 10, 'images'],
];

const split = (items) => ({
  nodes: items.filter((i) => !Array.isArray(i)),
  links: items.filter((i) => Array.isArray(i)),
});

const WORKFLOWS = {
  qwen21_t2i: {
    ...split([
      ...loaders(QWEN21, 'qwen_image'),
      {
        id: 5,
        type: 'TextEncodeQwenImage21',
        title: 'Prompt',
        widgets: { prompt: '', negative_prompt: '', resolution: 1024 },
        col: 1,
        row: 0,
      },
      {
        id: 6,
        type: 'ResolutionSelector',
        title: 'Size',
        widgets: { aspect_ratio: '1:1 (Square)', megapixels: 1, multiple: 16 },
        col: 1,
        row: 1,
      },
      {
        id: 7,
        type: 'EmptyLatentImage',
        widgets: { batch_size: 1 },
        col: 2,
        row: 1,
      },
      [2, 'CLIP', 5, 'clip'],
      [6, 'width', 7, 'width'],
      [6, 'height', 7, 'height'],
      ...qwenTail([7, 'LATENT', 8, 'latent_image']),
    ]),
    inputs: [
      [5, 'prompt'],
      [8, 'seed'],
      [8, 'steps'],
      [6, 'aspect_ratio'],
      [6, 'megapixels'],
      [1, 'unet_name'],
      [2, 'clip_name'],
    ],
    outputs: [10],
  },
  qwen21_edit: {
    ...split([
      ...loaders(QWEN21, 'qwen_image'),
      {
        id: 4,
        type: 'LoadImage',
        title: 'Input image',
        widgets: { image: 'example.png' },
        col: 0,
        row: 3,
      },
      {
        id: 5,
        type: 'TextEncodeQwenImage21',
        title: 'Prompt',
        widgets: { prompt: '', negative_prompt: '', resolution: 1024 },
        col: 1,
        row: 0,
      },
      [2, 'CLIP', 5, 'clip'],
      [3, 'VAE', 5, 'vae'],
      [4, 'IMAGE', 5, 'images.image_1'],
      ...qwenTail([5, 'latent', 8, 'latent_image']),
    ]),
    inputs: [
      [5, 'prompt'],
      [4, 'image'],
      [8, 'seed'],
      [8, 'steps'],
      [5, 'resolution'],
      [1, 'unet_name'],
      [2, 'clip_name'],
    ],
    outputs: [10],
  },
  flux2_klein_t2i: {
    ...split([
      ...loaders(KLEIN4B, 'flux2'),
      {
        id: 5,
        type: 'CLIPTextEncode',
        title: 'Prompt',
        widgets: { text: '' },
        col: 1,
        row: 0,
      },
      {
        id: 6,
        type: 'ResolutionSelector',
        title: 'Size',
        widgets: { aspect_ratio: '1:1 (Square)', megapixels: 1, multiple: 16 },
        col: 1,
        row: 1,
      },
      {
        id: 7,
        type: 'EmptyFlux2LatentImage',
        widgets: { batch_size: 1 },
        col: 2,
        row: 1,
      },
      {
        id: 23,
        type: 'Flux2Scheduler',
        title: 'Steps',
        widgets: { steps: 4 },
        col: 2,
        row: 3,
      },
      [5, 'CONDITIONING', 24, 'positive'],
      [5, 'CONDITIONING', 20, 'conditioning'],
      [20, 'CONDITIONING', 24, 'negative'],
      [6, 'width', 7, 'width'],
      [6, 'height', 7, 'height'],
      [6, 'width', 23, 'width'],
      [6, 'height', 23, 'height'],
      [7, 'LATENT', 25, 'latent_image'],
      ...fluxTail,
    ]),
    inputs: [
      [5, 'text'],
      [28, 'value'],
      [23, 'steps'],
      [6, 'aspect_ratio'],
      [6, 'megapixels'],
      [1, 'unet_name'],
      [2, 'clip_name'],
    ],
    outputs: [27],
  },
  flux2_klein_edit: {
    ...split([
      ...loaders(KLEIN4B, 'flux2'),
      {
        id: 4,
        type: 'LoadImage',
        title: 'Input image',
        widgets: { image: 'example.png' },
        col: 0,
        row: 3,
      },
      {
        id: 5,
        type: 'CLIPTextEncode',
        title: 'Prompt',
        widgets: { text: '' },
        col: 1,
        row: 0,
      },
      {
        id: 6,
        type: 'ImageScaleToTotalPixels',
        title: 'Size',
        widgets: {
          upscale_method: 'lanczos',
          megapixels: 1,
          resolution_steps: 16,
        },
        col: 1,
        row: 3,
      },
      {
        id: 7,
        type: 'EmptyFlux2LatentImage',
        widgets: { batch_size: 1 },
        col: 2,
        row: 4,
      },
      { id: 11, type: 'GetImageSize', col: 1, row: 4 },
      { id: 12, type: 'VAEEncode', col: 1, row: 2 },
      {
        id: 13,
        type: 'ReferenceLatent',
        title: 'Reference (positive)',
        col: 2,
        row: 0,
      },
      {
        id: 14,
        type: 'ReferenceLatent',
        title: 'Reference (negative)',
        col: 2,
        row: 1,
      },
      {
        id: 23,
        type: 'Flux2Scheduler',
        title: 'Steps',
        widgets: { steps: 4 },
        col: 2,
        row: 3,
      },
      [4, 'IMAGE', 6, 'image'],
      [6, 'IMAGE', 11, 'image'],
      [6, 'IMAGE', 12, 'pixels'],
      [3, 'VAE', 12, 'vae'],
      [5, 'CONDITIONING', 13, 'conditioning'],
      [12, 'LATENT', 13, 'latent'],
      [5, 'CONDITIONING', 20, 'conditioning'],
      [20, 'CONDITIONING', 14, 'conditioning'],
      [12, 'LATENT', 14, 'latent'],
      [13, 'CONDITIONING', 24, 'positive'],
      [14, 'CONDITIONING', 24, 'negative'],
      [11, 'width', 7, 'width'],
      [11, 'height', 7, 'height'],
      [11, 'width', 23, 'width'],
      [11, 'height', 23, 'height'],
      [7, 'LATENT', 25, 'latent_image'],
      ...fluxTail,
    ]),
    inputs: [
      [5, 'text'],
      [4, 'image'],
      [28, 'value'],
      [23, 'steps'],
      [6, 'megapixels'],
      [1, 'unet_name'],
      [2, 'clip_name'],
    ],
    outputs: [27],
  },
  flux3_klein_t2i: {
    ...split([
      ...loaders(KLEIN3, 'flux3'),
      {
        id: 5,
        type: 'CLIPTextEncode',
        title: 'Prompt',
        widgets: { text: '' },
        col: 1,
        row: 0,
      },
      {
        id: 11,
        type: 'CLIPTextEncode',
        title: 'Empty negative',
        widgets: { text: '' },
        col: 1,
        row: 2,
      },
      {
        id: 6,
        type: 'ResolutionSelector',
        title: 'Size',
        widgets: { aspect_ratio: '1:1 (Square)', megapixels: 1, multiple: 16 },
        col: 1,
        row: 1,
      },
      {
        id: 7,
        type: 'EmptyFlux2LatentImage',
        widgets: { batch_size: 1 },
        col: 2,
        row: 1,
      },
      [2, 'CLIP', 5, 'clip'],
      [2, 'CLIP', 11, 'clip'],
      [6, 'width', 7, 'width'],
      [6, 'height', 7, 'height'],
      ...flux3Tail(
        [7, 'LATENT', 8, 'latent_image'],
        [5, 'CONDITIONING', 8, 'positive'],
        [11, 'CONDITIONING', 8, 'negative'],
      ),
    ]),
    inputs: [
      [5, 'text'],
      [8, 'seed'],
      [8, 'steps'],
      [6, 'aspect_ratio'],
      [6, 'megapixels'],
      [1, 'unet_name'],
      [2, 'clip_name'],
    ],
    outputs: [10],
  },
  flux3_klein_edit: {
    ...split([
      ...loaders(KLEIN3, 'flux3'),
      {
        id: 4,
        type: 'LoadImage',
        title: 'Input image',
        widgets: { image: 'example.png' },
        col: 0,
        row: 3,
      },
      {
        id: 5,
        type: 'CLIPTextEncode',
        title: 'Prompt',
        widgets: { text: '' },
        col: 1,
        row: 0,
      },
      {
        id: 12,
        type: 'ConditioningZeroOut',
        title: 'Empty negative',
        col: 1,
        row: 2,
      },
      {
        id: 13,
        type: 'ReferenceMultiLatent',
        title: 'Size',
        widgets: { resolution: 'resize' },
        col: 2,
        row: 0,
      },
      [2, 'CLIP', 5, 'clip'],
      [5, 'CONDITIONING', 12, 'conditioning'],
      [5, 'CONDITIONING', 13, 'positive'],
      [12, 'CONDITIONING', 13, 'negative'],
      [3, 'VAE', 13, 'vae'],
      [4, 'IMAGE', 13, 'images.image0'],
      ...flux3Tail(
        [13, 'empty_latent', 8, 'latent_image'],
        [13, 'positive', 8, 'positive'],
        [13, 'negative', 8, 'negative'],
      ),
    ]),
    inputs: [
      [5, 'text'],
      [4, 'image'],
      [8, 'seed'],
      [8, 'steps'],
      [13, 'resolution.megapixels'],
      [1, 'unet_name'],
      [2, 'clip_name'],
    ],
    outputs: [10],
  },
  ideogram46_t2i: {
    ...split([
      ...loaders(IDEOGRAM46, 'ideogram4'),
      { id: 5, type: 'CLIPTextEncode', col: 1, row: 0 },
      {
        id: 6,
        type: 'ResolutionSelector',
        title: 'Size',
        widgets: { aspect_ratio: '1:1 (Square)', megapixels: 1, multiple: 32 },
        col: 1,
        row: 1,
      },
      {
        id: 7,
        type: 'EmptyFlux2LatentImage',
        widgets: { batch_size: 1 },
        col: 2,
        row: 1,
      },
      [2, 'CLIP', 5, 'clip'],
      [6, 'width', 7, 'width'],
      [6, 'height', 7, 'height'],
      ...ideogram46MagicPrompt(6),
      ...ideogram46Tail(
        6,
        [7, 'LATENT', 25, 'latent_image'],
        [5, 'CONDITIONING', 24, 'conditioning'],
        [26, 'IMAGE', 27, 'images'],
      ),
    ]),
    inputs: [
      [30, 'value'],
      [31, 'value'],
      [28, 'value'],
      [15, 'steps'],
      [6, 'aspect_ratio'],
      [6, 'megapixels'],
      [1, 'unet_name'],
      [2, 'clip_name'],
    ],
    outputs: [27],
  },
  moss_t2i: {
    ...split([
      ...loaders(MOSS, 'moss_image'),
      {
        id: 5,
        type: 'CLIPTextEncode',
        title: 'Prompt',
        widgets: { text: '' },
        col: 1,
        row: 0,
      },
      {
        id: 11,
        type: 'CLIPTextEncode',
        title: 'Empty negative',
        widgets: { text: '' },
        col: 1,
        row: 2,
      },
      {
        id: 6,
        type: 'ResolutionSelector',
        title: 'Size',
        widgets: { aspect_ratio: '1:1 (Square)', megapixels: 1, multiple: 16 },
        col: 1,
        row: 1,
      },
      {
        id: 7,
        type: 'EmptyFlux2LatentImage',
        widgets: { batch_size: 1 },
        col: 2,
        row: 1,
      },
      [2, 'CLIP', 5, 'clip'],
      [2, 'CLIP', 11, 'clip'],
      [6, 'width', 7, 'width'],
      [6, 'height', 7, 'height'],
      ...mossTail(
        { steps: 25, cfg: 2.5, sampler_name: 'er_sde', scheduler: 'simple' },
        [1, 'MODEL', 8, 'model'],
        [7, 'LATENT', 8, 'latent_image'],
        [5, 'CONDITIONING', 8, 'positive'],
        [11, 'CONDITIONING', 8, 'negative'],
      ),
    ]),
    inputs: [
      [5, 'text'],
      [8, 'seed'],
      [8, 'steps'],
      [6, 'aspect_ratio'],
      [6, 'megapixels'],
      [1, 'unet_name'],
      [2, 'clip_name'],
    ],
    outputs: [10],
  },
  moss_edit: {
    ...split([
      ...loaders(MOSS, 'moss_image'),
      {
        id: 4,
        type: 'LoadImage',
        title: 'Input image',
        widgets: { image: 'example.png' },
        col: 0,
        row: 3,
      },
      {
        id: 12,
        type: 'LoraLoaderModelOnly',
        title: 'Edit LoRA',
        widgets: { lora_name: MOSS.lora.name, strength_model: 1 },
        model: MOSS.lora,
        col: 1,
        row: 5,
      },
      {
        id: 13,
        type: 'SkipLayerGuidanceDiTSimple',
        widgets: {
          double_layers: '',
          single_layers: '22',
          start_percent: 0,
          end_percent: 1,
        },
        col: 2,
        row: 5,
      },
      {
        id: 6,
        type: 'ImageScaleToTotalPixels',
        title: 'Size',
        widgets: {
          upscale_method: 'lanczos',
          megapixels: 1,
          resolution_steps: 16,
        },
        col: 1,
        row: 3,
      },
      { id: 14, type: 'GetImageSize', col: 1, row: 4 },
      {
        id: 7,
        type: 'EmptyFlux2LatentImage',
        widgets: { batch_size: 1 },
        col: 2,
        row: 4,
      },
      {
        id: 5,
        type: 'TextEncodeMOSSImageEdit',
        title: 'Prompt',
        widgets: {
          prompt: '',
          edit_format: 'Moss-Image-Edit',
          image_strength: 1,
        },
        col: 2,
        row: 0,
      },
      {
        id: 11,
        type: 'TextEncodeMOSSImageEdit',
        title: 'Negative',
        widgets: {
          prompt: 'nsfw, worst quality, bad anatomy, watermark, jpeg artifact',
          edit_format: 'Moss-Image-Edit',
          image_strength: 1,
        },
        col: 2,
        row: 2,
      },
      [1, 'MODEL', 12, 'model'],
      [12, 'MODEL', 13, 'model'],
      [4, 'IMAGE', 6, 'image'],
      [6, 'IMAGE', 14, 'image'],
      [14, 'width', 7, 'width'],
      [14, 'height', 7, 'height'],
      [2, 'CLIP', 5, 'clip'],
      [3, 'VAE', 5, 'vae'],
      [6, 'IMAGE', 5, 'images.image_0'],
      [2, 'CLIP', 11, 'clip'],
      [3, 'VAE', 11, 'vae'],
      [6, 'IMAGE', 11, 'images.image_0'],
      ...mossTail(
        { steps: 30, cfg: 4, sampler_name: 'euler', scheduler: 'normal' },
        [13, 'MODEL', 8, 'model'],
        [7, 'LATENT', 8, 'latent_image'],
        [5, 'CONDITIONING', 8, 'positive'],
        [11, 'CONDITIONING', 8, 'negative'],
      ),
    ]),
    inputs: [
      [5, 'prompt'],
      [4, 'image'],
      [8, 'seed'],
      [8, 'steps'],
      [6, 'megapixels'],
      [1, 'unet_name'],
      [2, 'clip_name'],
    ],
    outputs: [10],
  },
  // The edit keeps the picture's aspect: it is scaled to `megapixels` in steps of 32, and Snapback puts back the
  // pixels the edit did not change.
  ideogram46_edit: {
    ...split([
      ...loaders(IDEOGRAM46, 'ideogram4'),
      {
        id: 4,
        type: 'LoadImage',
        title: 'Input image',
        widgets: { image: 'example.png' },
        col: 0,
        row: 3,
      },
      { id: 5, type: 'CLIPTextEncode', col: 1, row: 0 },
      {
        id: 6,
        type: 'ImageScaleToTotalPixels',
        title: 'Size',
        widgets: {
          upscale_method: 'lanczos',
          megapixels: 1,
          resolution_steps: 32,
        },
        col: 1,
        row: 3,
      },
      { id: 11, type: 'GetImageSize', col: 1, row: 4 },
      {
        id: 13,
        type: 'ReferenceMultiLatent',
        title: 'Reference',
        widgets: { resolution: 'keep resolution' },
        col: 2,
        row: 0,
      },
      {
        id: 29,
        type: 'Ideogram46Snapback',
        title: 'Keep unchanged pixels',
        col: 6,
        row: 0,
      },
      [2, 'CLIP', 5, 'clip'],
      [4, 'IMAGE', 6, 'image'],
      [6, 'IMAGE', 11, 'image'],
      [5, 'CONDITIONING', 13, 'positive'],
      [3, 'VAE', 13, 'vae'],
      [6, 'IMAGE', 13, 'images.image0'],
      [26, 'IMAGE', 29, 'image'],
      [6, 'IMAGE', 29, 'reference'],
      ...ideogram46MagicPrompt(11, 6),
      ...ideogram46Tail(
        11,
        [13, 'empty_latent', 25, 'latent_image'],
        [13, 'positive', 24, 'conditioning'],
        [29, 'IMAGE', 27, 'images'],
      ),
    ]),
    inputs: [
      [30, 'value'],
      [4, 'image'],
      [31, 'value'],
      [28, 'value'],
      [15, 'steps'],
      [6, 'megapixels'],
      [1, 'unet_name'],
      [2, 'clip_name'],
    ],
    outputs: [27],
  },
};

const only = process.argv[2];
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage();
await page.goto(`${base}/`, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.app && window.app.graph, null, {
  timeout: 60000,
});

for (const [name, spec] of Object.entries(WORKFLOWS)) {
  if (only && name !== only) continue;
  const result = await page.evaluate(
    ({ name, spec }) => {
      const { app, LiteGraph } = window;
      app.graph.clear();
      const byId = new Map();
      for (const n of spec.nodes) {
        const node = LiteGraph.createNode(n.type);
        if (!node) return { error: `node type ${n.type} is not installed` };
        node.id = n.id;
        if (n.title) node.title = n.title;
        node.pos = [40 + n.col * 380, 40 + n.row * 260];
        app.graph.add(node);
        byId.set(n.id, node);
        for (const [key, value] of Object.entries(n.widgets ?? {})) {
          const [widget, control] = key.split(':');
          const w = node.widgets?.find((x) => x.name === widget);
          if (!w) return { error: `${n.type} has no widget ${widget}` };
          if (control) {
            // The control combo is linked to its value widget; its name varies
            // ("control_after_generate", or its default such as "fixed").
            const c =
              w.linkedWidgets?.find((x) => x.type === 'combo') ??
              node.widgets.find((x) => x.name === 'control_after_generate');
            if (!c)
              return { error: `${n.type}.${widget} has no control widget` };
            c.value = value;
          } else {
            w.value = value;
          }
        }
        if (n.model) node.properties.models = [n.model];
      }
      for (const [from, out, to, input] of spec.links) {
        const a = byId.get(from);
        const b = byId.get(to);
        const o = a.outputs.findIndex((s) => s.name === out);
        let i = b.inputs.findIndex((s) => s.name === input);
        if (i < 0 && b.widgets?.some((w) => w.name === input)) {
          b.convertWidgetToInput?.(b.widgets.find((w) => w.name === input));
          i = b.inputs.findIndex((s) => s.name === input);
        }
        if (o < 0 || i < 0)
          return {
            error: `link ${from}.${out} -> ${to}.${input}: no such slot`,
          };
        if (!a.connect(o, b, i))
          return { error: `link ${from}.${out} -> ${to}.${input} refused` };
      }
      app.graph.extra.linearData = {
        inputs: spec.inputs,
        outputs: spec.outputs,
      };
      const wf = app.graph.serialize();
      return { wf, name };
    },
    { name, spec },
  );
  if (result.error) {
    console.log(`${name}: ERROR ${result.error}`);
    process.exitCode = 1;
    continue;
  }
  writeFileSync(
    path.join(outDir, `${name}.app.json`),
    `${JSON.stringify(result.wf, null, 2)}\n`,
  );
  console.log(
    `${name}: ${result.wf.nodes.length} nodes, ${result.wf.links.length} links`,
  );
}
await browser.close();
