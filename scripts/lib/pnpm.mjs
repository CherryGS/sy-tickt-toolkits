/** npm_execpath may point to a JS entry point or the standalone pnpm executable. */
export function pnpmInvocation(pnpm, args) {
  return /\.[cm]?js$/i.test(pnpm)
    ? { executable: process.execPath, parameters: [pnpm, ...args] }
    : { executable: pnpm, parameters: args };
}
