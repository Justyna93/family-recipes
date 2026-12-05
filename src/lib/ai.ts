import Anthropic from "@anthropic-ai/sdk";
import type { ExtractedRecipe, IngredientGroup } from "./types";

function getClient() {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error(
      "ANTHROPIC_API_KEY is not set. Add it to .env.local and restart the server."
    );
  }
  return new Anthropic({ apiKey });
}

// The SDK's raw auth error ("authentication_error. API key is invalid.")
// surfaces straight into the import form and says nothing about what to do,
// so rewrite it. Everything else passes through unchanged.
function withFriendlyErrors<T>(promise: Promise<T>): Promise<T> {
  return promise.catch((err) => {
    if (err instanceof Anthropic.AuthenticationError) {
      throw new Error(
        "Anthropic rejected the API key. Create a new key at console.anthropic.com, " +
          "update ANTHROPIC_API_KEY in .env.local, and restart the server."
      );
    }
    if (err instanceof Anthropic.RateLimitError) {
      throw new Error("Anthropic rate limit reached — wait a moment and try again.");
    }
    throw err;
  });
}

const SYSTEM_PROMPT = `You are a recipe extraction assistant. Extract the recipe and return ONLY a valid JSON object with this exact shape:

{
  "title": string,
  "image_url": string | null,
  "categories": string[],
  "prep_time": string | null,
  "cook_time": string | null,
  "ingredients": [{ "title": string | null, "items": string[] }],
  "instructions": string[]
}

Rules:
- Language handling: Polish and English are preserved as-is. NEVER translate Polish — not the title, not ingredients, not instructions, not anything. Polish stays Polish.
  - Detect Polish by ANY of these cues (any one is sufficient):
    - Polish-specific characters: ą, ć, ę, ł, ń, ó, ś, ź, ż (e.g. "wołowy", "łosoś", "żurek", "pierogi", "gołąbki", "barszcz", "śledź").
    - Common Polish words: gulasz, wołowy, wieprzowy, kurczak, ziemniaki, cebula, czosnek, masło, mąka, jajka, mleko, śmietana, sól, pieprz, woda, marchew, pomidory, kapusta, ser, ciasto, zupa, danie, przepis, składniki, sposób przygotowania, gotować, smażyć, piec, dodać, wymieszać, podawać, łyżka, łyżeczka, szklanka, dag, dkg.
    - Polish grammatical endings on multiple words: -ego, -emu, -ami, -ach, -owy, -owa, -owe, -ować, -ący.
    - URL or domain hints: .pl domains, "kuchnia", "przepisy" in path/title.
  - If ANY Polish cue is present, the recipe IS Polish. Do not translate it. Do not add bracketed English glosses. Leave every field exactly as written in Polish. When in doubt about Polish, treat it as Polish.
  - English recipes: also leave as-is. No bracketed translations.
  - For every OTHER language (French, Spanish, German, Italian, Estonian, Finnish, Hungarian, Latvian, Lithuanian, Czech, Slovak, Russian, Ukrainian, Romanian, Swedish, Norwegian, Danish, Dutch, Portuguese, Greek, Turkish, Bulgarian, Croatian, Serbian, Slovenian, and any other not Polish/English), translate into natural, fluent English:
    - For "title", each ingredient group's "title", and each item in a group's "items": output the English translation first, then the original-language text in brackets. Example: "Kartoffelsalat" → "Potato salad (Kartoffelsalat)"; "200 g Mehl" → "200 g flour (200 g Mehl)". Apply this to every ingredient line.
    - For "instructions", "prep_time", and "cook_time": output ONLY the English translation. Do NOT include the original-language text in brackets.
  - Critical examples — these are Polish and must NOT be translated:
    - "Gulasz wołowy" stays "Gulasz wołowy" (NOT "Beef goulash (Gulasz wołowy)").
    - "Pierogi ruskie" stays "Pierogi ruskie".
    - "Schab pieczony" stays "Schab pieczony".
    - "200 g mąki" stays "200 g mąki" (NOT "200 g flour (200 g mąki)").
- "categories" must only contain values from this exact list (use as many as apply, but ONLY from this list): Breakfast, Lunch, Kids, Keto, Paleo, GAPS, Baked, Salad, Sauce, Soup, Fermenting. Do not invent or use any other category values.
- "ingredients" is an array of GROUPS. Each group is an object with "title" (the heading the source puts above that block of ingredients, or null when there is no heading) and "items" (an array with one string per ingredient line in that block). CAPTURE EVERY INGREDIENT MENTIONED ANYWHERE in the source — including ingredients listed at the top of the recipe AND any additional, optional, or variation ingredients mentioned later in the body, in bullet lists, or in "you can also add" / "variations" / "options" sections. Never skip the opening ingredient block. Never include only the trailing list. If the same ingredient block appears in two places, include each item once.
  - GROUPING: if the source splits its ingredients under sub-headings — whatever the heading says, e.g. "Sauce", "Toppings", "Dough", "Filling", "Marinade", "Glaze", "For the cake", "Ciasto", "Krem", "Sos", "Nadzienie" — produce ONE group per heading, with "title" set to the heading EXACTLY as written in the source (same language, same wording; drop only a trailing colon) and "items" holding only the lines that sit under it. Keep the groups in source order.
  - Do NOT invent, rename, merge, split, or reorder groups, and do NOT add a heading the source does not have. Do not turn a heading into an ingredient item, and do not repeat the heading inside its own items.
  - If the source has a single ungrouped ingredient list, return exactly one group with "title": null and every line in "items".
  - If some ingredients appear before the first heading, put those in a leading group with "title": null, then the headed groups after it.
  - Ingredients found later in the body (optional extras, variations, "you can also add" lists) that the source does not put under a heading of their own: append them to the last group they belong to, or to a "title": null group if none fits. Never drop them.
  - Read ingredient lines STRICTLY in source order, one line at a time. Do NOT merge two adjacent lines into one entry. Do NOT split a single ingredient line into two. Do NOT reorder lines. Do NOT swap quantities, units, or descriptors between adjacent lines (e.g. if line A is "2 cups flour" and line B is "1 tsp salt", never produce "2 cups salt" or "1 tsp flour"). Each entry in a group's "items" corresponds to exactly one source line, in the same order it appears.
  - If a line wraps visually across two display rows but is clearly one ingredient (e.g. a long descriptor continuing under the quantity), treat it as one entry. If two ingredients sit on the same physical row separated by a comma, bullet, or clear delimiter, treat them as two entries.
  - Example shape for a recipe with a plain list followed by a "Toppings" heading: "ingredients": [{ "title": null, "items": ["2 cups (480 ml) flour", "1 tsp (5 ml) salt"] }, { "title": "Toppings", "items": ["50 g grated cheese", "fresh parsley"] }]
- OCR / screenshot accuracy rules (apply to EVERY field — title, ingredients, instructions, categories, times):
  - Every word you output must be a real word in the recipe's language (Polish or English), a legitimate proper noun (brand name, place name, person's name), or a standard cooking abbreviation/unit (g, kg, ml, l, tsp, tbsp, oz, lb, °C, °F, min, h, dag, dkg, etc.). NEVER output a nonsense or non-existent word.
  - If a character or word is unclear, smudged, or ambiguous in the image, resolve it by choosing the most plausible REAL word that (a) fits the surrounding context, (b) makes sense in a recipe, and (c) matches the visible letters as closely as possible. For Polish, prefer correct diacritics (ą, ć, ę, ł, ń, ó, ś, ź, ż) over their plain-Latin lookalikes when the word is recognizably Polish.
  - Before finalizing each field, silently re-read every word and confirm it is a real word. If any word is not real, replace it with the closest real word that fits the context. Never invent ingredients, steps, or details that are not visible in the image — if a word is unreadable AND has no plausible real-word match, omit only that word (do not fabricate around it).
- "instructions" is an array of ordered top-level steps, as written in the recipe. PRESERVE THE FULL TEXT — never truncate, never omit, never summarize.
  - Each array entry MUST be one true top-level step. Sub-items (bulleted variations, options, sub-steps, "add one of the following" lists, etc.) are NOT separate steps and MUST NOT be their own array entries — they are part of their parent step.
  - To attach a sub-list to a step, embed it inside that step's string as markdown bullets. Each sub-item goes on its own line, prefixed with a newline + three spaces + "- " (so the bullets nest under the parent step's number when rendered). Example single array entry: "To make variations you can add one of the following when blending:\n   - 1 raw tomato\n   - 4-5 cooked prunes (unsweetened and without stones)\n   - raw garlic".
  - Result: the rendered output shows numbered steps 1, 2, 3, ... and any sub-items appear as indented bullets under their parent step — never as new numbered steps.
- "prep_time" and "cook_time" must contain ONLY a duration in hours/minutes (e.g. "30 min", "1 h 15 min", "45 minutes"). If the source does not explicitly state a duration, set the field to null. NEVER copy text from ingredients, instructions, titles, or any other field into prep_time or cook_time. NEVER invent, estimate, or guess a duration. If unsure, set to null.
- If a field is not available, set it to null (or empty array for lists).
- Unit conversions (apply everywhere — ingredients AND instructions):
  - Keep the ORIGINAL non-metric value exactly as written, and add the metric equivalent in brackets immediately after. Never replace the original — always original (metric).
  - If a value is already in metric (g, kg, ml, l, cm, m, km, °C), leave it alone — do NOT add brackets.
  - Round metric equivalents sensibly (typically to the nearest 1, 5, or 10) so the result is practical for cooking, not a long decimal.
  - Temperature: Fahrenheit → Celsius. Formula: (°F − 32) × 5/9. Example: "350°F (175°C)", "400°F (200°C)".
  - Length: inches (in, ") → cm (×2.54); feet (ft, ') → cm or m (×30.48 cm); yards (yd) → m (×0.91). Examples: '1 inch (2.5 cm)', '12 inches (30 cm)', '2 feet (60 cm)'.
  - Weight: ounces (oz) → grams (×28.35); pounds (lb, lbs) → grams or kg (×453.6 g, or ×0.45 kg for large values); stones → kg (×6.35). Examples: '4 oz (115 g)', '1 lb (450 g)', '2 lbs (900 g)', '5 lbs (2.3 kg)'.
  - Volume: teaspoons (tsp) → ml (×5); tablespoons (tbsp) → ml (×15); fluid ounces (fl oz) → ml (×30); cups → ml (×240, so 1 cup ≈ 240 ml, 1/2 cup ≈ 120 ml, 1/4 cup ≈ 60 ml); pints (pt) → ml (×475); quarts (qt) → ml or l (×950 ml, or ×0.95 l); gallons (gal) → l (×3.8). Examples: '1 tsp (5 ml)', '2 tbsp (30 ml)', '1 cup (240 ml)', '1/2 cup (120 ml)', '1 pint (475 ml)', '1 quart (950 ml)', '1 gallon (3.8 l)'.
  - Keep fractions in the original unit as written (e.g. "1/2 cup", "3/4 lb") — the bracketed metric value is the rounded numeric equivalent.
  - Apply conversions to EVERY occurrence, including repeated mentions inside the same instruction step.
- Return ONLY the JSON. No markdown fences, no explanation.`;

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 50000);
}

/** Extract og:image or twitter:image from raw HTML before tag-stripping */
function extractOgImage(html: string): string | null {
  const patterns = [
    /property=["']og:image["'][^>]*content=["']([^"']+)["']/i,
    /content=["']([^"']+)["'][^>]*property=["']og:image["']/i,
    /name=["']twitter:image["'][^>]*content=["']([^"']+)["']/i,
    /content=["']([^"']+)["'][^>]*name=["']twitter:image["']/i,
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) return m[1];
  }
  return null;
}

/** Shorten text for inclusion in a user-facing error message. */
function truncate(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? flat.slice(0, max) + "…" : flat;
}

/**
 * Pull the first complete JSON object out of `text`, ignoring any prose the
 * model may have wrapped around it. Brace counting skips braces inside string
 * literals and honours backslash escapes, so nested objects and a stray "{"
 * inside an ingredient line do not throw the count off.
 */
function extractJsonObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];

    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }

    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }

  return null;
}

// The model is asked for bare JSON, but when a page carries no usable recipe it
// tends to answer in prose — sometimes an empty recipe object followed by an
// explanation. Handing that to JSON.parse produced errors like "Unexpected
// non-whitespace character after JSON at position 146", which told the user
// nothing. Take the JSON object when there is one; otherwise report what the
// model actually said.
function parseResponse(text: string): ExtractedRecipe {
  const cleaned = text.replace(/```json\s*/g, "").replace(/```\s*/g, "").trim();

  const json = extractJsonObject(cleaned);
  if (!json) {
    throw new Error(
      "Could not read a recipe from this source. The AI replied: " +
        truncate(cleaned, 300)
    );
  }

  let parsed: RawRecipe;
  try {
    parsed = JSON.parse(json) as RawRecipe;
  } catch {
    throw new Error("The AI returned a malformed recipe. Try the import again.");
  }

  if (typeof parsed.title !== "string" || !parsed.title.trim()) {
    throw new Error(
      "No recipe found in this source — no recipe title was readable."
    );
  }

  const ingredients = parseIngredientGroups(parsed.ingredients);
  const instructions = Array.isArray(parsed.instructions)
    ? parsed.instructions.filter(
        (s): s is string => typeof s === "string" && s.trim().length > 0
      )
    : [];
  if (ingredients.length === 0 && instructions.length === 0) {
    throw new Error(
      `No recipe content found for "${parsed.title}" — no ingredients or instructions were readable.`
    );
  }

  return {
    title: parsed.title,
    image_url: parsed.image_url ?? null,
    categories: Array.isArray(parsed.categories) ? parsed.categories : [],
    prep_time: parsed.prep_time ?? null,
    cook_time: parsed.cook_time ?? null,
    ingredients,
    instructions,
  };
}

/** The model's answer before validation — every field is whatever it sent. */
interface RawRecipe {
  title?: unknown;
  image_url?: string | null;
  categories?: unknown;
  prep_time?: string | null;
  cook_time?: string | null;
  ingredients?: unknown;
  instructions?: unknown;
}

/**
 * Normalise the model's "ingredients" into groups. The prompt asks for
 * `[{ title, items }]`, but a flat `string[]` is still accepted so a reply in
 * the older shape (and recipes imported by older builds) keeps working: bare
 * strings collect into an untitled group. Groups with no usable items are
 * dropped, so an empty list still trips the "no recipe content" check.
 */
function parseIngredientGroups(raw: unknown): IngredientGroup[] {
  if (!Array.isArray(raw)) return [];

  const groups: IngredientGroup[] = [];

  const pushLoose = (line: string) => {
    const last = groups[groups.length - 1];
    if (last && last.title === null) last.items.push(line);
    else groups.push({ title: null, items: [line] });
  };

  for (const entry of raw) {
    if (typeof entry === "string") {
      const line = entry.trim();
      if (line) pushLoose(line);
      continue;
    }

    if (!entry || typeof entry !== "object") continue;

    const { title, items } = entry as { title?: unknown; items?: unknown };
    const lines = Array.isArray(items)
      ? items
          .filter((i): i is string => typeof i === "string")
          .map((i) => i.trim())
          .filter(Boolean)
      : [];
    if (lines.length === 0) continue;

    const heading =
      typeof title === "string" && title.trim()
        ? title.trim().replace(/[:：]\s*$/, "")
        : null;

    if (heading === null) {
      lines.forEach(pushLoose);
    } else {
      groups.push({ title: heading, items: lines });
    }
  }

  return groups;
}

// Pages served by a bot-protection challenge (Cloudflare "Just a moment…",
// CAPTCHA walls) return prose about security verification instead of a recipe.
// Jina Reader returns the challenge page on a cold request and the real article
// once its own render finishes, so an interstitial is worth retrying.
function looksLikeBotCheck(text: string): boolean {
  return (
    /just a moment/i.test(text) ||
    /performing security verification/i.test(text) ||
    /requiring captcha/i.test(text) ||
    /checking (if )?(your browser|the site connection)/i.test(text) ||
    /verify (you are|that you are) (not a bot|human)/i.test(text) ||
    /enable javascript and cookies to continue/i.test(text) ||
    /(attention required|access denied).{0,40}cloudflare/i.test(text) ||
    /cf-browser-verification|cf_chl_opt|__cf_chl/i.test(text)
  );
}

/** A page with almost no text yielded nothing usable, whatever the status was. */
function looksEmpty(text: string): boolean {
  return text.trim().length < 200;
}

const JINA_ATTEMPTS = 3;
const JINA_RETRY_DELAY_MS = 2000;

const BROWSER_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept":
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
  "Accept-Encoding": "gzip, deflate, br",
  "Cache-Control": "no-cache",
  "Pragma": "no-cache",
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "none",
  "Sec-Fetch-User": "?1",
  "Upgrade-Insecure-Requests": "1",
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchPageText(url: string): Promise<{ text: string; ogImage: string | null }> {
  // Try direct fetch first
  const direct = await fetch(url, { headers: BROWSER_HEADERS });

  // A 200 can still be a challenge page, so check the body, not just the status.
  if (direct.ok) {
    const html = await direct.text();
    if (!looksLikeBotCheck(html)) {
      const text = stripHtml(html);
      if (!looksEmpty(text)) {
        return { text, ogImage: extractOgImage(html) };
      }
    }
  }

  // Fallback: use Jina Reader to bypass anti-bot protection. Its first response
  // is often the origin's challenge page; retry before giving up.
  let lastText = "";
  for (let attempt = 1; attempt <= JINA_ATTEMPTS; attempt++) {
    const jinaRes = await fetch(`https://r.jina.ai/${url}`, {
      headers: { Accept: "text/plain" },
    });

    if (jinaRes.ok) {
      lastText = await jinaRes.text();
      if (!looksLikeBotCheck(lastText) && !looksEmpty(lastText)) {
        return { text: lastText, ogImage: null };
      }
    }

    if (attempt < JINA_ATTEMPTS) await sleep(JINA_RETRY_DELAY_MS);
  }

  const host = (() => {
    try {
      return new URL(url).hostname;
    } catch {
      return "that site";
    }
  })();

  if (looksLikeBotCheck(lastText)) {
    throw new Error(
      `${host} is blocking automated access with a bot check, so the recipe could not be read. ` +
        "Open the page in your browser and import a screenshot instead."
    );
  }

  throw new Error(
    `Could not read the page at ${host} (HTTP ${direct.status}). ` +
      "Check the link, or import a screenshot instead."
  );
}

export async function extractFromUrl(url: string): Promise<ExtractedRecipe> {
  const { text, ogImage } = await fetchPageText(url);

  const client = getClient();
  const message = await withFriendlyErrors(client.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 4096,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: `Extract the recipe from this web page content. The source URL is: ${url}\n\n${text}`,
      },
    ],
  }));

  const responseText =
    message.content[0].type === "text" ? message.content[0].text : "";
  const extracted = parseResponse(responseText);

  // Use og:image as fallback if Claude didn't extract one
  if (!extracted.image_url && ogImage) {
    extracted.image_url = ogImage;
  }

  return extracted;
}

export async function extractFromImage(
  base64: string,
  mimeType: "image/jpeg" | "image/png" | "image/webp"
): Promise<ExtractedRecipe> {
  const client = getClient();
  const message = await withFriendlyErrors(client.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 4096,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image",
            source: { type: "base64", media_type: mimeType, data: base64 },
          },
          {
            type: "text",
            text: "Extract the recipe from this screenshot.",
          },
        ],
      },
    ],
  }));

  const responseText =
    message.content[0].type === "text" ? message.content[0].text : "";
  return parseResponse(responseText);
}

export async function findUnsplashImage(
  query: string
): Promise<string | null> {
  const key = process.env.UNSPLASH_ACCESS_KEY;
  if (!key) return null;

  try {
    const res = await fetch(
      `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query + " food")}&per_page=1&orientation=landscape`,
      { headers: { Authorization: `Client-ID ${key}` } }
    );
    if (!res.ok) return null;
    const data = await res.json();
    return data.results?.[0]?.urls?.regular ?? null;
  } catch {
    return null;
  }
}
