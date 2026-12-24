// What a failed page load means, in plain words (chromium net error codes)
export function describeLoadError(code: number, url: string): { title: string; detail: string; offline: boolean } {
  let host = url;
  try {
    host = new URL(url).hostname;
  } catch {}
  if (code === -106) return { title: "no connection", detail: "this computer isn't connected to the internet", offline: true };
  if (code === -105 || code === -137) return { title: "site not found", detail: `${host} couldn't be found. check the address`, offline: false };
  if (code === -102) return { title: "connection refused", detail: `${host} refused to connect`, offline: false };
  if (code === -7 || code === -118) return { title: "the site took too long", detail: `${host} didn't answer in time`, offline: false };
  if (code === -21 || code === -100 || code === -101 || code === -109) return { title: "the connection was lost", detail: `the connection to ${host} broke off`, offline: false };
  if (code <= -200 && code > -300) return { title: "this connection isn't secure", detail: `${host} has a security certificate that couldn't be trusted, so fjord ranger didn't open it`, offline: false };
  if (code === -312) return { title: "blocked port", detail: `${url} uses a port browsers don't open for safety`, offline: false };
  if (code === -20) return { title: "blocked", detail: `${host} can't be opened here`, offline: false };
  return { title: "this page couldn't load", detail: `${host} didn't load (error ${code})`, offline: false };
}
