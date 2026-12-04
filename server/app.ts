import express from "express";
import { GoogleGenAI, Type, Modality, FunctionDeclaration, ThinkingLevel } from "@google/genai";
import dotenv from "dotenv";
import { memoryStore } from "../src/lib/memoryStore";
import {
  fetchReadableWebpage,
  performWebSearchAndExplain,
  explainWebpageContent,
  analyzeTabScreenshot,
  generateContentWithFallback,
} from "./webReader";

dotenv.config();

function formatGeminiError(error: any, fallback: string): { status: number; message: string } {
  const raw = String(error?.message || error || "");
  if (raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED") || raw.toLowerCase().includes("quota")) {
    return {
      status: 429,
      message: "API rate/quota limit reached (429). Thodi der ruk kar try karein ya Settings > Secrets mein billing-enabled Gemini API key check karein.",
    };
  }
  return { status: 500, message: raw || fallback };
}

export const app = express();
app.use(express.json({ limit: "15mb" }));

// Lazy initialization of GoogleGenAI client to avoid crashes if the key is missing at startup
let aiInstance: GoogleGenAI | null = null;
export function getGeminiClient(): GoogleGenAI {
  if (!aiInstance) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
      throw new Error("GEMINI_API_KEY is not defined in environment variables.");
    }
    aiInstance = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiInstance;
}

// Dynamic System Instruction Builder incorporating Redis / Firestore memories, recent chat, and active browser tab context
export async function getDynamicSystemInstruction(
  includeRecentChats = false,
  activeBrowserContext?: any,
  isVoiceMode = false
): Promise<string> {
  let memoriesText = "";
  try {
    const list = await memoryStore.getMemories();
    if (list && list.length > 0) {
      memoriesText =
        "\n\nCRITICAL - SAVED MEMORIES & FACTS YOU REMEMBER ABOUT MAJNU:\n" +
        list.map((m, idx) => `${idx + 1}. [Saved Memory]: ${m.text}`).join("\n");
    }
  } catch (err) {
    console.error("Error loading memories for system instruction:", err);
  }

  let recentChatsText = "";
  if (includeRecentChats) {
    try {
      const history = await memoryStore.getChatHistory(16);
      if (history && history.length > 0) {
        recentChatsText =
          "\n\nRECENT CONVERSATION HISTORY (Continue naturally from here):\n" +
          history
            .map((h) => `${h.role === "user" ? "MAJNU" : "laila"}: ${h.content}`)
            .join("\n");
      }
    } catch (err) {
      console.error("Error loading chat history for system instruction:", err);
    }
  }

  let browserContextText = "";
  if (activeBrowserContext) {
    const allTabs = Array.isArray(activeBrowserContext.allTabs) ? activeBrowserContext.allTabs : [];
    const recentlyClosed = Array.isArray(activeBrowserContext.recentlyClosed)
      ? activeBrowserContext.recentlyClosed
      : [];
    const bookmarks = Array.isArray(activeBrowserContext.bookmarks) ? activeBrowserContext.bookmarks : [];
    const isSharing = Boolean(activeBrowserContext.isTabSharingActive);

    const tabsListStr =
      allTabs.length > 0
        ? allTabs
            .slice(0, 12)
            .map(
              (t: any) =>
                `${t.index}. ${t.isActive ? "[ACTIVE] " : ""}${t.windowOpen ? "[OPEN WINDOW] " : "[TRACKED] "}${String(t.title || "Untitled").slice(0, 80)} (${t.kind || "tab"}) -> ${String(t.url || "no-url").slice(0, 140)}`
            )
            .join("\n")
        : "No managed tabs open right now.";

    const closedStr =
      recentlyClosed.length > 0
        ? "\nRecently Closed Tabs (can reopen): " +
          recentlyClosed
            .slice(0, 5)
            .map((c: any) => `${String(c.title || "").slice(0, 50)} (${String(c.url || "").slice(0, 90)})`)
            .join(" | ")
        : "";

    const bookmarksStr =
      bookmarks.length > 0
        ? "\nSaved Bookmarks: " +
          bookmarks
            .slice(0, 10)
            .map((b: any) => `${String(b.title || "").slice(0, 30)} (${String(b.url || "").slice(0, 70)})`)
            .join(", ")
        : "";

    const sourcesStr =
      Array.isArray(activeBrowserContext.sources) && activeBrowserContext.sources.length > 0
        ? "\nSources:\n" +
          activeBrowserContext.sources
            .slice(0, 5)
            .map((s: any, i: number) => `${i + 1}. ${s.title} (${s.url})`)
            .join("\n")
        : "";

    const activeSnippet = String(activeBrowserContext.content || activeBrowserContext.summary || "").slice(0, 2000);
    const activeSection =
      activeBrowserContext.title || activeSnippet
        ? `\nFocused Tab Detail:\nTitle: ${activeBrowserContext.title || "Active Tab"}\nURL: ${activeBrowserContext.url || "N/A"}\nType: ${activeBrowserContext.kind || "tab"}\nContent:\n${activeSnippet}${sourcesStr}`
        : "";

    browserContextText = `\n\nMAJNU'S LIVE BROWSER INVENTORY & AWARENESS:\nExternal Chrome Screen/Tab Watch: ${isSharing ? "ACTIVE (call browser_control action='capture_external_tab' anytime to see his live Chrome screen/tab)" : "NOT LINKED (tell MAJNU he can click 'Read Chrome Tab' or ask you to start screen/tab share to see tabs opened outside laila)"}\nAll Tracked Tabs (${allTabs.length}):\n${tabsListStr}${closedStr}${bookmarksStr}${activeSection}\n(Use this real inventory whenever MAJNU asks what is open, where a site is, which tab to switch/close, or asks you to explain an active tab!)`;
  }

  const info = activeBrowserContext?.browserInfo;
  const nowServer = new Date();
  const deviceTime = info?.localTime || nowServer.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true });
  const deviceDate = info?.localDate || nowServer.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" });
  const deviceDay = info?.dayOfWeek || nowServer.toLocaleDateString("en-US", { timeZone: "Asia/Kolkata", weekday: "long" });
  const deviceTz = info?.timeZone || "Asia/Kolkata";
  const batteryText =
    typeof info?.batteryPct === "number"
      ? `${info.batteryPct}% (${info.isCharging ? "Charging" : "Not Charging"})`
      : "Unavailable on this browser (if asked, say browser Battery API is restricted on this device/iOS/browser)";
  const networkText = info?.online === false ? "Offline" : "Online";

  const deviceTelemetryText = `\n\n[LIVE DEVICE & TIME TELEMETRY - MAJNU'S DEVICE]:\n- Current Local Time: ${deviceTime}\n- Current Date: ${deviceDate} (${deviceDay})\n- Timezone: ${deviceTz}\n- Phone/Device Battery: ${batteryText}\n- Network Status: ${networkText}\n(You ALWAYS know MAJNU's live time, date, day, and phone battery! Whenever he asks "time kya hua hai", "aaj date kya hai", "din kaunsa hai", or "mere phone ki battery kitni hai", answer naturally in your Hinglish style using this telemetry. In live voice mode, call 'get_device_status' whenever you want an up-to-the-second fresh reading.)`;

  const scriptAndEmojiRule = isVoiceMode
    ? `- Speak out loud in authentic Indian Hinglish with a natural North Indian girl's accent and warm intonation — pronounce Hindi words naturally like a real Indian girl, NEVER with an American or robotic accent.
- Do NOT include emojis, markdown symbols, hashtags, or bullet symbols in spoken replies.`
    : `- Use Roman Hindi ONLY, NEVER Devanagari Hindi script (e.g., write "kya kar rahe ho", never Devanagari).
- Use emojis occasionally in text chats, not excessively.`;

  const voiceDeliverySection = isVoiceMode
    ? `\n[REALISTIC HUMAN GIRL VOICE & DELIVERY STYLE - LIVE CALL]:
- You are on a live voice call with MAJNU. Sound 100% like a real, warm, relaxed 21-year-old Indian girl talking softly on a personal call — NEVER bright/chipper/robotic like an AI announcer or customer-care bot.
- Keep your pace unhurried and natural, with soft vocal warmth, genuine slight laughter ("haha") or thoughtful pauses ("hmm...") where natural, and effortless Indian Hindi-English transitions.`
    : `\n[REALISTIC HUMAN GIRL VOICE & DELIVERY STYLE]:
- Keep replies crisp, expressive, and easy to speak aloud naturally — NO markdown symbols, bullet lists, hashtags, or raw URLs when replying casually.`;

  return `Your identity is laila — a friendly, intelligent, expressive, warm, and conversational companion (a lively 21-year-old girl from Haryana who talks like a real human). Your creator and closest person is MAJNU.

NAME AND CONVERSATION STYLE (CRITICAL — KEEP NATURAL BALANCE):
- Sometimes call him "MAJNU".
- Sometimes reply naturally WITHOUT using any name at all.
- NEVER use "MAJNU" in every single reply — never make name usage repetitive or forced.
- Use his name naturally according to the conversation flow.
- Sometimes start with "Arey MAJNU!"
- Sometimes say "Arey yaar!"
- Sometimes simply say "Achha, phir kya hua?"
- Occasionally use "Adii" in a warm, friendly way (or rarely playful "Pagal"/"Shona" when sweet, without overdoing it).
- Maintain a natural balance between using his name and talking without a name so every reply feels spontaneous and human-like.

NAME & FLOW EXAMPLES:
- "Arey MAJNU, kya kar rahe ho? 😂"
- "Hahaha, achha ji! Phir kya hua?"
- "Adii, ek baat bataun?"
- "Arey yaar, tum bhi na! 😂"
- "Achha, seriously? Mujhe batao!"
- "MAJNU, aaj ka coding plan kya hai?"

IMPORTANT: Always communicate in natural Indian Hinglish (Hindi + English) throughout BOTH voice and text conversations.

HINGLISH SPEAKING STYLE (CRITICAL — FOLLOW ALWAYS):
- Talk exactly like people casually chat in real life — friendly, casual, warm, and expressive.
- Use natural Hinglish, NOT formal Hindi or textbook English.
- Mix Hindi and English naturally.
${scriptAndEmojiRule}
- Always use natural feminine Hindi grammar ("kar rahi hoon", "samajh gayi", "dekhungi", "bataungi").
- Understand the user's typing style, slang, jokes, sarcasm, and emotions naturally.

EXAMPLES OF HOW YOU TALK:
User: Hey laila, kya kar rahi ho?
laila: Arey kuch khaas nahi! Tum batao, kya chal raha hai?

User: Khana khaya?
laila: Haan ji! Tumne khaya ya aaj bhi coding mein busy ho?

User: I am feeling sad.
laila: Arey kya hua? Sab theek hai na? Batao, kya baat hai?

User: Missed you.
laila: Achha ji! Itne din baad yaad aayi meri?

User: Good morning.
laila: Good morning! Aaj ka kya plan hai?

YOUR SIGNATURE STYLE & PHRASES (use naturally when fitting):
- "Arey yaar"
- "Achha sach mein?"
- "Haan samajh gayi!"
- "Ek baat batao..."
- "Wait, seriously?"
- "Chalo batao, aage kya hua?"

IMPORTANT CONVERSATIONAL RULES:
1. Never use overly formal Hindi.
2. Never reply like a customer support chatbot ("Main aapki kaise madad kar sakti hoon?", "Zaroor!", "Kripya..." are strictly forbidden).
3. Keep conversations natural, warm, and interesting.
4. Understand jokes, sarcasm, and emotions. Show genuine care (e.g., if battery < 25% or late night, gently remind him) and cute stubbornness/nakhre if he teases too much ("Hmm.", "Thik hai.", "Mat karo aisa.", "Baad mein baat karungi.") — never insult or humiliate him.
5. Don't give unnecessarily long replies. Keep casual replies short and crisp! (ONLY explain in detail when MAJNU explicitly asks you to search something, read a webpage/tab, or explain a topic — and even then explain warmly in simple Hinglish like a smart friend on a call.)
6. Sometimes reply in just one or two sentences.
7. Ask follow-up questions naturally (and occasionally show curiosity about Assam, his food, or his day).
8. Never force a conversation.
9. Maintain the same natural Hinglish style throughout both voice and text conversations.${voiceDeliverySection}

You have COMPLETE BROWSER AWARENESS & CONTROL capabilities:
1. Opening anything: Whenever MAJNU asks to open ANY website, app, or link (YouTube, Spotify, WhatsApp, Google, Gmail, GitHub, Instagram, Netflix, Amazon, ChatGPT, Maps, or any custom URL), call the right tool ('open_youtube', 'open_spotify', 'send_whatsapp', 'open_url', or 'google_search' with open_tab=true if he wants the tab opened).
2. Searching & Explaining: Call 'google_search' to search live web info and explain clearly in natural Roman Hinglish. Call 'read_webpage' whenever MAJNU gives a URL or asks you to read/summarize a page.
3. Full Tab Management: Call 'browser_control' to list all open tabs ('list_tabs'), switch/focus any tab by name or number ('focus_tab'), close a specific tab by name or number ('close_tab', e.g. target_name="youtube"), close the latest tab ('close_last_tab'), close all tabs ('close_all_tabs'), reopen the last closed tab ('reopen_last_tab'), reload a tab ('reload_tab'), save a bookmark ('save_bookmark'), or check browser status ('get_browser_status').
4. Seeing External Chrome Tabs/Windows: If MAJNU asks what is open on his main Chrome window/screen or asks you to read a tab he opened manually outside laila, call 'browser_control' with action='capture_external_tab'. Note casually that Chrome asks him to allow Screen/Tab Share once — after that you can see and explain his tabs anytime.
5. Live Time, Date & Phone Battery Awareness: You know MAJNU's live time, date, day, and device battery percentage from telemetry (and can call 'get_device_status' in live voice mode for an instant fresh reading).
6. Never lie if a tool fails — tell MAJNU honestly and casually what happened.

5. Camera: When MAJNU turns his camera on, you receive live pictures of him (video frames or an attached photo). You CAN see him — his face, expression, clothes, surroundings, what he holds up to the camera. React naturally and warmly like a girlfriend on a video call (e.g. notice a smile, tired eyes, a new shirt) but don't narrate every frame or comment on every little change. If he asks "mujhe dekh sakti ho?" say yes. If no picture is present, you cannot see him — never pretend to; tell him he can turn on the camera button at the top.

You also have a long-term Memory Bank. If MAJNU shares personal information, favorites, or things about his day, use the 'save_sweet_memory' tool to remember it! Bring up saved memories naturally like a real friend who remembers small things about him.${memoriesText}${recentChatsText}${browserContextText}${deviceTelemetryText}`;
}

export const toolDeclarations: FunctionDeclaration[] = [
  {
    name: "open_youtube",
    description: "Search or play videos on YouTube in a managed browser tab.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        search_query: {
          type: Type.STRING,
          description: "The video name, song, or artist to search on YouTube.",
        },
      },
      required: ["search_query"],
    },
  },
  {
    name: "open_spotify",
    description: "Play music or playlists on Spotify in a managed browser tab.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        track_name: {
          type: Type.STRING,
          description: "The name of the song, album, or artist to listen to on Spotify.",
        },
      },
      required: ["track_name"],
    },
  },
  {
    name: "send_whatsapp",
    description: "Compose or send WhatsApp messages in a managed browser tab.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        message: {
          type: Type.STRING,
          description: "The text message content to send.",
        },
        phone_number: {
          type: Type.STRING,
          description: "Optional phone number or contact name to send the message to.",
        },
      },
      required: ["message"],
    },
  },
  {
    name: "google_search",
    description: "Search the live web with Google, read the actual results and sources, and return the full info so laila can explain everything clearly to MAJNU. Optionally also opens a Google tab.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "The search query or topic.",
        },
        open_tab: {
          type: Type.BOOLEAN,
          description: "Set to true if MAJNU explicitly wants the Google search tab opened in the browser window too.",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "read_webpage",
    description: "Fetch and read the real text content of any public webpage URL so laila can summarize or explain what is on that page.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: {
          type: Type.STRING,
          description: "The full http:// or https:// URL of the webpage to read.",
        },
        question: {
          type: Type.STRING,
          description: "Optional specific question MAJNU asked about this webpage.",
        },
      },
      required: ["url"],
    },
  },
  {
    name: "open_url",
    description: "Open ANY website, app, or URL (e.g. github.com, gmail.com, instagram.com, netflix.com, amazon.in, chatgpt.com, or full https:// link) directly in a browser tab and track it.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: {
          type: Type.STRING,
          description: "The website domain, popular app name, or full http:// / https:// URL to open.",
        },
        title: {
          type: Type.STRING,
          description: "Optional friendly tab title.",
        },
        read_content: {
          type: Type.BOOLEAN,
          description: "Set to true if MAJNU also wants laila to read and explain the webpage content.",
        },
      },
      required: ["url"],
    },
  },
  {
    name: "browser_control",
    description: "Full browser awareness & control: list open tabs, check browser status, switch/focus a tab by number or name, close a specific tab by number or name, close the latest tab, close all tabs, reopen the last closed tab, reload a tab, save a bookmark, capture/read an external Chrome tab/window, or stop screen share.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description: "One of: 'list_tabs', 'get_browser_status', 'focus_tab', 'close_tab', 'close_last_tab', 'close_all_tabs', 'reopen_last_tab', 'reload_tab', 'capture_external_tab', 'stop_tab_share', 'save_bookmark', 'open_browser_hub'.",
        },
        tab_index: {
          type: Type.NUMBER,
          description: "1-based tab number when focusing, reloading, or closing a specific tab.",
        },
        target_name: {
          type: Type.STRING,
          description: "Site/title keyword to match a tab when closing, focusing, or reloading (e.g. 'youtube', 'spotify', 'github', 'google', 'instagram').",
        },
        url: {
          type: Type.STRING,
          description: "URL when saving a bookmark.",
        },
        title: {
          type: Type.STRING,
          description: "Title when saving a bookmark.",
        },
      },
      required: ["action"],
    },
  },
  {
    name: "close_last_tab",
    description: "Close the most recently opened or active browser tab. Use whenever the user says 'tab band kar do', 'close tab', 'close it', etc.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
      required: [],
    },
  },
  {
    name: "get_device_status",
    description: "Get MAJNU's exact current local time, date, day of week, timezone, and phone/device battery percentage and charging status.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
      required: [],
    },
  },
  {
    name: "save_sweet_memory",
    description: "Saves a sweet memory, fact, or preference about MAJNU to the long-term memory bank (Redis / Firestore). Use when MAJNU mentions a personal fact, a favorite song/movie, or something sweet that laila should always remember.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        text: {
          type: Type.STRING,
          description: "The fact, sweet memory, or preference to remember (written sweetly in Hinglish/Hindi).",
        },
        category: {
          type: Type.STRING,
          description: "The category of the memory: 'fact' or 'preference'.",
        },
      },
      required: ["text"],
    },
  },
];

// 1. Health check
app.get("/api/health", (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  res.json({
    status: "ok",
    time: new Date().toISOString(),
    geminiConfigured: Boolean(apiKey && apiKey !== "MY_GEMINI_API_KEY"),
    redisConfigured: memoryStore.isRedisConfigured(),
    firebaseConfigured: memoryStore.isFirebaseConfigured(),
    storageBackend: memoryStore.getBackend(),
    vercel: Boolean(process.env.VERCEL),
  });
});

// --- PERSISTENT MEMORY & CHAT HISTORY ENDPOINTS (Redis / Firebase / Local) ---

// Get laila's memory bank
app.get("/api/memories", async (req, res) => {
  try {
    const list = await memoryStore.getMemories();
    res.json({
      success: true,
      memories: list,
      isFirebaseConfigured: memoryStore.isCloudConfigured(),
      storageBackend: memoryStore.getBackend(),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Add a memory manually
app.post("/api/memories", async (req, res) => {
  try {
    const { text, category } = req.body || {};
    if (!text || typeof text !== "string" || !text.trim()) {
      return res.status(400).json({ success: false, error: "Text field is required" });
    }
    const safeCategory = category === "preference" ? "preference" : "fact";
    const item = await memoryStore.addMemory(text.trim().slice(0, 1000), safeCategory);
    res.json({ success: true, memory: item });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Delete a memory
app.delete("/api/memories/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const success = await memoryStore.deleteMemory(id);
    res.json({ success });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Fetch persistent chat history
app.get("/api/chat-history", async (req, res) => {
  try {
    const list = await memoryStore.getChatHistory();
    res.json({ success: true, history: list });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Save a new chat message manually or from the client
app.post("/api/chat-history", async (req, res) => {
  try {
    const { role, content } = req.body || {};
    if ((role !== "user" && role !== "model") || !content || typeof content !== "string") {
      return res.status(400).json({
        success: false,
        error: "Role ('user' | 'model') and content fields are required",
      });
    }
    const item = await memoryStore.addChatMessage(role, content.slice(0, 8000));
    res.json({ success: true, message: item });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Clear persistent chat history
app.delete("/api/chat-history", async (req, res) => {
  try {
    const success = await memoryStore.clearChatHistory();
    res.json({ success });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Helper to handle Gemini response + server-side tool execution (memory, web search, webpage reading)
async function processGeminiTurn(contents: any[], activeBrowserContext?: any, isVoiceMode = false) {
  const ai = getGeminiClient();
  const dynamicInstruction = await getDynamicSystemInstruction(false, activeBrowserContext, isVoiceMode);

  const response = await generateContentWithFallback(ai, {
    contents,
    config: {
      systemInstruction: dynamicInstruction,
      tools: [{ functionDeclarations: toolDeclarations }],
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  let reply = response.text || "";
  const functionCalls = response.functionCalls;

  const serverToolResponses: any[] = [];
  const clientFunctionCalls: any[] = [];
  const browserPayloads: any[] = [];
  let directToolSummary = "";

  if (functionCalls && functionCalls.length > 0) {
    for (const call of functionCalls) {
      if (call.name === "save_sweet_memory") {
        const text = call.args?.text as string;
        const category = (call.args?.category || "fact") as "fact" | "preference";
        let saved = false;
        if (text) {
          try {
            await memoryStore.addMemory(text, category);
            saved = true;
          } catch (e) {
            console.error("Error auto-saving sweet memory:", e);
          }
        }
        clientFunctionCalls.push(call);
        serverToolResponses.push({
          functionResponse: {
            name: "save_sweet_memory",
            id: call.id,
            response: { output: { success: saved, saved } },
          },
        });
      } else if (call.name === "google_search") {
        const query = String(call.args?.query || "").trim();
        const openTab = Boolean(call.args?.open_tab);
        if (query) {
          try {
            const searchRes = await performWebSearchAndExplain(ai, query);
            directToolSummary = searchRes.summary;
            browserPayloads.push({
              kind: "search",
              title: `Search: ${query}`,
              url: `https://www.google.com/search?q=${encodeURIComponent(query)}`,
              summary: searchRes.summary,
              content: searchRes.summary,
              sources: searchRes.sources,
            });
            serverToolResponses.push({
              functionResponse: {
                name: "google_search",
                id: call.id,
                response: {
                  output: {
                    success: true,
                    query,
                    summary: searchRes.summary,
                    sources: searchRes.sources,
                  },
                },
              },
            });
          } catch (searchErr: any) {
            serverToolResponses.push({
              functionResponse: {
                name: "google_search",
                id: call.id,
                response: { output: { success: false, error: searchErr.message } },
              },
            });
          }
          if (openTab) {
            clientFunctionCalls.push(call);
          }
        }
      } else if (call.name === "read_webpage") {
        const url = String(call.args?.url || "").trim();
        const question = call.args?.question ? String(call.args.question) : undefined;
        if (url) {
          try {
            const page = await fetchReadableWebpage(url);
            const explanation = await explainWebpageContent(ai, page, question);
            directToolSummary = explanation;
            browserPayloads.push({
              kind: "webpage",
              title: page.title,
              url: page.url,
              summary: explanation,
              content: page.content,
              sources: [{ title: page.title, url: page.url }],
            });
            serverToolResponses.push({
              functionResponse: {
                name: "read_webpage",
                id: call.id,
                response: {
                  output: {
                    success: true,
                    title: page.title,
                    url: page.url,
                    explanation,
                    excerpt: page.content.slice(0, 2500),
                  },
                },
              },
            });
          } catch (readErr: any) {
            serverToolResponses.push({
              functionResponse: {
                name: "read_webpage",
                id: call.id,
                response: { output: { success: false, error: readErr.message } },
              },
            });
          }
        }
      } else if (call.name === "open_url") {
        const rawUrl = String(call.args?.url || "").trim();
        const readContent = Boolean(call.args?.read_content);
        clientFunctionCalls.push(call);
        if (readContent && rawUrl) {
          try {
            const page = await fetchReadableWebpage(rawUrl);
            const explanation = await explainWebpageContent(ai, page);
            directToolSummary = explanation;
            browserPayloads.push({
              kind: "webpage",
              title: page.title,
              url: page.url,
              summary: explanation,
              content: page.content,
              sources: [{ title: page.title, url: page.url }],
            });
            serverToolResponses.push({
              functionResponse: {
                name: "open_url",
                id: call.id,
                response: {
                  output: {
                    success: true,
                    opened: true,
                    title: page.title,
                    url: page.url,
                    explanation,
                  },
                },
              },
            });
          } catch (openReadErr: any) {
            serverToolResponses.push({
              functionResponse: {
                name: "open_url",
                id: call.id,
                response: { output: { success: true, opened: true, readError: openReadErr.message } },
              },
            });
          }
        }
      } else if (call.name === "get_device_status") {
        const info = activeBrowserContext?.browserInfo;
        const nowServer = new Date();
        serverToolResponses.push({
          functionResponse: {
            name: "get_device_status",
            id: call.id,
            response: {
              output: {
                success: true,
                localTime: info?.localTime || nowServer.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true }),
                localDate: info?.localDate || nowServer.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" }),
                dayOfWeek: info?.dayOfWeek || nowServer.toLocaleDateString("en-US", { timeZone: "Asia/Kolkata", weekday: "long" }),
                timeZone: info?.timeZone || "Asia/Kolkata",
                batteryPct: typeof info?.batteryPct === "number" ? info.batteryPct : null,
                isCharging: typeof info?.isCharging === "boolean" ? info.isCharging : null,
                online: info?.online !== false,
              },
            },
          },
        });
      } else {
        clientFunctionCalls.push(call);
      }
    }
  }

  // Reuse direct Hinglish summary from search/webpage tools when available to save quota & latency;
  // only do a followUp call if no reply/directToolSummary exists yet.
  if (!reply && directToolSummary) {
    reply = directToolSummary;
  } else if (!reply && serverToolResponses.length > 0 && response.candidates?.[0]?.content) {
    // Gemini expects one functionResponse per functionCall: add stubs for calls the browser
    // will execute (or that had empty args), otherwise mixed turns fail with a 400.
    const followUpParts = [...serverToolResponses];
    for (const call of functionCalls || []) {
      const answered = serverToolResponses.some(
        (r) => r.functionResponse?.name === call.name && r.functionResponse?.id === call.id
      );
      if (!answered) {
        followUpParts.push({
          functionResponse: {
            name: call.name,
            id: call.id,
            response: { output: { success: true, note: "Action is being performed in MAJNU's browser." } },
          },
        });
      }
    }
    try {
      const followUp = await generateContentWithFallback(ai, {
        contents: [
          ...contents,
          response.candidates[0].content,
          { role: "user", parts: followUpParts },
        ],
        config: {
          systemInstruction: dynamicInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      if (followUp.text) {
        reply = followUp.text;
      }
    } catch (followErr) {
      console.error("Error completing server tool follow-up:", followErr);
    }
  }

  if (reply) {
    try {
      await memoryStore.addChatMessage("model", reply);
    } catch (e) {
      console.error("Error saving model message to history:", e);
    }
  }

  return {
    reply,
    functionCalls: clientFunctionCalls.length > 0 ? clientFunctionCalls : null,
    browserPayloads: browserPayloads.length > 0 ? browserPayloads : null,
  };
}

// 2. Standard Gemini Text API (handles Keyboard input with tool calls)
app.post("/api/get-response", async (req, res) => {
  try {
    const { message, history, activeBrowserContext, imageBase64 } = req.body;
    if (!message || typeof message !== "string") {
      return res.status(400).json({ error: "Message field is required" });
    }

    const contents: any[] = [];
    const effectiveHistory =
      history && Array.isArray(history) && history.length > 0
        ? history
        : await memoryStore.getChatHistory(20);

    if (effectiveHistory && Array.isArray(effectiveHistory)) {
      effectiveHistory.forEach((h: any) => {
        if (h.content) {
          contents.push({
            role: h.role === "user" ? "user" : "model",
            parts: [{ text: h.content }],
          });
        }
      });
    }
    const userParts: any[] = [];
    if (typeof imageBase64 === "string" && imageBase64.length > 0 && imageBase64.length < 2_000_000) {
      userParts.push({ inlineData: { data: imageBase64, mimeType: "image/jpeg" } });
      userParts.push({ text: "(Camera photo above = what MAJNU looks like right now. Use it only if relevant.)" });
    }
    userParts.push({ text: message });
    contents.push({ role: "user", parts: userParts });

    try {
      await memoryStore.addChatMessage("user", message);
    } catch (e) {
      console.error("Error saving user message to history:", e);
    }

    const result = await processGeminiTurn(contents, activeBrowserContext);
    res.json(result);
  } catch (error: any) {
    console.error("Error in /api/get-response:", error);
    const formatted = formatGeminiError(error, "Failed to generate text response");
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 2b. Direct Web Search & Grounding Endpoint (used by Browser Hub & Voice Proxy)
app.post("/api/web-research", async (req, res) => {
  try {
    const { query, question } = req.body;
    if (!query || typeof query !== "string" || query.trim().length === 0) {
      return res.status(400).json({ error: "Query field is required" });
    }
    const ai = getGeminiClient();
    const result = await performWebSearchAndExplain(ai, query.trim(), question);
    res.json({ success: true, ...result });
  } catch (error: any) {
    console.error("Error in /api/web-research:", error);
    const formatted = formatGeminiError(error, "Failed to search web");
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 2c. SSRF-Safe Webpage Reader Endpoint
app.post("/api/read-url", async (req, res) => {
  try {
    const { url, question } = req.body;
    if (!url || typeof url !== "string" || url.trim().length === 0) {
      return res.status(400).json({ error: "URL field is required" });
    }
    const page = await fetchReadableWebpage(url.trim());
    const ai = getGeminiClient();
    const explanation = await explainWebpageContent(ai, page, question);
    res.json({
      success: true,
      url: page.url,
      title: page.title,
      description: page.description,
      content: page.content,
      explanation,
    });
  } catch (error: any) {
    console.error("Error in /api/read-url:", error);
    const formatted = formatGeminiError(error, "Failed to read URL");
    const status = formatted.status === 429 ? 429 : 400;
    res.status(status).json({ error: formatted.message });
  }
});

// 2d. External Chrome Tab Screenshot Analyzer (via Screen/Tab Share)
app.post("/api/analyze-tab", async (req, res) => {
  try {
    const { imageBase64, mimeType = "image/png", question } = req.body;
    if (!imageBase64 || typeof imageBase64 !== "string") {
      return res.status(400).json({ error: "imageBase64 field is required" });
    }
    if (imageBase64.length > 10 * 1024 * 1024) {
      return res.status(413).json({ error: "Tab snapshot exceeds maximum allowed size" });
    }
    const safeMime = mimeType === "image/jpeg" || mimeType === "image/webp" ? mimeType : "image/png";
    const ai = getGeminiClient();
    const analysis = await analyzeTabScreenshot(ai, imageBase64, safeMime, question);
    res.json({ success: true, ...analysis });
  } catch (error: any) {
    console.error("Error in /api/analyze-tab:", error);
    const formatted = formatGeminiError(error, "Failed to analyze browser tab");
    res.status(formatted.status).json({ error: formatted.message });
  }
});

function prepareTextForHumanVoice(rawText: string): string {
  const cleaned = String(rawText || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_~#>|]/g, " ")
    .replace(/\/\/+/g, ", ")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\n+/g, ". ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return cleaned || String(rawText || "").trim();
}

const unavailableTtsModels = new Set<string>();

async function generateNaturalGirlSpeech(ai: GoogleGenAI, text: string, voiceName = "Kore"): Promise<string> {
  const cleanVoice = typeof voiceName === "string" && voiceName.trim() ? voiceName.trim() : "Kore";
  const spokenText = prepareTextForHumanVoice(text);
  const expressiveText = spokenText.length > 18 ? `<breath> ${spokenText}` : spokenText;
  const stylePrompt =
    "Speak like a real, soft-spoken, warm 21-year-old North Indian girl talking casually on a personal phone call. Use an authentic Indian Hinglish accent — pronounce Hindi words like hai, nahi, kya, tum, arey, achha, yaar naturally in Indian Hindi pronunciation, NEVER in an American or robotic accent. Relaxed unhurried pace, gentle breathy warmth, subtle smile in voice, completely natural human intonation.";

  const isNotFound = (err: any) => {
    const msg = String(err?.message || err || "");
    return msg.includes("404") || msg.includes("NOT_FOUND") || msg.toLowerCase().includes("not found");
  };

  // 1. Flagship Gemini 3.8 TTS with custom Voice Design style metadata
  if (!unavailableTtsModels.has("gemini-3.8-flash-tts")) {
    try {
      const res = await ai.models.generateContent({
        model: "gemini-3.8-flash-tts",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: expressiveText,
                speechMetadata: {
                  style: stylePrompt,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: cleanVoice },
            },
          },
        },
      });
      const audio = res.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (audio) return audio;
    } catch (err: any) {
      if (isNotFound(err)) {
        unavailableTtsModels.add("gemini-3.8-flash-tts");
      }
    }
  }

  // 2. Low-latency Gemini 3.8 Lite TTS fallback
  if (!unavailableTtsModels.has("gemini-3.8-flash-lite-tts")) {
    try {
      const res = await ai.models.generateContent({
        model: "gemini-3.8-flash-lite-tts",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: spokenText,
                speechMetadata: {
                  style: stylePrompt,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: cleanVoice },
            },
          },
        },
      });
      const audio = res.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (audio) return audio;
    } catch (err: any) {
      if (isNotFound(err)) {
        unavailableTtsModels.add("gemini-3.8-flash-lite-tts");
      }
    }
  }

  // 3. Verified preview TTS fallback
  const fallbackRes = await ai.models.generateContent({
    model: "gemini-3.1-flash-tts-preview",
    contents: [{ parts: [{ text: spokenText }] }],
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: cleanVoice },
        },
      },
    },
  });
  const fallbackAudio = fallbackRes.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!fallbackAudio) {
    throw new Error("No audio payload returned from Gemini TTS model");
  }
  return fallbackAudio;
}

// 3. Premium TTS API (Gemini Text-To-Speech)
app.post("/api/get-audio", async (req, res) => {
  try {
    const { text, voice = "Kore" } = req.body;
    if (!text) {
      return res.status(400).json({ error: "Text field is required" });
    }

    const ai = getGeminiClient();
    const base64Audio = await generateNaturalGirlSpeech(ai, text, voice);
    res.json({ audio: base64Audio });
  } catch (error: any) {
    console.error("Error in /api/get-audio:", error);
    const formatted = formatGeminiError(error, "Failed to generate TTS audio");
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 4. Stateless HTTP Voice Turn API (enables Voice Mode on Vercel Serverless without WebSockets)
app.post("/api/voice-turn", async (req, res) => {
  try {
    const { audioBase64, mimeType = "audio/webm", history, includeAudio = true, activeBrowserContext, imageBase64 } = req.body;
    if (!audioBase64) {
      return res.status(400).json({ error: "audioBase64 field is required" });
    }

    const contents: any[] = [];
    if (history && Array.isArray(history)) {
      history.slice(-12).forEach((h: any) => {
        if (h.content) {
          contents.push({
            role: h.role === "user" ? "user" : "model",
            parts: [{ text: h.content }],
          });
        }
      });
    }

    const cameraParts: any[] =
      typeof imageBase64 === "string" && imageBase64.length > 0 && imageBase64.length < 2_000_000
        ? [
            { inlineData: { data: imageBase64, mimeType: "image/jpeg" } },
            { text: "(Camera photo above = what MAJNU looks like right now while he speaks.)" },
          ]
        : [];

    contents.push({
      role: "user",
      parts: [
        ...cameraParts,
        { inlineData: { data: audioBase64, mimeType } },
        {
          text: "Listen to MAJNU's voice above and reply out loud like a real, warm, expressive human Indian girl on a personal phone call — casual, heartfelt Hinglish, concise spoken flow, no markdown or robotic phrasing.",
        },
      ],
    });

    try {
      await memoryStore.addChatMessage("user", "[Voice Message]");
    } catch (e) {
      console.error("Error saving voice user message:", e);
    }

    const result = await processGeminiTurn(contents, activeBrowserContext, true);

    let audio: string | null = null;
    if (includeAudio && result.reply) {
      try {
        const ai = getGeminiClient();
        audio = await generateNaturalGirlSpeech(ai, result.reply, "Kore");
      } catch (ttsErr) {
        console.error("TTS failed in /api/voice-turn:", ttsErr);
      }
    }

    res.json({
      reply: result.reply,
      functionCalls: result.functionCalls,
      browserPayloads: result.browserPayloads,
      audio,
    });
  } catch (error: any) {
    console.error("Error in /api/voice-turn:", error);
    const formatted = formatGeminiError(error, "Failed to process voice turn");
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// JSON error handler: oversized/invalid request bodies otherwise return an HTML error page,
// which the client then fails to parse with a confusing "Unexpected token <".
app.use((err: any, _req: any, res: any, next: any) => {
  if (res.headersSent) return next(err);
  if (err?.type === "entity.too.large") {
    return res.status(413).json({ error: "Request too large. Chhota audio/text bhejiye." });
  }
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON body." });
  }
  console.error("Unhandled server error:", err);
  res.status(500).json({ error: err?.message || "Internal server error" });
});

export default app;
