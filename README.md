# Theme repair

Finds contrast failures in a shadcn/ui theme and fixes them with the smallest possible colour change.

```bash
node cli.js path/to/globals.css                      # report, exits 1 if a pair fails
node cli.js path/to/globals.css --fix                # rewrite only the values that must change
node cli.js path/to/globals.css --aaa --lock=primary # 7:1, and never touch --primary
```

`--links` also checks primary as link text. `--controls` also checks input edges and focus rings at 3:1.

## Check every pull request

Add this to `.github/workflows/contrast.yml` in the project that holds your theme. A failing pair is marked on the line to change, with the value to use.

```yaml
name: Contrast
on: pull_request
permissions:
  contents: read
jobs:
  contrast:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 22
      - uses: samidun26/theme-repair@main
        with:
          css: app/globals.css
```

Optional inputs: `level: aaa`, `links: true`, `controls: true`, `lock: primary,ring`.

## What is where

| Path | What it holds |
| --- | --- |
| `engine/` | Pure functions, no DOM and no dependencies. `repair(tokens, options)` is the entry point. |
| `ui/`, `index.html` | The page. Run `npm start` to open it locally. |
| `data/stock-themes.js` | The 24 stock themes from shadcn-ui at commit `3f0c4ac` ([MIT](data/LICENSE-shadcn.md)). |
| `test/` | `npm test` |

Not checked: colours with an opacity modifier (`bg-destructive/60`), chart colours, text over images.

## Licence

[MIT](LICENSE). The stock theme colours come from shadcn-ui, also MIT: see [its notice](data/LICENSE-shadcn.md).
