import type { APIFormData, IAssetUploadDecision, IEventBusMap, Plugin, UploadAssetRequestInput } from "siyuan";
import { t } from "../locale";
import {
  assetURL, avifName, batchDuration, imagePath, ManualConversions, manualDuration, pasteNotice, planPaste,
  defaults, workerPath, type AvifOptions, type Conversion, type Notice, type Outcome,
} from "../tools/automatic-avif";

type Request = IEventBusMap["before-upload-assets"];
type ImageMenu = IEventBusMap["open-menu-image"];
type Host = Pick<typeof import("siyuan"), "fetchSyncPost" | "showMessage" | "hideMessage">;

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

// Each request gets one worker. Keep the deadline on the editor thread
// so synchronous WebAssembly cannot delay fallback or another request.
function runWorker(url: string, jobs: Conversion[], signal: AbortSignal, deadline: number) {
  return new Promise<Outcome[]>(resolve => {
    const results: Outcome[] = [];
    let worker: Worker | undefined;
    let done = false;
    const timer = setTimeout(() => finish("timeout"), Math.max(0, deadline - performance.now()));
    const stop = () => finish("unavailable");
    signal.addEventListener("abort", stop);

    function finish(missing: "timeout" | "unavailable") {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      worker?.terminate();
      while (results.length < jobs.length) results.push(missing);
      resolve(results);
    }

    function next() {
      if (signal.aborted || results.length === jobs.length) return stop();
      if (performance.now() >= deadline) return finish("timeout");
      try {
        worker!.postMessage(jobs[results.length]);
      } catch {
        stop();
      }
    }

    try {
      worker = new Worker(url);
      worker.onerror = worker.onmessageerror = stop;
      worker.onmessage = ({ data }: MessageEvent<Outcome>) => {
        if (done) return;
        if (signal.aborted) return stop();
        if (performance.now() >= deadline) return finish("timeout");
        results.push(data);
        next();
      };
      next();
    } catch {
      stop();
    }
  });
}

function selectedImage({ element, protyle }: ImageMenu) {
  const image = element.querySelector("img");
  const source = image?.dataset.src;
  const path = source && imagePath(source);
  const block = element.closest<HTMLElement>("[data-node-id]");
  const blockID = block?.dataset.nodeId;
  const notebook = protyle.notebookId;
  const rootID = protyle.block?.rootID;
  if (!image || !path || !blockID || !notebook || !rootID) return;

  function current() {
    const editor = protyle.wysiwyg?.element;
    const book = window.siyuan.notebooks?.find(item => item.id === notebook);
    return window.siyuan.config?.readonly === false && !window.siyuan.isPublish &&
      book?.closed === false && !book.encrypted && protyle.disabled === false && !protyle.lite &&
      protyle.notebookId === notebook && protyle.block?.rootID === rootID &&
      !!editor && editor.contains(element) && element.isConnected &&
      !element.closest('[data-readonly="true"], .protyle-wysiwyg__embed, .mindmap-view__preview-block, [data-type="NodeBlockQueryEmbed"]') &&
      element.closest("[data-node-id]") === block && block?.dataset.nodeId === blockID &&
      element.querySelector("img") === image && image?.dataset.src === source;
  }
  if (current()) return { path, notebook, rootID, blockID, current };
}

async function readAsset(path: string, signal: AbortSignal) {
  const response = await fetch("/" + assetURL(path), { signal, cache: "no-store", redirect: "error", mode: "same-origin" });
  if (response.status !== 200) throw new Error("Cannot read image");
  return new Uint8Array(await response.arrayBuffer());
}

export function connectAutomaticAvif(plugin: Plugin, host: Host, options: () => AvifOptions = () => defaults) {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const manual = new ManualConversions();
  // The host evaluates index.js as CommonJS. Resolve the emitted worker
  // against its authenticated plugin route.
  const url = "/plugins/" + encodeURIComponent(plugin.name) + workerPath;
  let button: HTMLElement | undefined;
  let menuVersion = 0;

  function notify(notice: Notice | undefined, id?: string) {
    if (!signal.aborted && notice) {
      host.showMessage(notice.text, notice.error ? 5000 : 3000, notice.error ? "error" : "info", id);
    }
  }

  function beforeUpload({ detail }: CustomEvent<Request>) {
    const deadline = performance.now() + batchDuration;
    if (detail.signal.aborted || signal.aborted) return;
    const settings = { ...options() };
    const batch = planPaste(detail, uploadFilter(detail.protyle?.options?.upload?.accept), settings);
    if (!batch) return;
    const { files, jobs, outcomes } = batch;
    if (!jobs.length) {
      notify(pasteNotice(files, outcomes, settings));
      return;
    }
    const originals = files.slice();
    const combined = AbortSignal.any([signal, detail.signal]);
    const response = runWorker(url, jobs, combined, deadline).then<IAssetUploadDecision>(results => {
      if (detail.signal.aborted) return { action: "cancel" };
      jobs.forEach(({ index }, i) => {
        const result = results[i]!;
        outcomes[index] = result;
        if (result instanceof File) files[index] = result;
      });
      return { action: "replace", input: { kind: "files", files } };
    });
    detail.respondWith(response);
    void response.then(() => {
      if (!combined.aborted) notify(pasteNotice(originals, outcomes, settings));
    });
  }

  async function convert(path: string, deadline: number, quality: number) {
    const read = new AbortController();
    const timeout = setTimeout(() => read.abort(), Math.max(0, deadline - performance.now()));
    const name = path.slice(path.lastIndexOf("/") + 1);
    try {
      const bytes = await readAsset(path, AbortSignal.any([signal, read.signal]));
      const file = new File([bytes], name);
      const job = { file, manual: true, name: avifName(name), quality };
      if (read.signal.aborted || performance.now() >= deadline) return "timeout" as const;
      signal.throwIfAborted();
      const [result] = await runWorker(url, [job], signal, deadline);
      return result instanceof File ? { file, candidate: result } : result!;
    } catch (error) {
      if (read.signal.aborted) return "timeout" as const;
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  function openMenu({ detail }: CustomEvent<ImageMenu>) {
    const version = ++menuVersion;
    if (signal.aborted || !options().manual) return;
    const image = selectedImage(detail);
    if (!image) return;
    const { path } = image;
    detail.menu.addItem({
      label: t("转换为 AVIF", "Convert to AVIF"),
      bind: item => { button = item; },
      click() {
        if (signal.aborted || version !== menuVersion) return;
        menuVersion++;
        const deadline = performance.now() + manualDuration;
        const { manual: enabled, q, notice } = options();
        if (!enabled) return;
        button = undefined;
        const work = manual.start({ ...image, current: () => !signal.aborted && image.current() }, {
          convert: () => convert(path, deadline, q),
          async upload(file) {
            const form = new FormData() as APIFormData<UploadAssetRequestInput>;
            form.append("file[]", file);
            const response = await host.fetchSyncPost("/api/asset/upload", form, undefined, false, signal);
            if (response.code !== 0) throw new Error("Upload failed");
            return response.data;
          },
          async matches(asset, file) {
            const bytes = await readAsset(asset, signal);
            if (bytes.length !== file.size) return false;
            const expected = new Uint8Array(await file.arrayBuffer());
            return bytes.every((value, index) => value === expected[index]);
          },
          async relink(destination, dryRun) {
            const mappings = [{ oldPath: assetURL(path), newPath: assetURL(destination) }];
            const response = await host.fetchSyncPost("/api/asset/relinkAsset", { mappings, dryRun }, undefined, false, signal);
            if (response.code !== 0) throw new Error("Relink failed");
            return response.data;
          },
        }, notice);
        if (!work) return;

        let progress: string | undefined;
        const timer = notice === "errors" ? undefined :
          setTimeout(() => { progress = host.showMessage(t("正在转换为 AVIF…", "Converting to AVIF…"), -1); }, 1000);
        function cancel() {
          clearTimeout(timer);
          if (progress) host.hideMessage(progress);
        }
        signal.addEventListener("abort", cancel, { once: true });
        void work.then(result => {
          clearTimeout(timer);
          signal.removeEventListener("abort", cancel);
          notify(result, progress);
        });
      },
    });
  }

  plugin.eventBus.on("before-upload-assets", beforeUpload);
  plugin.eventBus.on("open-menu-image", openMenu);
  return () => {
    plugin.eventBus.off("before-upload-assets", beforeUpload);
    plugin.eventBus.off("open-menu-image", openMenu);
    button?.remove();
    lifetime.abort();
  };
}
