import type { Metadata } from "next";
import Link from "next/link";
import { StaticPage } from "@/components/views/static-page";

export const metadata: Metadata = { title: "Help centre" };

export default function HelpPage() {
  return (
    <StaticPage title="Help centre">
      <section aria-labelledby="buying">
        <h2 id="buying">Buying on Mnalesh</h2>
        <ul>
          <li>Search in English, Amharic (ፊደል) or Latin-typed Amharic — “chama”, “ጫማ” and “shoes” all work.</li>
          <li>Add items to your cart, then check out with a delivery address. Your order holds the stock while you pay.</li>
          <li>Payment happens on Chapa’s secure page (Telebirr, CBE Birr, M-Pesa, cards, bank transfer). We confirm every payment directly with Chapa before an order is marked paid.</li>
          <li>If you leave Chapa without paying, open the order and choose <strong>Pay now</strong> before the payment deadline. Unpaid orders are cancelled automatically and the stock is released.</li>
          <li>Each seller ships their own items. Track progress on the <Link href="/orders" className="text-primary underline">Orders</Link> page and confirm when your order arrives.</li>
        </ul>
      </section>
      <section aria-labelledby="refunds">
        <h2 id="refunds">Cancellations and refunds</h2>
        <p>You can cancel an order before it is paid. If a seller cannot fulfil a paid item, they cancel it and our team refunds you through Chapa. Contact support if a refund has not arrived within 5 business days.</p>
      </section>
      <section aria-labelledby="selling">
        <h2 id="selling">Selling on Mnalesh</h2>
        <ul>
          <li>Apply from the <Link href="/sell" className="text-primary underline">Sell on Mnalesh</Link> page. An administrator reviews each shop.</li>
          <li>Once approved, add products with photos, Amharic names and search keywords from your seller dashboard.</li>
          <li>You are notified of paid orders only — never ship an order that the dashboard does not show as paid.</li>
        </ul>
      </section>
      <section aria-labelledby="contact">
        <h2 id="contact">Contact</h2>
        <p>Use the support email or phone number shown in the site footer, or reply to any Mnalesh email. Include your order number (for example MN20261222-ABC123) so we can help quickly.</p>
      </section>
    </StaticPage>
  );
}
