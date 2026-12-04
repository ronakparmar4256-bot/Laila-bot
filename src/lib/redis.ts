export interface StoredMemory {
  id: string;
  text: string;
  category: "fact" | "preference" | "chat";
  timestamp: Date | string;
}

export interface StoredChatMessage {
  id: string;
  role: "user" | "model";
  content: string;
  timestamp: Date | string;
}

const MEMORIES_HASH_KEY = "laila:memories";
const MEMORIES_SEEDED_KEY = "laila:memories:seeded";
const CHATS_LIST_KEY = "laila:chats";

const DEFAULT_MEMORIES: Array<{ id: string; text: string; category: "fact" }> = [
  {
    id: "default-1",
    text: "MAJNU Assam se hai aur laila Haryana se hai.",
    category: "fact",
  },
  {
    id: "default-2",
    text: "laila MAJNU se behadd loyal hai aur hamesha uska saath degi.",
    category: "fact",
  },
];

function getRedisCredentials(): { url: string; token: string } | null {
  const rawUrl =
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.KV_REST_API_URL ||
    process.env.REDIS_REST_URL ||
    (process.env.REDIS_URL && process.env.REDIS_URL.startsWith("http")
      ? process.env.REDIS_URL
      : "");

  const rawToken =
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    process.env.REDIS_REST_TOKEN ||
    process.env.REDIS_TOKEN ||
    "";

  const url = rawUrl
    .trim()
    .replace(/^["']|["']$/g, "")
    .trim()
    .replace(/\/+$/, "");
  const token = rawToken.trim().replace(/^["']|["']$/g, "").trim();

  if (!url || !token || url.includes("MY_") || token.includes("MY_")) {
    return null;
  }

  return { url, token };
}

let redisDisabledDueToError = false;

async function runRedisCommand<T = any>(command: (string | number)[]): Promise<T | null> {
  const creds = getRedisCredentials();
  if (!creds || redisDisabledDueToError) return null;

  try {
    const res = await fetch(creds.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${creds.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(command),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      console.error(`❌ [Redis REST] HTTP ${res.status}:`, errBody);
      if (res.status === 401 || res.status === 403) {
        redisDisabledDueToError = true;
      }
      return null;
    }

    const data = await res.json();
    if (data?.error) {
      console.error("❌ [Redis REST] Command error:", data.error);
      return null;
    }

    return data.result as T;
  } catch (err) {
    console.error("❌ [Redis REST] Network error:", err);
    return null;
  }
}

let hasSeededInProcess = false;

async function ensureSeeded(): Promise<void> {
  if (hasSeededInProcess) return;
  const seeded = await runRedisCommand<string | null>(["GET", MEMORIES_SEEDED_KEY]);
  if (seeded === "1") {
    hasSeededInProcess = true;
    return;
  }

  const existing = await runRedisCommand<string[]>(["HGETALL", MEMORIES_HASH_KEY]);
  if (!existing || existing.length === 0) {
    const now = new Date().toISOString();
    for (const mem of DEFAULT_MEMORIES) {
      await runRedisCommand([
        "HSET",
        MEMORIES_HASH_KEY,
        mem.id,
        JSON.stringify({ ...mem, timestamp: now }),
      ]);
    }
  }
  await runRedisCommand(["SET", MEMORIES_SEEDED_KEY, "1"]);
  hasSeededInProcess = true;
}

export const redisService = {
  isConfigured: (): boolean => Boolean(getRedisCredentials()) && !redisDisabledDueToError,

  getMemories: async (): Promise<StoredMemory[] | null> => {
    if (!redisService.isConfigured()) return null;

    await ensureSeeded();
    const raw = await runRedisCommand<string[]>(["HGETALL", MEMORIES_HASH_KEY]);
    if (!raw) return null;

    const list: StoredMemory[] = [];
    for (let i = 0; i < raw.length; i += 2) {
      const id = raw[i];
      const valueStr = raw[i + 1];
      if (!valueStr) continue;
      try {
        const parsed = JSON.parse(valueStr);
        list.push({
          id: parsed.id || id,
          text: parsed.text || "",
          category: parsed.category || "fact",
          timestamp: parsed.timestamp || new Date().toISOString(),
        });
      } catch {
        // Ignore malformed entry
      }
    }

    list.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
    return list;
  },

  addMemory: async (
    text: string,
    category: "fact" | "preference" | "chat" = "fact"
  ): Promise<StoredMemory | null> => {
    if (!redisService.isConfigured()) return null;

    const id = "mem_" + Math.random().toString(36).substring(2, 10) + Date.now().toString(36);
    const item: StoredMemory = {
      id,
      text,
      category,
      timestamp: new Date().toISOString(),
    };

    const result = await runRedisCommand([
      "HSET",
      MEMORIES_HASH_KEY,
      id,
      JSON.stringify(item),
    ]);

    return result !== null ? item : null;
  },

  deleteMemory: async (id: string): Promise<boolean | null> => {
    if (!redisService.isConfigured()) return null;

    const result = await runRedisCommand<number>(["HDEL", MEMORIES_HASH_KEY, id]);
    return result !== null ? result > 0 : null;
  },

  getChatHistory: async (limitCount = 50): Promise<StoredChatMessage[] | null> => {
    if (!redisService.isConfigured()) return null;

    const raw = await runRedisCommand<string[]>([
      "LRANGE",
      CHATS_LIST_KEY,
      -Math.abs(limitCount),
      -1,
    ]);
    if (!raw) return null;

    const list: StoredChatMessage[] = [];
    for (const entry of raw) {
      try {
        const parsed = JSON.parse(entry);
        list.push({
          id: parsed.id || Math.random().toString(36).substring(7),
          role: parsed.role === "model" ? "model" : "user",
          content: parsed.content || "",
          timestamp: parsed.timestamp || new Date().toISOString(),
        });
      } catch {
        // Ignore malformed entry
      }
    }
    return list;
  },

  addChatMessage: async (
    role: "user" | "model",
    content: string
  ): Promise<StoredChatMessage | null> => {
    if (!redisService.isConfigured()) return null;

    const item: StoredChatMessage = {
      id: "chat_" + Math.random().toString(36).substring(2, 10) + Date.now().toString(36),
      role,
      content,
      timestamp: new Date().toISOString(),
    };

    const pushed = await runRedisCommand(["RPUSH", CHATS_LIST_KEY, JSON.stringify(item)]);
    if (pushed === null) return null;

    // Keep the most recent 100 messages in Redis
    await runRedisCommand(["LTRIM", CHATS_LIST_KEY, -100, -1]);
    return item;
  },

  clearChatHistory: async (): Promise<boolean | null> => {
    if (!redisService.isConfigured()) return null;

    const result = await runRedisCommand<number>(["DEL", CHATS_LIST_KEY]);
    return result !== null;
  },
};
