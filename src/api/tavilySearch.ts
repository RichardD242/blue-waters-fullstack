export interface SearchResult {
  title: string;
  url: string;
  description: string;
}

interface TavilyResult {
  title: string;
  url: string;
  content: string;
}

interface TavilyResponse {
  results?: TavilyResult[];
}

const requestBody = {
  search_depth: "basic" as const,
  max_results: 5,
};

export async function search(query: string, signal?: AbortSignal): Promise<SearchResult[]> {
  const data: TavilyResponse = window.blueWaters
    ? await searchViaElectron(query)
    : await searchViaHttp(query, signal);

  return data.results?.slice(0, 5).map((result) => ({
    title: result.title,
    url: result.url,
    description: result.content,
  })) ?? [];
}

async function searchViaElectron(query: string): Promise<TavilyResponse> {
  const { status, body } = await window.blueWaters!.search({ query, ...requestBody });
  if (status < 200 || status >= 300) {
    throw new Error(`Search request failed with status ${status}`);
  }
  return JSON.parse(body) as TavilyResponse;
}

async function searchViaHttp(query: string, signal?: AbortSignal): Promise<TavilyResponse> {
  const response = await fetch("/api/tavily/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, ...requestBody }),
    signal,
  });

  if (!response.ok) {
    throw new Error(`Search request failed with status ${response.status}`);
  }

  return (await response.json()) as TavilyResponse;
}
