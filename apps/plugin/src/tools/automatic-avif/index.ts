/// <reference types="vite/client" />
export { planPaste, batchDuration, avifName, defaults, type AvifOptions, type Conversion, type Outcome } from "./selection";
export { assetURL, imagePath, ManualConversions, manualDuration } from "./manual";
export { pasteNotice, type Notice } from "./results";
export { default as workerPath } from "./convert.worker.ts?worker&url";
