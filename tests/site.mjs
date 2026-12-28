// A small website on this computer for the trip tests: articles, a timetable, pdfs, a sign-in page,
// a missing page and a slow one. site.down = true makes it unreachable.
import http from "node:http";
import zlib from "node:zlib";

const article = (title, body) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head><body>
<nav><a href="/">start</a> <a href="/a">huts</a> <a href="/b">weather</a></nav>
<div class="cookie-banner">we use cookies, accept everything now please</div>
<main><article><h1>${title}</h1>${body}</article></main>
<div style="height:9000px"></div><img id="late" loading="lazy" src="/late.png" width="320" height="200" alt="far down">
<aside class="related">read next: ten huts you must see</aside><footer>imprint, contact, privacy</footer>
<script>document.body.dataset.ran = "yes"</script></body></html>`;

const HUT = `<p>The Falkenhütte is open from the middle of June until the first weekend of October, depending on the snow, and it has 130 places to sleep.</p>
<p>Dinner is served from six in the evening. If you arrive later than that, call ahead, because the kitchen closes early on quiet days.</p>
<figure><img src="/hut.png" width="320" height="200" alt="the hut in the evening"><figcaption>the hut in the evening</figcaption></figure>
<h2>Getting there</h2>
<p>From the village it takes about four hours on foot. The path is marked, but the last part is steep and slippery after rain, so take <b>proper shoes</b> with you.</p>
<ul><li>bus to the last stop</li><li>follow the river, then the signs</li><li>there is water at the halfway point</li></ul>
<p>Places have to be booked in advance on <a href="/book">the hut's own page</a>, and cancelled at least three days before if your plans change.</p>`;
const BUS = `<p>The bus runs every day in summer. On Sundays and public holidays the first bus is one hour later than on the other days of the week.</p>
<table><tr><th>stop</th><th>first</th><th>last</th></tr><tr><td>village</td><td>06:40</td><td>18:10</td></tr><tr><td>valley end</td><td>07:25</td><td>18:55</td></tr></table>
<p>Tickets are sold on the bus, in cash only. Dogs travel free, bicycles need a ticket of their own, and there is room for four of them.</p>
<p>In winter the bus only goes as far as the village, and the road behind it is closed until the snow has gone, usually some time in May.</p>`;

function pdf(text) {
  const stream = `BT /F1 18 Tf 60 700 Td (${text}) Tj ET`;
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>", `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  let out = "%PDF-1.4\n";
  const at = objects.map((o, i) => {
    const from = out.length;
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return from;
  });
  const xref = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

function png(width, height) {
  const crc = (b) => {
    const out = Buffer.alloc(4);
    out.writeUInt32BE(zlib.crc32(b));
    return out;
  };
  const chunk = (type, data) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    return Buffer.concat([length, body, crc(body)]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 120)]);
  return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(Buffer.concat(Array(height).fill(row)))), chunk("IEND", Buffer.alloc(0))]);
}

export async function startSite() {
  const site = { hits: {}, fixed: false };
  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://x");
    site.hits[pathname] = (site.hits[pathname] ?? 0) + 1;
    const html = (status, text) => response.writeHead(status, { "content-type": "text/html; charset=utf-8" }).end(text);
    if (pathname === "/hut") return html(200, article("Falkenhütte: opening times", HUT));
    if (pathname === "/bus") return html(200, article("Bus timetable, summer", BUS));
    if (pathname === "/weather") return site.fixed ? html(200, article("Mountain weather", HUT.replaceAll("hut", "peak"))) : html(503, "<h1>down for maintenance</h1>");
    if (pathname === "/login") return html(200, `<title>Sign in</title><form><input name="user" value=""><input type="password" name="pw"><button>sign in</button></form>`);
    if (pathname === "/tiles") return html(200, `<title>Shop</title>${"<div><a href='/x'>buy</a></div>".repeat(30)}`);
    if (pathname === "/hut.png" || pathname === "/late.png") return response.writeHead(200, { "content-type": "image/png" }).end(png(320, 200));
    if (pathname === "/guide.pdf" || pathname === "/ticket") return response.writeHead(200, { "content-type": "application/pdf" }).end(pdf(pathname === "/ticket" ? "Ticket number 4711 to the valley end, valid all day" : "Packing guide for the ridge, bring water and a warm jacket"));
    if (/^\/slow/.test(pathname)) return void setTimeout(() => html(200, article(`Slow page ${pathname.slice(5)}`, HUT)), 2500);
    html(404, "<h1>not found</h1>");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  site.port = server.address().port;
  site.url = `http://127.0.0.1:${site.port}`;
  site.close = () => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  };
  return site;
}
