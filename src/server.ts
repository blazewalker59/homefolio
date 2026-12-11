/**
 * Custom TanStack Start server entry.
 *
 * TanStack Start auto-resolves an optional `src/server.{ts,tsx}` entry and
 * uses its default export as the Worker's `fetch` handler. We pull that lever
 * here for two reasons:
 *
 * 1. Pre-dispatch `/api/auth/*` to Better Auth and `/api/documents/*` to the
 *    document reader, before falling through to the default stream handler for
 *    SSR. This version of Start does not expose a public "API route"
 *    primitive, so overriding the server entry is the supported escape hatch.
 *
 * 2. Capture the Cloudflare `env` — the D1 binding lives there and nowhere
 *    else. Under the old Neon setup the database was reachable from a
 *    connection string, so any code path could build a client from
 *    `process.env`; a binding is only handed to the Worker's fetch invocation.
 *    We stash it in an AsyncLocalStorage scope (see `src/db/client.ts`) so
 *    server functions running downstream of this request can call `getDb()`
 *    without threading `env` through every signature.
 *
 * AsyncLocalStorage (rather than a module-level global) is what makes this
 * safe under concurrency: one isolate serves many overlapping requests, and a
 * plain global would let request B's env leak into request A's continuation.
 * A module-level fallback is still set for contexts that run outside the ALS
 * scope, but the per-request store always wins.
 *
 * The signature is now `(request, env, ctx)` — the real Worker fetch shape.
 * Under the previous Nitro `cloudflare-module` preset this entry was NOT the
 * literal Worker export: Nitro wrapped it and called `nitroApp.fetch(request)`
 * with the request alone, so `env` arrived undefined and had to be recovered
 * from `globalThis.__env__`. @cloudflare/vite-plugin removes that indirection
 * — this module is the Worker, and env is passed in properly.
 */

import {
  createStartHandler,
  defaultStreamHandler,
} from "@tanstack/react-start/server";
import type { CloudflareEnv } from "@/db/client";
import { getAuth } from "@/lib/auth/server";
import { initStorageProvider } from "@/lib/storage";
import { downloadByStorageKey } from "@/lib/document";
import { serverRequestContext, setWorkerEnv } from "@/db/client";

const startFetch = createStartHandler(defaultStreamHandler) as (
  request: Request,
  env: CloudflareEnv,
  ctx: ExecutionContext,
) => Promise<Response>;

// Cheap prefix check — Better Auth's default `basePath` is `/api/auth`.
// Keeping it literal rather than importing from Better Auth avoids pulling
// the auth module into every static-asset cold start.
function isAuthRequest(request: Request): boolean {
  const { pathname } = new URL(request.url);
  return pathname === "/api/auth" || pathname.startsWith("/api/auth/");
}

const DOCUMENTS_PREFIX = "/api/documents/";

function isDocumentRequest(request: Request): boolean {
  return new URL(request.url).pathname.startsWith(DOCUMENTS_PREFIX);
}

/**
 * Serve a stored document. `getSignedUrl` returns `/api/documents/{key}`, so
 * this resolves that key back to bytes and streams them with the right
 * content type.
 *
 * NOTE: this matches the existing placeholder URL scheme, which is not signed
 * — anyone with the exact storage key (only handed out to authenticated users
 * via getDocumentUrlFn) can fetch it. Replace with real presigned URLs before
 * treating documents as private.
 */
async function serveDocument(request: Request): Promise<Response> {
  const { pathname } = new URL(request.url);
  const key = decodeURIComponent(pathname.slice(DOCUMENTS_PREFIX.length));
  const doc = await downloadByStorageKey(key);
  if (!doc) return new Response("Document not found", { status: 404 });

  return new Response(doc.content, {
    headers: {
      "Content-Type": doc.mimeType,
      "Content-Disposition": `inline; filename="${doc.filename.replace(/["\\\r\n]/g, "")}"`,
      // Storage keys are unique per upload, so the bytes never change.
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}

/**
 * Liveness + D1 reachability for the post-deploy smoke check. Unauthenticated
 * and cheap: one `SELECT 1`, no user data, never cached.
 */
async function health(env: CloudflareEnv): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  try {
    await env.DB.prepare("SELECT 1").first();
    return Response.json({ ok: true, db: "ok" }, { headers });
  } catch {
    return Response.json({ ok: false, db: "error" }, { status: 503, headers });
  }
}

async function fetch(
  request: Request,
  env: CloudflareEnv,
  ctx: ExecutionContext,
): Promise<Response> {
  if (new URL(request.url).pathname === "/health") return health(env);

  // Fallback for anything that escapes the ALS scope below.
  setWorkerEnv(env);

  // Wire up R2-backed document storage. This now runs in local dev too:
  // @cloudflare/vite-plugin serves dev inside workerd, so miniflare provides
  // a real local R2 bucket for the DOCUMENTS_BUCKET binding — the same code
  // path as production, rather than the filesystem fallback the Node dev
  // server needed.
  if (env.DOCUMENTS_BUCKET) {
    initStorageProvider(env.DOCUMENTS_BUCKET);
  }

  // Better Auth's handler is invoked inside the context too — it resolves the
  // session out of D1, so it needs the binding just like a server function.
  return serverRequestContext.run(
    { headers: request.headers, env },
    async () => {
      if (isAuthRequest(request)) {
        const auth = await getAuth();
        return auth.handler(request);
      }
      if (isDocumentRequest(request)) {
        return serveDocument(request);
      }
      return startFetch(request, env, ctx);
    },
  );
}

export default { fetch };
