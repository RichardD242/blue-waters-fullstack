// The saved page in the sample trip pack: a short text of our own as an .mhtml snapshot, the same
// format chromium saves websites in. It says that it's a sample, and it isn't a copy of any website.

const TITLE = "a day in the mountains (sample page)";

const HTML = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${TITLE}</title>
<style>body{margin:0;font:17px/1.65 Georgia,serif;color:#1e293b;background:#fff}nav,footer{font:14px sans-serif;color:#64748b;padding:18px 24px;background:#f1f5f9}main{max-width:680px;margin:0 auto;padding:40px 24px}h1{font-size:36px;line-height:1.2;font-weight:400}h2{font-size:22px;font-weight:400;margin-top:36px}</style></head>
<body><nav>sample website</nav>
<main><article><h1>A day in the mountains</h1>
<p>This is a sample page that comes with Fjord Ranger. It stands in for the pages you would save yourself: hut opening times, bus timetables, trail reports. It opens without internet, like every page you save.</p>
<h2>The evening before</h2>
<p>Save the pages you will want to read on the way, not only the ones you want to read now. A timetable, the phone number of the hut and the weather report are worth more on the ridge than at home.</p>
<p>Look at the whole route on the map, and check that the map really covers it. A route that leaves the map halfway is easy to miss at home and hard to fix outside.</p>
<h2>What to take</h2>
<ul><li>water, and more of it than you think</li><li>a rain jacket, also on a clear morning</li><li>something warm for the top</li><li>a charged phone and a paper note with the plan</li></ul>
<h2>Turning around</h2>
<p>Decide at breakfast when you will turn around, wherever you are by then. It is an easy decision at the table and a difficult one two hundred metres below the summit.</p>
<p>In an emergency, 112 works everywhere in the European Union.</p>
</article></main><footer>sample website, not a real one</footer></body></html>`;

function samplePage() {
  const boundary = "----MultipartBoundary--FjordRangerSamplePage----";
  const body = Buffer.from(HTML, "utf8").toString("base64").replace(/(.{76})/g, "$1\r\n");
  return [
    "From: <Saved by Fjord Ranger>",
    "Snapshot-Content-Location: https://sample.invalid/a-day-in-the-mountains",
    `Subject: ${TITLE}`,
    "MIME-Version: 1.0",
    'Content-Type: multipart/related;',
    '\ttype="text/html";',
    `\tboundary="${boundary}"`,
    "",
    "",
    `--${boundary}`,
    "Content-Type: text/html",
    "Content-Transfer-Encoding: base64",
    "Content-Location: https://sample.invalid/a-day-in-the-mountains",
    "",
    body,
    `--${boundary}--`,
    "",
  ].join("\r\n");
}

module.exports = { TITLE, samplePage };
