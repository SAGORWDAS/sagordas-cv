# Project notes

Live site: sagordas.cv. Pushing to `main` builds and publishes it through GitHub Pages (`.github/workflows/deploy.yml`).

## Where things are

- `index.html`: all the text, links and the contact form
- `src/style.css`: colours (tokens at the top), layout, the 3D contact cubes
- `src/stage.js`: the 150-tile Three.js scene. `forms` holds one formation per section; sections choose one with `data-form`, and `data-place` names the element it sits on
- `src/main.js`: loads the 3D, tabs, clocks, contact form, clean address
- `public/`: photos, font, CV PDF, share image, `CNAME`

## Services

- Domain: registered at ola.cv. Four A records on the root point to GitHub Pages (185.199.108.153, .109, .110, .111). `www` is a CNAME to the root.
- Contact form: Web3Forms. The key in `data-key` is meant to be public. Delivery was tested and confirmed on 20 Dec 2026.
- If sending fails, the form offers WhatsApp and email links with the message already filled in.

## Content rules

- Only claims backed by the CV or confirmed by Sagor. No invented clients, reviews or results, including for Kavrenholm.
- Red is kept for closed deals and the most important buttons.
- Do not add "I do the work myself" or "(not completed)" back.

## Open item: HTTPS

On 20 Dec 2026 GitHub's certificate was still at `authorization_created`. The domain passed GitHub's health check (valid, HTTPS eligible) with no CAA, AAAA or DS records in the way. The request was reset once, by removing and re-adding the custom domain, at about 22:23 Dhaka time.

1. Check: `gh api repos/SAGORWDAS/sagordas-cv/pages`
2. When `https://sagordas.cv` loads, enforce it: `gh api -X PUT repos/SAGORWDAS/sagordas-cv/pages -F https_enforced=true`
3. If it is still stuck after 24 hours, reset it once more, then contact GitHub Support.
