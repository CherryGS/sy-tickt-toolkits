export const batchDuration = 3000;
const avifType = "image/avif";

export interface AvifOptions {
  paste: boolean;
  manual: boolean;
  q: number;
  save: number;
  min: number;
  notice: "detailed" | "compact" | "errors";
}

export const defaults: AvifOptions = { paste: true, manual: true, q: 50, save: 10, min: 0, notice: "detailed" };

interface Request {
  source: string;
  target: string;
  input: { kind: "files"; files: File[] } | { kind: "local-files" };
  allowedInputKinds?: string[];
  requiredFileCount?: number;
}

export interface Conversion {
  file: File;
  name: string;
  manual?: boolean;
  quality?: number;
  minimumSaving?: number;
}

export type Outcome = File | "unsupported" | "unknown" | "skipped" | "insufficient" | "failed" | "unavailable" | "timeout";

export function avifName(filename: string) {
  const dot = filename.lastIndexOf(".");
  return (dot < 0 ? filename : filename.slice(0, dot)) + ".avif";
}

export function planPaste(request: Request, accepts: (name: string, type: string) => boolean, options = defaults) {
  const { input, source, target, allowedInputKinds, requiredFileCount } = request;
  if (!options.paste || source !== "paste" || target !== "editor" || input.kind !== "files" ||
      (allowedInputKinds && !allowedInputKinds.includes("files")) ||
      (requiredFileCount !== undefined && requiredFileCount !== input.files.length)) return;

  const files = input.files.slice();
  const jobs: (Conversion & { index: number })[] = [];
  const outcomes: Outcome[] = [];
  files.forEach((file, index) => {
    if (!file.name || !accepts(file.name, file.type)) return;
    const name = avifName(file.name);
    if (!accepts(name, avifType)) return;
    if (file.size < options.min * 1024) outcomes[index] = "skipped";
    else jobs.push({ file, name, index, quality: options.q, minimumSaving: options.save });
  });
  if (jobs.length || outcomes.length) return { files, jobs, outcomes };
}

export function candidateFile(bytes: Uint8Array, { file, name, manual, minimumSaving = defaults.save }: Conversion) {
  if (!bytes.length || bytes.length >= file.size ||
      (!manual && 100 * bytes.length > (100 - minimumSaving) * file.size)) return;
  return new File([new Uint8Array(bytes)], name, { type: avifType });
}
