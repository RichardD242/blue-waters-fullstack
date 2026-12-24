# fjord ranger website

The landing page: one photograph, the name in pt serif, a download button and a link to the repository.
Plain static files, no build step, no server, no accounts or keys. It is separate from the desktop
app: nothing here is part of the browser or its installer.

```
website/
├── index.html
├── style.css
├── config.js        the download link
├── main.js          turns the button on once config.js points to a real installer
└── assets/          the photograph (webp + jpg), pt serif regular (fonts/, SIL Open Font License)
                     and the logo, used only as the tab icon
```

## try it locally

Any static file server works, for example from this folder:

```bash
npx serve .
```

## the download button

It points to the Windows zip of the current release, set in `config.js`:

```
https://github.com/RichardD242/blue-waters-fullstack/releases/download/fjord-1.0.0-beta/Fjord-1.0.0-beta-win.zip
```

A new release comes from pushing a tag such as `fjord-1.0.1-beta`: `.github/workflows/release.yml` builds
the app on GitHub and publishes "Fjord 1.0.1 beta" with `Fjord-1.0.1-beta-win.zip`. Then update the link.

Any other address is ignored, so the button never points to something that isn't the real file.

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
