// Local image generation (SDXL Turbo / SD-Turbo) -- stub.
// Tracking: https://github.com/tech1tim/Project-Astral/issues/47

export interface GeneratedImage {
  id: string;
  prompt: string;
  negativePrompt?: string;
  seed: number;
  steps: number;
  cfg: number;
  width: number;
  height: number;
  model: "sdxl-turbo" | "sd-1.5-turbo";
  blob: Blob;
  createdAt: number;
  galleryImageId?: string;  // link to Image Gallery
}

const DATABASE_NAME = "project-astral-image-gen";
export const DATABASE_VERSION = 1;

// TODO see issue #47 -- implement ONNX Runtime Web + WebGPU path for the
// browser build, Tauri sidecar wrapping stable-diffusion.cpp / diffusers
// for the desktop build, prompt + seed + steps + CFG controls, generation
// queue with progress, upscaling via Real-ESRGAN, and saving into the
// Image Gallery module.

export async function listGeneratedImages(): Promise<GeneratedImage[]> {
  // TODO see issue #47
  return [];
}

export function getDatabaseName(): string {
  return DATABASE_NAME;
}
