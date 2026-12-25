# fjord ranger website

The landing page: one photograph, the name in pt serif, a download button and a link to the repository.
Plain static files, no build step, no server, no accounts or keys. It is separate from the desktop
app: nothing here is part of the browser or its installer.

```
website/
├── index.html
├── style.css
├── releases.json    the published versions the download chooser lists
├── main.js          the download chooser
└── assets/          the photograph (webp + jpg), pt serif regular (fonts/, SIL Open Font License)
                     and the logo, used only as the tab icon
```

## try it locally

Any static file server works, for example from this folder:

```bash
npx serve .
```

## the download button

"Download" opens a small chooser with the versions in `releases.json`: name, a short label, operating
system, architecture, file type, size, release notes and SHA-256. Only links to assets on this
repository's GitHub releases are accepted. Without JavaScript the button is a plain link to the releases page.

List a version only once its release is really published. After publishing (for example
`fjord-1.0.1-beta.1` from `.github/workflows/release.yml`), add it at the top with the asset's exact
size and SHA-256 from the release (`SHA256SUMS.txt`), give it the label "latest beta", and change the
previous one to "previous beta". Check every link opens before pushing.

## publishing on GitHub Pages

`.github/workflows/website.yml` publishes this folder whenever it changes on `main`.
One-time setup in the repository: **Settings → Pages → Source: GitHub Actions**.

The site then lives at `https://richardd242.github.io/blue-waters-fullstack/`. Every path in it is
relative, so it works there and at the root of a domain.

## a custom domain later

1. Add a file `website/CNAME` containing just the domain, for example `fjordranger.com`.
2. At the domain's DNS provider, point it to GitHub Pages (an `ALIAS`/`A` record for the bare domain,
   or a `CNAME` record to `richardd242.github.io` for a subdomain).
3. In **Settings → Pages**, enter the domain and turn on **Enforce HTTPS**.
