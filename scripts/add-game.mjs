#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";

function readArg(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  return process.argv[index + 1] ?? null;
}

function toTitleCase(input) {
  return input
    .split("-")
    .map((chunk) => chunk.charAt(0).toUpperCase() + chunk.slice(1))
    .join(" ");
}

async function ensureDir(dirPath) {
  await fs.mkdir(dirPath, { recursive: true });
}

async function run() {
  const slug = readArg("--slug");
  const title = readArg("--title") ?? (slug ? toTitleCase(slug) : null);

  if (!slug || !title) {
    console.error("Usage: npm run game:add -- --slug <slug> --title \"Title\"");
    process.exit(1);
  }

  if (!/^[a-z0-9-]+$/.test(slug)) {
    console.error("Slug must be lowercase kebab-case: letters, numbers, and dashes only.");
    process.exit(1);
  }

  const projectRoot = process.cwd();
  const gameDir = path.join(projectRoot, "public", "games", slug);
  const manifestPath = path.join(projectRoot, "content", "games", `${slug}.json`);

  try {
    await fs.access(manifestPath);
    console.error(`Manifest already exists: ${manifestPath}`);
    process.exit(1);
  } catch {
    // expected when creating new game
  }

  await ensureDir(gameDir);

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${title}</title>
  </head>
  <body>
    <h1>${title}</h1>
    <p>Replace this file with your game build.</p>
    <script>
      window.parent?.postMessage({ type: "arcade:ready", slug: "${slug}", version: "0.1.0" }, "*");
    </script>
  </body>
</html>
`;

  const manifest = {
    slug,
    title,
    description: `Describe ${title} here.`,
    category: "Arcade",
    embedPath: `/games/${slug}/index.html`,
    tags: ["new"],
    supportsLeaderboard: true,
    supportsGuest: true,
    version: "0.1.0",
  };

  await fs.writeFile(path.join(gameDir, "index.html"), html, "utf8");
  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");

  console.log(`Created new game scaffold: ${slug}`);
  console.log(`- ${path.join("public", "games", slug, "index.html")}`);
  console.log(`- ${path.join("content", "games", `${slug}.json`)}`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
