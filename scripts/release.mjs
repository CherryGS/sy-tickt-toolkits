import { resolve } from "node:path";
import { runPublishCli } from "./lib/publishing.mjs";

const repository = resolve(import.meta.dirname, "..");
runPublishCli(repository, process.argv.slice(2)).catch((error) => {
  console.error(`发布未完成：${error.message}`);
  process.exitCode = 1;
});
