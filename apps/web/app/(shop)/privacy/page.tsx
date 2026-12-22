import type { Metadata } from "next";
import { StaticPage } from "@/components/views/static-page";

export const metadata: Metadata = { title: "Privacy policy" };

export default function PrivacyPage() {
  return (
    <StaticPage title="Privacy policy" updated="22 December 2026">
      <p>This policy explains what personal information Mnalesh collects and how it is used. It is a template for the operator to review before launch.</p>
      <h2>What we collect</h2>
      <ul>
        <li>Account details: name, email, phone number, Telegram username and language preference.</li>
        <li>Delivery addresses you save or enter at checkout.</li>
        <li>Order and payment records. Card and wallet details are handled by Chapa; Mnalesh never sees them.</li>
      </ul>
      <h2>How we use it</h2>
      <p>To process orders, share delivery details with the sellers of the items you buy, verify payments, prevent fraud, and provide support.</p>
      <h2>Your choices</h2>
      <p>You can edit your profile at any time and delete your account from the profile page. Deleting your account removes your personal details; order records are kept, anonymised, for accounting.</p>
      <h2>Security</h2>
      <p>Passwords are stored as salted hashes, sessions use short-lived tokens, and all traffic is encrypted in transit.</p>
    </StaticPage>
  );
}
