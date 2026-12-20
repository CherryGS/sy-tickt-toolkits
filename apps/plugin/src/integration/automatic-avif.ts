import type { IAssetUploadDecision, IEventBusMap, Plugin } from "siyuan";
import { batchDuration, planPaste, workerPath } from "../tools/automatic-avif";

type Request = IEventBusMap["before-upload-assets"];

// SiYuan 3.9.0 validateFile compares extensions case-insensitively, but
// compares only the part before '/' for every non-extension entry.
function uploadFilter(accept = "") {
  const rules = accept.split(",").map(rule => rule.trim());
  return (name: string, type: string) => {
    const dot = name.lastIndexOf(".");
    const extension = dot === -1 ? "" : name.slice(dot).toLowerCase();
    return !accept || rules.some(rule => rule.startsWith(".")
      ? extension === rule.toLowerCase()
      : type.split("/")[0] === rule.split("/")[0]);
  };
}

export function connectAutomaticAvif(plugin: Plugin) {
  const pending = new Set<() => void>();

  function beforeUpload({ detail }: CustomEvent<Request>) {
    const deadline = performance.now() + batchDuration;
    const { signal } = detail;
    if (signal.aborted) return;
    const batch = planPaste(detail, uploadFilter(detail.protyle?.options?.upload?.accept));
    if (!batch) return;
    const { files, jobs } = batch;

    // Each request gets its own worker. The editor owns the clock so
    // synchronous WebAssembly cannot delay a timeout or block another batch.
    detail.respondWith(new Promise<IAssetUploadDecision>(resolve => {
      let worker: Worker | undefined;
      let current = 0;
      const timer = setTimeout(finish, Math.max(0, deadline - performance.now()));
      pending.add(finish);
      signal.addEventListener("abort", finish);

      function finish() {
        if (!pending.delete(finish)) return;
        clearTimeout(timer);
        signal.removeEventListener("abort", finish);
        worker?.terminate();
        resolve(signal.aborted ? { action: "cancel" } :
          { action: "replace", input: { kind: "files", files } });
      }

      function next() {
        const job = jobs[current];
        if (!worker || !job || signal.aborted || performance.now() >= deadline) return finish();
        try {
          worker.postMessage(job);
        } catch {
          finish();
        }
      }
      try {
        // SiYuan evaluates index.js as CommonJS. Resolve the emitted
        // worker against its authenticated plugin route, not the editor.
        worker = new Worker(`/plugins/${encodeURIComponent(plugin.name)}${workerPath}`);
        worker.onerror = worker.onmessageerror = finish;
        worker.onmessage = ({ data }: MessageEvent<File | null>) => {
          if (!pending.has(finish)) return;
          if (signal.aborted || performance.now() >= deadline) return finish();
          const job = jobs[current++]!;
          if (data instanceof File) files[job.index] = data;
          next();
        };
        next();
      } catch {
        finish();
      }
    }));
  }

  plugin.eventBus.on("before-upload-assets", beforeUpload);
  return () => {
    plugin.eventBus.off("before-upload-assets", beforeUpload);
    pending.forEach(finish => finish());
  };
}
