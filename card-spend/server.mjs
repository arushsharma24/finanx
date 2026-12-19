import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { pathToFileURL, fileURLToPath } from "node:url";
import { readStatements } from "./statements.mjs";

const host = "127.0.0.1";
const defaultRoot = fileURLToPath(new URL("./credit_cards/", import.meta.url));
const assets = new Map([
  ["/", ["index.html", "text/html"]],
  ["/app.js", ["app.js", "text/javascript"]],
  ["/report.js", ["report.js", "text/javascript"]],
  ["/styles.css", ["styles.css", "text/css"]]
]);

export function createDashboardServer(root = defaultRoot) {
  return createServer(async (request, response) => {
    const port = request.socket.localPort;
    const localHosts = [host + ":" + port, "localhost:" + port];
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    response.setHeader("Content-Security-Policy",
      "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    const crossSiteDataRequest = request.url !== "/" && request.headers["sec-fetch-site"] === "cross-site";
    if (!localHosts.includes(request.headers.host) || crossSiteDataRequest) {
      response.writeHead(403).end();
      return;
    }
    if (request.method !== "GET") {
      response.writeHead(405, { Allow: "GET" }).end();
      return;
    }

    try {
      if (request.url === "/api/statements") {
        const cards = await readStatements(root);
        response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        response.end(JSON.stringify({ cards }));
        return;
      }
      const asset = assets.get(request.url);
      if (!asset) {
        response.writeHead(404).end();
        return;
      }
      const [filename, contentType] = asset;
      const content = await readFile(new URL("./web/" + filename, import.meta.url));
      response.writeHead(200, { "Content-Type": contentType + "; charset=utf-8" }).end(content);
    } catch {
      response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" }).end("Could not read the dashboard or credit_cards folder.");
    }
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = Number(process.env.PORT ?? 4173);
  const server = createDashboardServer();
  server.on("error", (error) => {
    console.error("Could not start the dashboard. " + error.message);
    process.exitCode = 1;
  });
  server.listen(port, host, () => console.log("Card Spend is running at http://" + host + ":" + server.address().port));
}
