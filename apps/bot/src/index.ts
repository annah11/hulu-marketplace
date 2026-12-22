import TelegramBot from "node-telegram-bot-api";
import { categoriesMessage, searchMessage, welcomeMessage, type BotConfig } from "./catalog.js";

const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) {
  console.error("[bot] TELEGRAM_BOT_TOKEN is not set — add it to the root .env (see .env.example).");
  process.exit(1);
}

const config: BotConfig = {
  apiUrl: process.env.MNALESH_API_URL ?? "http://localhost:4000",
  webUrl: (process.env.WEB_APP_URL ?? "http://localhost:3000").replace(/\/$/, ""),
};

const bot = new TelegramBot(token, { polling: true });
const send = (chatId: number, html: string) =>
  bot.sendMessage(chatId, html, { parse_mode: "HTML", disable_web_page_preview: true });

async function reply(chatId: number, build: () => Promise<string> | string) {
  try {
    await send(chatId, await build());
  } catch (err) {
    console.error("[bot] request failed", err);
    await send(chatId, "Sorry, Mnalesh is not reachable right now. Please try again in a moment.");
  }
}

bot.onText(/^\/(start|help)\b/, (msg) => reply(msg.chat.id, () => welcomeMessage(config)));
bot.onText(/^\/search(?:@\w+)?(?:\s+(.+))?$/s, (msg, match) => reply(msg.chat.id, () => searchMessage(config, match?.[1] ?? "")));
bot.onText(/^\/categories\b/, (msg) => reply(msg.chat.id, () => categoriesMessage(config)));
bot.onText(/^\/health\b/, (msg) =>
  reply(msg.chat.id, async () => {
    const res = await fetch(`${config.apiUrl}/health`, { signal: AbortSignal.timeout(5000) });
    return res.ok ? "✅ Bot and Mnalesh API are running." : `⚠️ API responded with ${res.status}.`;
  }),
);

// Plain text (not a command) is treated as a search.
bot.on("message", (msg) => {
  if (!msg.text || msg.text.startsWith("/")) return;
  void reply(msg.chat.id, () => searchMessage(config, msg.text!));
});

bot.on("polling_error", (err) => console.error("[bot] polling error", err.message));
console.log(`[bot] Mnalesh bot started (API ${config.apiUrl})`);
