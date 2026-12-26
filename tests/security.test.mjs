import assert from "node:assert/strict";
import test from "node:test";
import { openResume, sealPending } from "../src/lib/multi-model/resume-seal.ts";
import { assertSafeEndpoint, assertSafeResolution } from "../src/lib/endpoint-guard.ts";
import { sameDestination } from "../src/lib/key-reuse.ts";
import { engineeringWorkspaceAllowed, localBinariesAllowed, signupAllowed } from "../src/lib/local-only.ts";

const image = { data: "aW1hZ2U=", mimeType: "image/png" };
const pending = () => ({
  stepId: "s1",
  prompt: "p",
  resumeContext: {
    stage: "specialist",
    hostAssignment: { modelName: "m", apiKey: "sk-secret-value" },
    messages: [{ role: "user", content: "private text", image }, { role: "assistant", content: "routed" }],
    baseMessages: [{ role: "user", content: "private text", image }],
  },
});

test("resume state sent to the browser has no API key or readable context", () => {
  const out = sealPending("u1", pending()).resumeContext;
  assert.deepEqual(Object.keys(out).sort(), ["messages", "sealed"]);
  assert.doesNotMatch(JSON.stringify(out), /sk-secret|private text|specialist/);
});

test("the browser still finds the image the same way it did before", () => {
  const out = sealPending("u1", pending()).resumeContext;
  assert.deepEqual([...out.messages].reverse().find((m) => m.role === "user").image, image);
});

test("resume restores the context and images, without the key", () => {
  const out = sealPending("u1", pending()).resumeContext;
  const ctx = openResume("u1", "s1", JSON.parse(JSON.stringify(out)));
  assert.equal(ctx.stage, "specialist");
  assert.deepEqual(ctx.messages[0].image, image);
  assert.deepEqual(ctx.baseMessages[0].image, image);
  assert.equal(ctx.hostAssignment.apiKey, undefined);
});

test("forged, altered or borrowed resume state is rejected", () => {
  const out = sealPending("u1", pending()).resumeContext;
  const flipped = Buffer.from(out.sealed, "base64");
  flipped[flipped.length - 1] ^= 1;
  assert.throws(() => openResume("u1", "s1", { stage: "specialist", specialistId: "engineering" }));
  assert.throws(() => openResume("u1", "s1", { ...out, sealed: flipped.toString("base64") }));
  assert.throws(() => openResume("u2", "s1", out));
  assert.throws(() => openResume("u1", "s2", out));
  assert.throws(() => openResume("u1", "s1", { ...out, messages: [{ role: "user", image: { ...image, data: "b3RoZXI=" } }] }));
});

test("endpoint guard handles mapped, dotted and unspecified addresses", () => {
  for (const u of ["http://[::ffff:127.0.0.1]", "http://[::ffff:169.254.169.254]", "http://localhost.", "http://[::]", "http://100.100.100.200"]) {
    assert.throws(() => assertSafeEndpoint(u, true, "production"), u);
  }
  assert.ok(assertSafeEndpoint("http://127.0.0.1:11434", false, "production"));
  assert.ok(assertSafeEndpoint("http://localhost:11434", false, "production"));
});

test("server file access and local programs are off on hosted deployments", () => {
  const hosted = { VERCEL: "1", NODE_ENV: "production", NOX_LOCAL_TERMINAL: "1" };
  assert.equal(engineeringWorkspaceAllowed(hosted), false);
  assert.equal(localBinariesAllowed(hosted), false);
  assert.equal(engineeringWorkspaceAllowed({}), false);
  assert.equal(engineeringWorkspaceAllowed({ NOX_LOCAL_TERMINAL: "1" }), true);
  assert.equal(localBinariesAllowed({ NODE_ENV: "development" }), false);
  assert.equal(localBinariesAllowed({ NOX_LOCAL_TERMINAL: "1" }), true);
  assert.equal(localBinariesAllowed({ NODE_ENV: "production" }), false);
});

test("saved keys are only reused for the same provider and endpoint", () => {
  const saved = { provider: "openai", connectionType: "API", apiEndpoint: "https://a.example/v1" };
  assert.equal(sameDestination(saved, { ...saved, apiEndpoint: "https://a.example/v1/" }), true);
  assert.equal(sameDestination(saved, { ...saved, apiEndpoint: "https://evil.example/v1" }), false);
  assert.equal(sameDestination(saved, { ...saved, apiEndpoint: undefined, endpoint: "https://evil.example" }), false);
  assert.equal(sameDestination(saved, { ...saved, provider: "groq" }), false);
});

test("more private forms and query strings are rejected", () => {
  for (const u of ["http://100.64.0.1", "http://[::127.0.0.1]", "http://[fe90::1]", "http://[64:ff9b::a9fe:a9fe]", "http://10.0.0.1/x?y="]) {
    assert.throws(() => assertSafeEndpoint(u, true, "production"), u);
  }
});

test("a server that runs local programs accepts only its first account", () => {
  assert.equal(signupAllowed(0, { NOX_LOCAL_TERMINAL: "1" }), true);
  assert.equal(signupAllowed(1, { NOX_LOCAL_TERMINAL: "1" }), false);
  assert.equal(signupAllowed(1, {}), true);
  assert.equal(signupAllowed(1, { NOX_LOCAL_TERMINAL: "1", VERCEL: "1" }), true);
});

test("domain names pointing inside the network are refused in production", async () => {
  const to = (...addresses) => async () => addresses.map((address) => ({ address }));
  for (const address of ["127.0.0.1", "10.0.0.5", "169.254.169.254", "::1", "fd00::1", "::ffff:127.0.0.1"]) {
    await assert.rejects(assertSafeResolution("https://evil.example/v1", to("93.184.216.34", address), "production"), address);
  }
  await assertSafeResolution("https://api.example.com/v1", to("93.184.216.34", "2606:4700::1111"), "production");
  await assertSafeResolution("https://evil.example", to("127.0.0.1"), "development");
});
