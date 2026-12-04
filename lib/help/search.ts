// Recherche dans la documentation validée (utilisable hors connexion, côté client).
// L'assistant PDV 360 ne répond QU'À PARTIR de ces articles : jamais d'invention.

export type HelpArticle = {
  id: string;
  slug: string;
  title: string;
  category: string;
  kind: "article" | "faq" | "video" | "pdf";
  summary: string | null;
  body: string;
  media_url: string | null;
  context: string | null;
  sort_order: number;
};

const STOP = new Set(
  "le la les un une des de du d l et ou a à au aux en pour par sur dans avec est sont que qui quoi comment je j me mon ma mes ce cet cette il elle on nous vous ne pas plus faire".split(" "),
);

export function normalize(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ");
}

function terms(q: string) {
  return normalize(q)
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map((t) => (t.length > 4 ? t.slice(0, Math.max(4, t.length - 2)) : t)); // racine grossière (pluriels, conjugaisons)
}

export function searchArticles(articles: HelpArticle[], q: string, limit = 8) {
  const ts = terms(q);
  if (ts.length === 0) return [];
  return articles
    .map((a) => {
      const title = normalize(a.title);
      const sum = normalize(a.summary ?? "");
      const body = normalize(a.body);
      let score = 0;
      let matched = 0;
      for (const t of ts) {
        let hit = false;
        if (title.includes(t)) {
          score += 6;
          hit = true;
        }
        if (sum.includes(t)) {
          score += 3;
          hit = true;
        }
        const n = body.split(t).length - 1;
        if (n) {
          score += Math.min(n, 4);
          hit = true;
        }
        if (hit) matched++;
      }
      // Exige qu'une majorité des mots de la question soient présents.
      if (matched < Math.ceil(ts.length / 2)) score = 0;
      return { a, score };
    })
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score)
    .slice(0, limit);
}

/** Réponse de l'assistant : extrait de l'article le plus pertinent, ou aveu d'ignorance. */
export function assistantAnswer(articles: HelpArticle[], q: string) {
  const found = searchArticles(articles, q, 3);
  if (found.length === 0 || found[0].score < 6) return { kind: "unknown" as const, related: found.map((f) => f.a) };
  const best = found[0].a;
  const ts = terms(q);
  // Paragraphe le plus pertinent de l'article
  const paras = best.body.split(/\n\n+/);
  const scored = paras
    .map((p) => ({ p, s: ts.reduce((n, t) => n + (normalize(p).includes(t) ? 1 : 0), 0) }))
    .sort((a, b) => b.s - a.s);
  return { kind: "answer" as const, article: best, excerpt: scored[0]?.s ? scored[0].p : paras[0], related: found.slice(1).map((f) => f.a) };
}
