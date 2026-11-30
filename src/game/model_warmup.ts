// The champion models and spell effects warm into the browser's cache from
// the landing and the home, once the Star Orchard's model is in (the map
// warm-up, map_warmup.ts, decides whether and when either starts). They go
// one file at a time, so the queue's and the select's own requests always
// find a free line: all of them at once held those requests up for
// seconds. The warm-up stands down as soon as the models' own loader
// begins (the select, a practice pick, a renderer): from there it asks for
// every file itself, and finds the warmed ones in the cache. A file that
// fails is skipped; the loader asks for it again in its turn. Pure but for
// the fetch it is handed, so tests/model_warmup.test.ts can drive it.

export interface ModelWarmupDeps {
  // Fetches one file to its end, so the browser keeps it.
  fetchOne: (url: string) => Promise<unknown>;
  // True once the models' own loader has begun.
  taken: () => boolean;
}

// Resolves with how many files were fetched before it ran out of files or
// stood down.
export async function warmModelFiles(
  urls: readonly string[],
  deps: ModelWarmupDeps,
): Promise<number> {
  let fetched = 0;
  for (const url of urls) {
    if (deps.taken()) break;
    try {
      await deps.fetchOne(url);
      fetched++;
    } catch {
      // Left to the loader, which asks again.
    }
  }
  return fetched;
}
