import { spawn } from "node:child_process";
const children = ["api", "ui"].map((cwd) => spawn("bun", ["run", "dev"], {
  cwd: new URL(`../${cwd}/`, import.meta.url), stdio: "inherit", env: process.env,
}));
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill("SIGTERM");
  process.exitCode = code;
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stop());
for (const child of children) {
  child.on("error", (error) => { console.error(error); stop(1); });
  child.on("exit", (code) => stop(code ?? 0));
}
