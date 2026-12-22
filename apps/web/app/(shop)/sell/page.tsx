import type { Metadata } from "next";
import { SellView } from "@/components/views/sell-view";

export const metadata: Metadata = { title: "Sell on Mnalesh", description: "Open a shop on Mnalesh, list products and get paid through Chapa." };

export default function SellPage() {
  return <SellView />;
}
