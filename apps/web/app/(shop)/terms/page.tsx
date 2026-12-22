import type { Metadata } from "next";
import { StaticPage } from "@/components/views/static-page";

export const metadata: Metadata = { title: "Terms of service" };

export default function TermsPage() {
  return (
    <StaticPage title="Terms of service" updated="22 December 2026">
      <p>These terms govern your use of Mnalesh, an online marketplace connecting buyers with independent sellers in Ethiopia. This is a template for the operator to review with legal counsel before launch.</p>
      <h2>Accounts</h2>
      <p>You must provide accurate information and keep your password secure. We may suspend accounts that break these terms or the law.</p>
      <h2>Buying</h2>
      <p>Prices are set by sellers and shown in Ethiopian Birr (ETB) including the delivery fee shown at checkout. An order is confirmed only after its payment is verified with our payment provider, Chapa.</p>
      <h2>Selling</h2>
      <p>Sellers must be approved, list only items they are legally allowed to sell, describe them accurately, and fulfil paid orders promptly. Mnalesh may remove listings that violate these terms.</p>
      <h2>Payments and refunds</h2>
      <p>Payments are processed by Chapa Financial Technologies. Refunds for cancelled paid items are issued to the original payment method through Chapa.</p>
      <h2>Liability</h2>
      <p>Sellers are responsible for the items they sell. Mnalesh provides the platform and payment verification and is not the seller of record.</p>
    </StaticPage>
  );
}
