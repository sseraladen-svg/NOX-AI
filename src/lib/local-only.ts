// Features that write files or run programs on the server are only safe on your own machine.
// Pure module so it can be unit-tested with node --test.
type Env = Record<string, string | undefined>;

/** Server-side Engineering file access: opt-in, like the Local shell. */
export function engineeringWorkspaceAllowed(env: Env = process.env): boolean {
  return !env.VERCEL && env.NOX_LOCAL_TERMINAL === "1";
}

/** llama.cpp, llamafile and qwen-code run a user-supplied program: opt-in only. */
export function localBinariesAllowed(env: Env = process.env): boolean {
  return !env.VERCEL && env.NOX_LOCAL_TERMINAL === "1";
}

const SECRETS = ["AUTH_SECRET", "NOX_AI_SECRET", "DATABASE_URL", "POSTGRES_URL", "ELEVENLABS_API_KEY"];

/** Environment for child programs, without the server's own secrets. */
export function childEnv(env: Env = process.env): Env {
  return Object.fromEntries(Object.entries(env).filter(([k]) => !SECRETS.includes(k)));
}
