export const batchDuration = 3000;
const avifType = "image/avif";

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
}

export function planPaste(request: Request, accepts: (name: string, type: string) => boolean) {
  const { input, source, target, allowedInputKinds, requiredFileCount } = request;
  if (source !== "paste" || target !== "editor" || input.kind !== "files" ||
      (allowedInputKinds && !allowedInputKinds.includes("files")) ||
      (requiredFileCount !== undefined && requiredFileCount !== input.files.length)) return;

  const files = input.files.slice();
  const jobs: (Conversion & { index: number })[] = [];
  files.forEach((file, index) => {
    if (!file.name || !accepts(file.name, file.type)) return;
    const dot = file.name.lastIndexOf(".");
    const name = (dot < 0 ? file.name : file.name.slice(0, dot)) + ".avif";
    if (accepts(name, avifType)) jobs.push({ file, name, index });
  });
  if (jobs.length) return { files, jobs };
}

export function candidateFile(bytes: Uint8Array, { file, name }: Conversion) {
  if (!bytes.length || 10 * bytes.length > 9 * file.size) return;
  return new File([new Uint8Array(bytes)], name, { type: avifType });
}
