import { createPaymentGateway, type PaymentGateway } from "./integrations/chapa/chapa.client";
import { createMailer, type Mailer } from "./integrations/mail/mailer";
import { createStorageDriver, type StorageDriver } from "./integrations/storage/storage";

/**
 * External service instances. Created lazily from the environment; tests replace them with
 * `overrideServices` (e.g. a fake payment gateway) without touching module internals.
 */
type Services = { payments: PaymentGateway; storage: StorageDriver; mailer: Mailer };

let services: Services | null = null;

export function getServices(): Services {
  services ??= { payments: createPaymentGateway(), storage: createStorageDriver(), mailer: createMailer() };
  return services;
}

export function overrideServices(partial: Partial<Services>): void {
  services = { ...getServices(), ...partial };
}
