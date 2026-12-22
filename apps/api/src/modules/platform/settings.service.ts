import { db } from "@mnalesh/database";
import type { z } from "zod";
import type { platformSettingsSchema } from "@mnalesh/validators";

export type PlatformSettings = {
  deliveryFeeCents: number;
  freeDeliveryThresholdCents: number;
  announcementEn: string | null;
  announcementAm: string | null;
  supportEmail: string | null;
  supportPhone: string | null;
};

export const DEFAULT_SETTINGS: PlatformSettings = {
  deliveryFeeCents: 15_000, // 150 ETB
  freeDeliveryThresholdCents: 200_000, // 2,000 ETB
  announcementEn: null,
  announcementAm: null,
  supportEmail: null,
  supportPhone: null,
};

const SETTINGS_KEY = "platform";

export async function getSettings(): Promise<PlatformSettings> {
  const row = await db.platformSetting.findUnique({ where: { key: SETTINGS_KEY } });
  return { ...DEFAULT_SETTINGS, ...((row?.value as Partial<PlatformSettings> | undefined) ?? {}) };
}

export async function updateSettings(input: z.output<typeof platformSettingsSchema>, actorId: string) {
  const current = await getSettings();
  const next: PlatformSettings = {
    ...current,
    ...(input.deliveryFee !== undefined ? { deliveryFeeCents: input.deliveryFee } : {}),
    ...(input.freeDeliveryThreshold !== undefined ? { freeDeliveryThresholdCents: input.freeDeliveryThreshold } : {}),
    ...("announcementEn" in input ? { announcementEn: input.announcementEn ?? null } : {}),
    ...("announcementAm" in input ? { announcementAm: input.announcementAm ?? null } : {}),
    ...("supportEmail" in input ? { supportEmail: input.supportEmail ?? null } : {}),
    ...("supportPhone" in input ? { supportPhone: input.supportPhone ?? null } : {}),
  };
  await db.platformSetting.upsert({
    where: { key: SETTINGS_KEY },
    create: { key: SETTINGS_KEY, value: next, updatedById: actorId },
    update: { value: next, updatedById: actorId },
  });
  return next;
}

/** Delivery fee is decided on the server from settings — never accepted from the client. */
export function deliveryFeeFor(subtotalCents: number, settings: PlatformSettings): number {
  if (subtotalCents <= 0) return 0;
  return subtotalCents >= settings.freeDeliveryThresholdCents ? 0 : settings.deliveryFeeCents;
}
