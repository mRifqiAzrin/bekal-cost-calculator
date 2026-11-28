# BEKAL running cost calculator

A static page that estimates the monthly cost of AI model usage plus AWS hosting. No build step and no dependencies.

## Run it

Open `index.html` in a browser.

## Publish on GitHub Pages

1. Push these files to a GitHub repository.
2. In the repository, open **Settings > Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, then `main` and `/ (root)`.

A GitHub Pages site is normally visible to anyone with the address.

## Update prices

All prices are in `prices.js` with the date they were checked and links to their sources. They do not update by themselves.

## Test

```
node test.js
```

## Limits

Usage defaults (tokens, requests, traffic, instance capacity) are assumptions, not measurements. AWS prices are on-demand rates for Asia Pacific (Singapore). The page lists what is left out.
