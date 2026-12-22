import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { env } from "../../config/env";
import { badGateway } from "../../common/errors";
import { logger } from "../../common/logger";
import type { ImageKind } from "../../middleware/upload";

export type StoredObject = { key: string; url: string };

export interface StorageDriver {
  readonly name: string;
  put(buffer: Buffer, kind: ImageKind, folder: string): Promise<StoredObject>;
  remove(key: string): Promise<void>;
}

const objectKey = (folder: string, kind: ImageKind) => `${folder}/${randomUUID()}.${kind.ext}`;

/** Development driver: writes to UPLOAD_DIR, served by the API under /uploads. */
export class LocalStorageDriver implements StorageDriver {
  readonly name = "local";
  constructor(
    private readonly root: string,
    private readonly publicBaseUrl: string,
  ) {}

  async put(buffer: Buffer, kind: ImageKind, folder: string): Promise<StoredObject> {
    const key = objectKey(folder, kind);
    const target = path.join(this.root, key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, buffer);
    return { key, url: `${this.publicBaseUrl}/uploads/${key}` };
  }

  async remove(key: string): Promise<void> {
    const target = path.resolve(this.root, key);
    // Guard against path traversal through crafted keys.
    if (!target.startsWith(path.resolve(this.root) + path.sep)) return;
    await unlink(target).catch(() => undefined);
  }
}

/** Production driver: Supabase Storage REST API, public bucket. No SDK needed. */
export class SupabaseStorageDriver implements StorageDriver {
  readonly name = "supabase";
  constructor(
    private readonly baseUrl: string,
    private readonly serviceKey: string,
    private readonly bucket: string,
  ) {}

  private headers(extra: Record<string, string> = {}) {
    return { Authorization: `Bearer ${this.serviceKey}`, apikey: this.serviceKey, ...extra };
  }

  async put(buffer: Buffer, kind: ImageKind, folder: string): Promise<StoredObject> {
    const key = objectKey(folder, kind);
    const res = await fetch(`${this.baseUrl}/storage/v1/object/${this.bucket}/${key}`, {
      method: "POST",
      headers: this.headers({ "Content-Type": kind.mime, "Cache-Control": "public, max-age=31536000, immutable" }),
      body: new Uint8Array(buffer),
    });
    if (!res.ok) {
      logger.error({ status: res.status, body: await res.text().catch(() => "") }, "Supabase upload failed");
      throw badGateway("Image upload failed. Please try again.");
    }
    return { key, url: `${this.baseUrl}/storage/v1/object/public/${this.bucket}/${key}` };
  }

  async remove(key: string): Promise<void> {
    const res = await fetch(`${this.baseUrl}/storage/v1/object/${this.bucket}`, {
      method: "DELETE",
      headers: this.headers({ "Content-Type": "application/json" }),
      body: JSON.stringify({ prefixes: [key] }),
    });
    if (!res.ok) logger.warn({ status: res.status, key }, "Supabase delete failed");
  }
}

export function createStorageDriver(): StorageDriver {
  if (env.STORAGE_DRIVER === "supabase") {
    return new SupabaseStorageDriver(
      env.SUPABASE_URL!.replace(/\/$/, ""),
      env.SUPABASE_SERVICE_ROLE_KEY!,
      env.SUPABASE_STORAGE_BUCKET,
    );
  }
  return new LocalStorageDriver(path.resolve(env.UPLOAD_DIR), env.API_PUBLIC_URL.replace(/\/$/, ""));
}
