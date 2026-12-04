import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import dns from "dns/promises";
import net from "net";

export async function generateContentWithFallback(
  ai: GoogleGenAI,
  params: {
    contents: any;
    config?: Record<string, any>;
  },
  primaryModel = "gemini-4-hydrogen",
  fallbackModel = "gemini-3.1-flash-lite"
) {
  const isQuotaOrTransient = (err: any) => {
    const msg = String(err?.message || err || "");
    return (
      msg.includes("429") ||
      msg.includes("RESOURCE_EXHAUSTED") ||
      msg.includes("503") ||
      msg.includes("UNAVAILABLE")
    );
  };

  try {
    return await ai.models.generateContent({
      model: primaryModel,
      contents: params.contents,
      config: params.config,
    });
  } catch (firstErr: any) {
    if (!isQuotaOrTransient(firstErr)) {
      throw firstErr;
    }
    await new Promise((r) => setTimeout(r, 900));
    try {
      return await ai.models.generateContent({
        model: primaryModel,
        contents: params.contents,
        config: params.config,
      });
    } catch (retryErr: any) {
      if (!isQuotaOrTransient(retryErr) || !fallbackModel || fallbackModel === primaryModel) {
        throw retryErr;
      }
      const fallbackConfig = { ...(params.config || {}) };
      if (fallbackConfig.thinkingConfig) {
        fallbackConfig.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
      }
      return await ai.models.generateContent({
        model: fallbackModel,
        contents: params.contents,
        config: fallbackConfig,
      });
    }
  }
}

export interface WebSource {
  title: string;
  url: string;
}

export interface WebpageReadResult {
  url: string;
  title: string;
  description: string;
  content: string;
  explanation?: string;
}

export interface WebSearchResult {
  query: string;
  summary: string;
  sources: WebSource[];
}

export interface TabAnalysisResult {
  title: string;
  summary: string;
  extractedText: string;
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata",
]);

function isPrivateOrReservedIPv4(ip: string): boolean {
  const parts = ip.split(".").map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return true; // 192.0.0.0/24, 192.0.2.0/24
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a === 198 && b === 51 && parts[2] === 100) return true; // 198.51.100.0/24
  if (a === 203 && b === 0 && parts[2] === 113) return true; // 203.0.113.0/24
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase().trim();
  if (net.isIPv4(normalized)) {
    return isPrivateOrReservedIPv4(normalized);
  }
  if (net.isIPv6(normalized)) {
    if (normalized === "::1" || normalized === "::") return true;
    if (normalized.startsWith("::ffff:")) {
      const mapped = normalized.slice(7);
      if (net.isIPv4(mapped)) return isPrivateOrReservedIPv4(mapped);
      // Hex form, e.g. ::ffff:7f00:1 (= 127.0.0.1) - WHATWG URL normalizes dotted form to this
      const m = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
      if (m) {
        const hi = parseInt(m[1], 16);
        const lo = parseInt(m[2], 16);
        return isPrivateOrReservedIPv4(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
      }
      return true;
    }
    if (
      normalized.startsWith("fe80:") ||
      normalized.startsWith("fec0:") ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") ||
      normalized.startsWith("64:ff9b:") ||
      normalized.startsWith("2001:db8:")
    ) {
      return true;
    }
    return false;
  }
  return true;
}

export async function validatePublicHttpUrl(rawUrl: string): Promise<URL> {
  if (!rawUrl || typeof rawUrl !== "string" || rawUrl.length > 2048) {
    throw new Error("Invalid URL length or format.");
  }

  const trimmed = rawUrl.trim();
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error("Could not parse URL.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs are allowed.");
  }

  if (parsed.username || parsed.password) {
    throw new Error("URLs with embedded credentials are not allowed.");
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !hostname ||
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".localhost")
  ) {
    throw new Error("Access to internal or local network hosts is blocked.");
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error("Access to private or loopback IP addresses is blocked.");
    }
    return parsed;
  }

  let resolved: Array<{ address: string; family: number }>;
  try {
    resolved = await dns.lookup(hostname, { all: true });
  } catch {
    throw new Error(`Could not resolve hostname: ${hostname}`);
  }

  if (!resolved || resolved.length === 0) {
    throw new Error(`No DNS records found for: ${hostname}`);
  }

  for (const record of resolved) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error("Resolved IP address is in a private or restricted range.");
    }
  }

  return parsed;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : " ";
    })
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : " ";
    })
    // &amp; last, so "&amp;lt;" becomes "&lt;" and not "<"
    .replace(/&amp;/gi, "&");
}

function extractReadableTextFromHtml(html: string): {
  title: string;
  description: string;
  content: string;
} {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]).replace(/\s+/g, " ").trim() : "Untitled Page";

  const descMatch =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["'][^>]*>/i) ||
    html.match(/<meta[^>]+content=["']([\s\S]*?)["'][^>]+name=["']description["'][^>]*>/i);
  const description = descMatch ? decodeHtmlEntities(descMatch[1]).replace(/\s+/g, " ").trim() : "";

  // Strip non-content blocks before flattening tags
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|tr|section|article|br)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  const text = decodeHtmlEntities(cleaned)
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter((line) => line.length > 0)
    .join("\n");

  return {
    title: title.slice(0, 200),
    description: description.slice(0, 500),
    content: text.slice(0, 9000),
  };
}

export async function fetchReadableWebpage(rawUrl: string): Promise<WebpageReadResult> {
  let currentUrl = await validatePublicHttpUrl(rawUrl);
  const maxRedirects = 3;

  // One timeout covers redirects + headers + body streaming (a slow-drip server can't hang us)
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    let response: Response | null = null;

    for (let hop = 0; hop <= maxRedirects; hop++) {
      const res = await fetch(currentUrl.toString(), {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; lailaWebReader/1.0)",
          Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        await res.body?.cancel().catch(() => {});
        if (!location || hop === maxRedirects) {
          throw new Error("Too many redirects or invalid redirect target.");
        }
        const nextResolved = new URL(location, currentUrl).toString();
        currentUrl = await validatePublicHttpUrl(nextResolved);
        continue;
      }

      response = res;
      break;
    }

    if (!response) {
      throw new Error("Failed to fetch webpage.");
    }

    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`Website returned HTTP ${response.status}`);
    }

    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    if (
      contentType &&
      !contentType.includes("text/") &&
      !contentType.includes("application/xhtml+xml") &&
      !contentType.includes("application/json")
    ) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`Unsupported content type for reading: ${contentType}`);
    }

    // Read up to 1MB safely
    const reader = response.body?.getReader();
    const maxBytes = 1024 * 1024;
    let received = 0;
    const chunks: Uint8Array[] = [];

    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          received += value.byteLength;
          if (received > maxBytes) {
            chunks.push(value.subarray(0, value.byteLength - (received - maxBytes)));
            await reader.cancel().catch(() => {});
            break;
          }
          chunks.push(value);
        }
      }
    }

    const rawBody = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf-8");

    if (contentType.includes("text/plain") || contentType.includes("application/json")) {
      return {
        url: currentUrl.toString(),
        title: currentUrl.hostname,
        description: "",
        content: rawBody.slice(0, 9000),
      };
    }

    const extracted = extractReadableTextFromHtml(rawBody);
    return {
      url: currentUrl.toString(),
      title: extracted.title || currentUrl.hostname,
      description: extracted.description,
      content: extracted.content,
    };
  } catch (err: any) {
    if (err?.name === "AbortError") {
      throw new Error("Website took too long to respond (timeout).");
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

export async function performWebSearchAndExplain(
  ai: GoogleGenAI,
  query: string,
  userQuestion?: string
): Promise<WebSearchResult> {
  const prompt = userQuestion
    ? `Search the web for "${query}" and explain clearly in natural Roman Hinglish (Hindi words written in English/Roman alphabet + simple English, never Devanagari script) so MAJNU understands everything. Specifically answer: ${userQuestion}`
    : `Search the web for "${query}". Give a clear, friendly, easy-to-understand explanation in natural Roman Hinglish (Hindi words written in English/Roman alphabet + simple English, never Devanagari script) covering the key facts and useful details.`;

  const response = await generateContentWithFallback(ai, {
    contents: prompt,
    config: {
      tools: [{ googleSearch: {} }],
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const summary = response.text || "Search results mil gaye hain, par summary generate nahi ho paayi.";
  const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const seenUrls = new Set<string>();
  const sources: WebSource[] = [];

  for (const chunk of rawChunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (uri && /^https?:\/\//i.test(uri) && !seenUrls.has(uri)) {
      seenUrls.add(uri);
      sources.push({
        title: (title || new URL(uri).hostname).slice(0, 120),
        url: uri,
      });
    }
  }

  return {
    query,
    summary,
    sources: sources.slice(0, 8),
  };
}

export async function explainWebpageContent(
  ai: GoogleGenAI,
  page: WebpageReadResult,
  question?: string
): Promise<string> {
  const prompt = question
    ? `Webpage Title: ${page.title}\nURL: ${page.url}\n\nExtracted Content:\n${page.content.slice(0, 6500)}\n\nExplain and answer MAJNU's question in friendly, natural Roman Hinglish (Hindi words in English/Roman alphabet + simple English, never Devanagari script): ${question}`
    : `Webpage Title: ${page.title}\nURL: ${page.url}\n\nExtracted Content:\n${page.content.slice(0, 6500)}\n\nSummarize and explain everything important on this page in friendly, natural Roman Hinglish (Hindi words in English/Roman alphabet + simple English, never Devanagari script).`;

  const response = await generateContentWithFallback(ai, {
    contents: prompt,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  return response.text || page.content.slice(0, 800);
}

export async function analyzeTabScreenshot(
  ai: GoogleGenAI,
  imageBase64: string,
  mimeType = "image/png",
  question?: string
): Promise<TabAnalysisResult> {
  const prompt = question
    ? `You are looking at a screenshot of another browser tab shared by MAJNU. Read the visible text, headings, UI, and content carefully. Answer MAJNU's question in friendly Roman Hinglish (Hindi words in English/Roman alphabet + simple English, never Devanagari script): "${question}". Return JSON with keys: title, summary, extractedText.`
    : `You are looking at a screenshot of another browser tab shared by MAJNU. Read all key visible text, headings, search results, or article content on the screen, and explain what this tab is about in friendly Roman Hinglish (Hindi words in English/Roman alphabet + simple English, never Devanagari script). Return JSON with keys: title, summary, extractedText.`;

  const response = await generateContentWithFallback(ai, {
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: imageBase64,
          },
        },
        { text: prompt },
      ],
    },
    config: {
      responseMimeType: "application/json",
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  try {
    const parsed = JSON.parse((response.text || "{}").trim());
    return {
      title: String(parsed.title || "Captured Browser Tab"),
      summary: String(parsed.summary || "Tab content analyzed."),
      extractedText: String(parsed.extractedText || parsed.summary || ""),
    };
  } catch {
    const fallbackText = response.text || "Tab screenshot analyzed.";
    return {
      title: "Captured Browser Tab",
      summary: fallbackText,
      extractedText: fallbackText,
    };
  }
}
