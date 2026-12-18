# Collection

Offline collection and sales ledger for knives, electronics, and anything else you flip or keep. It replaces a personal spreadsheet: Keepers, Upgrades / Wishlist, For Sale, and Sold, with profit after fees and shipping.

GitHub Pages serves this repository from the `main` branch root:

https://connorschmidtee-cell.github.io/collection/

## Pages

In the repository settings, open Pages. Deploy from the `main` branch, folder `/ (root)`. There is no build step. Paths are relative (`./`) so the site works at `/collection/` and still loads with no network after the first visit.

## Ledger

- **Owned** is Keepers plus For Sale. **Invested** is the sum of their purchase prices.
- **For sale** is the listing count. Asking is the sum of target / listing prices.
- **Revenue**, **fees**, and **net** include Sold items only.
- Net for a sold item is `sale price - purchase price - fees & shipping`. A blank price counts as $0 once the item is Sold.
- Wishlist purchase prices are not invested and are not profit.
- The category filter applies to the summary and the list. Knives and Electronics are built in; add your own.

Prices are stored on this device as integer cents in IndexedDB (`collection`). CSV and JSON backups use dollar amounts.

## Import and export

CSV import reads the first row as titles and lets you map columns, so a Google Sheet tab can come across without being reformatted first. Extra fee and shipping columns can be added together. Unmapped columns such as steel, handle, and condition can be appended to specs. Import adds rows.

JSON backup is the full copy. Restoring it replaces the collection on this device.

Nothing is uploaded. There is no account and no tracking.

## Develop

```bash
node --test
sh scripts/preview.sh
```

The preview URL is `http://127.0.0.1:8765/collection/`. Icons can be redrawn with `python3 scripts/render-icons.py`.
