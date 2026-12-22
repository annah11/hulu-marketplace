/**
 * Mnalesh API access and message formatting for the Telegram bot. Kept free of Telegram types so
 * it can be unit-tested; src/index.ts wires it to the bot.
 */

export interface BotConfig {
  apiUrl: string;
  webUrl: string;
}

interface ProductCard {
  slug: string;
  name: string;
  nameAm: string | null;
  priceCents: number;
  stock: number;
  seller: { shopName: string };
}

interface Category {
  slug: string;
  nameEn: string;
  nameAm: string;
  productCount: number;
  parentId: string | null;
}

type Envelope<T> = { success: true; data: T; meta?: { total: number } } | { success: false; error: { message: string } };

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const money = (cents: number) => `${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`;

async function get<T>(config: BotConfig, path: string, fetchImpl: typeof fetch = fetch): Promise<{ data: T; total?: number }> {
  const res = await fetchImpl(`${config.apiUrl.replace(/\/$/, "")}/api/v1${path}`, { signal: AbortSignal.timeout(10_000) });
  const body = (await res.json()) as Envelope<T>;
  if (!body.success) throw new Error(body.error.message);
  return { data: body.data, total: body.meta?.total };
}

export const MAX_RESULTS = 5;

export async function searchMessage(config: BotConfig, query: string, fetchImpl?: typeof fetch): Promise<string> {
  const q = query.trim().slice(0, 100);
  if (!q) return "Send /search followed by what you are looking for, e.g. <code>/search chama</code> or <code>/search ቡና</code>.";
  const { data, total } = await get<ProductCard[]>(config, `/products?q=${encodeURIComponent(q)}&pageSize=${MAX_RESULTS}`, fetchImpl);
  const searchUrl = `${config.webUrl}/products?q=${encodeURIComponent(q)}`;
  if (data.length === 0) {
    return `No products found for “${escapeHtml(q)}”.\nTry another spelling, or search in English or Amharic.\n\n<a href="${searchUrl}">Search on Mnalesh</a>`;
  }
  const lines = data.map((p, i) => {
    const name = escapeHtml(p.name) + (p.nameAm ? ` · ${escapeHtml(p.nameAm)}` : "");
    const stock = p.stock === 0 ? " — out of stock" : "";
    return `${i + 1}. <a href="${config.webUrl}/products/${encodeURIComponent(p.slug)}">${name}</a>\n   ${money(p.priceCents)} · ${escapeHtml(p.seller.shopName)}${stock}`;
  });
  const more = total && total > data.length ? `\n\n<a href="${searchUrl}">See all ${total} results</a>` : "";
  return `🔎 Results for “${escapeHtml(q)}”:\n\n${lines.join("\n")}${more}`;
}

export async function categoriesMessage(config: BotConfig, fetchImpl?: typeof fetch): Promise<string> {
  const { data } = await get<Category[]>(config, "/categories", fetchImpl);
  const lines = data
    .filter((c) => !c.parentId)
    .map((c) => `• <a href="${config.webUrl}/products?category=${encodeURIComponent(c.slug)}">${escapeHtml(c.nameEn)} · ${escapeHtml(c.nameAm)}</a> (${c.productCount})`);
  return `🗂 Categories:\n\n${lines.join("\n")}`;
}

export function welcomeMessage(config: BotConfig): string {
  return [
    "👋 Welcome to <b>Mnalesh</b> · ምናለሽ",
    "Everything you need, from sellers you trust.",
    "",
    "Just type what you are looking for — in English, አማርኛ or Latin-typed Amharic (e.g. <i>chama</i>, <i>ጫማ</i>, <i>buna</i>).",
    "",
    "/search &lt;words&gt; — search products",
    "/categories — browse categories",
    "/help — show this message",
    "",
    `<a href="${config.webUrl}">Open Mnalesh</a>`,
  ].join("\n");
}
