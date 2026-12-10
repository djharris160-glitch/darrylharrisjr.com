# DarrylHarrisJr.com

Author site for Darryl (D.J.) Harris Jr. and *If I Didn’t Do It, Someone Else Would’ve, So Why Not Me?*

- `site/` is the website Netlify publishes (see `netlify.toml`).
- Every push to `main` redeploys DarrylHarrisJr.com automatically.

## Launch checklist

```
DarrylHarrisJr.com — Launch checklist
=====================================

DEPLOY
- Connected to GitHub: every push to the main branch of djharris160-glitch/darrylharrisjr.com
  redeploys DarrylHarrisJr.com automatically (Netlify project: darrylharrisjr).
- Netlify publishes the site/ folder (set in netlify.toml). No build step.

PAGES
/  ·  /book/  ·  /about/  ·  /free-chapter/  ·  /speaking/  ·  /contact/  ·  /shipping-returns/  ·  /privacy/
Confirmation pages: /thanks/ (Chapter 1), /message-sent/ (contact + speaking),
/order-confirmed/ (after a Stripe purchase)

HOW PEOPLE BUY
- Standard copies (Kindle, paperback, hardcover): Amazon. Kindle is live for pre-order:
  https://www.amazon.com/dp/B0HQ2ZRJ72?th=1
- Paperback: https://www.amazon.com/dp/B0HQ5HVRZX   Hardcover: https://www.amazon.com/dp/B0HQBMQFPV
- When the Kindle edition releases, change its card from "Pre-order on Amazon" to "Buy on Amazon".
- Signed copies (paperback $29.99, hardcover $39.99, + shipping): Stripe.

STRIPE — SIGNED COPIES (LIVE)
- book/index.html now uses your live Payment Links:
    Signed paperback  https://buy.stripe.com/7sYbJ0h0p69I9HU6Twds400
    Signed hardcover  https://buy.stripe.com/00w7sK8tTeGe5rEelYds401
- In each Payment Link, confirm: $7.99 flat shipping, US shipping addresses,
  the "Who should I sign it to?" field, automatic sales tax, and
  After payment > redirect to https://darrylharrisjr.com/order-confirmed/
- Shipping & returns policy lives at /shipping-returns/ (linked from the
  signed-copy section and every page footer).

MERCH (Ninja POD + Shopify — D.J. Harris Shop)
- Merch lives at https://www.wearwhynotme.com (Shopify store "Why Not Me?"). Nav and footer link "Shop Why Not Me?" goes there, and /merch/ redirects there with a permanent 301 (netlify.toml).
  (djharris.myshopify.com): Tee, Women's Fitted Tee, Youth Tee, Hoodie, Youth Hoodie, Crewneck
  Sweatshirt, Performance Polo, Jogger, Women's Pants, Youth Pants, Trucker Hat, Backpack, Tote.
- Product photos load straight from Shopify's image CDN. If you change a product's main
  photo in Shopify, send Claude the new image (or ask Claude to re-pull it) to update the site.
- IMPORTANT: the Shopify store is still password-protected ("Opening soon"). Visitors who
  click "Shop now" will hit that page until you remove the password in Shopify
  (Online Store > Preferences > Password protection), which requires an active Shopify plan.
- If you connect a custom domain to Shopify later (e.g. shop.darrylharrisjr.com),
  the myshopify.com links keep working, but send Claude the new domain to update them.
- To add items: send the product name and Shopify link; Claude can pull the photo from Shopify.

FORMS (Netlify Forms) — ON
- Form handling is enabled and four forms are detected: chapter-1, speaking, contact, merch-waitlist (merch-waitlist is retired; store signups now go to Shopify customers).
- Add an email notification for each one (Forms > form > Notifications), sent to djharris@darrylharrisjr.com.
- site/chapter-1.pdf is the free sample (cover + Introduction + Chapter 1: The Job Hunt, taken from the final paperback file), linked from /thanks/.

EMAIL ADDRESSES USED ON THE SITE
- djharris@darrylharrisjr.com   general contact, privacy page, form notifications
- order@darrylharrisjr.com      signed copies, bulk orders, shipping & returns, order confirmation
- speaking@darrylharrisjr.com   Speaking page + Contact page (create this alias if it doesn't exist yet)

HARVARD CREDENTIAL
- About page shows the Harvard DCE certificate: Negotiation Skills: Strategies for Increased
  Effectiveness (Nov 2021, Credential ID 21BM-5XOA-DFRL) with a "Verify credential" link to
  https://cecredential-validation.tlt.harvard.edu/

FIND & REPLACE BEFORE LAUNCH
privacy/index.html
  [DATE]                             -> launch date
```
