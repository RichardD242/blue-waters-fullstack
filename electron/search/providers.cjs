// Online web search: the provider's own results page, opened as a normal page in the tab.
// No api, no scraping, no hidden requests. The page keeps the provider's branding and layout.

const PROVIDERS = {
  google: { label: "Google", template: "https://www.google.com/search?q=%s" },
  brave: { label: "Brave Search", template: "https://search.brave.com/search?q=%s" },
  duckduckgo: { label: "DuckDuckGo", template: "https://duckduckgo.com/?q=%s" },
};

const DEFAULT_ENGINE = "google";

/** a custom template must be https and contain %s exactly where the query goes */
function isValidTemplate(template) {
  if (typeof template !== "string" || !template.includes("%s")) return false;
  try {
    const url = new URL(template.replace("%s", "test"));
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

function templateFor(engine, customTemplate) {
  if (engine === "custom" && isValidTemplate(customTemplate)) return customTemplate;
  return (PROVIDERS[engine] ?? PROVIDERS[DEFAULT_ENGINE]).template;
}

function searchUrl(query, engine, customTemplate) {
  return templateFor(engine, customTemplate).replace("%s", encodeURIComponent(String(query).trim()));
}

module.exports = { PROVIDERS, DEFAULT_ENGINE, isValidTemplate, searchUrl };
