const production = process.env.NODE_ENV === "production";
const port = Number(process.env.PORT ?? 8888);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535");
}

const configuredOrigins = process.env.CLIENT_ORIGINS;
if (production && !configuredOrigins?.trim()) {
  throw new Error("Set CLIENT_ORIGINS to your HTTPS UI origin before production startup");
}
const origins = (configuredOrigins ??
  "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173")
  .split(",").map((origin) => origin.trim());
for (const origin of origins) {
  const url = new URL(origin);
  if (!["http:", "https:"].includes(url.protocol) || url.origin !== origin ||
      (production && url.protocol !== "https:")) {
    throw new Error("CLIENT_ORIGINS must contain exact HTTP(S) origins (HTTPS in production)");
  }
}

export const config = {
  production,
  port,
  host: process.env.HOST ?? "127.0.0.1",
  origins,
};
