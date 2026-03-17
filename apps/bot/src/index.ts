import "dotenv/config";
import TelegramBot from "node-telegram-bot-api";

const botToken = process.env.TELEGRAM_BOT_TOKEN;

if (!botToken) {
  throw new Error("Missing TELEGRAM_BOT_TOKEN. Add it to apps/bot/.env.");
}

const bot = new TelegramBot(botToken, { polling: true });

bot.onText(/\/start/, (message: TelegramBot.Message) => {
  bot.sendMessage(
    message.chat.id,
    "Welcome to Hulu Marketplace Bot. Use /health to check bot status."
  );
});

bot.onText(/\/health/, (message: TelegramBot.Message) => {
  bot.sendMessage(message.chat.id, "Bot is running.");
});

bot.on("message", (message: TelegramBot.Message) => {
  if (message.text?.startsWith("/")) {
    return;
  }

  bot.sendMessage(message.chat.id, `You said: ${message.text ?? "(empty)"}`);
});

console.log("[bot] Telegram bot started in polling mode");
